import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { generateDust, generateHeroStars, generateMotes, generateNebulae, generateSky, generateStars, MOTE_BOX_SIZE, PITCH, R0, rng, type PointCloud } from './model';
import { bakeField, bakeMistLut, canBake } from './bake';
import { createPlanetSystem, type PlanetAnchorId, type PlanetPreset, type PlanetSystem, type PlanetUpdateContext } from './planets';
import { createExplorerSystem, type ExplorerPreset, type ExplorerSystem, type ExplorerUpdateContext } from './explorers';
import { createUniverseLayer, type UniverseLayer, type UniverseLayerSpec } from './universe-layer';
import {
  ABSORPTION_DUST_FRAG, CORE_FRAG, CORE_VERT, DUST_FRAG, DUST_VERT, FAR_GALAXY_FRAG, FAR_GALAXY_VERT,
  GLOW_FRAG, GLOW_VERT, HERO_STAR_FRAG, HERO_STAR_VERT, MOTE_FRAG, MOTE_VERT, NEBULA_FRAG,
  OBLIQUE_NEBULA_FRAG, OBLIQUE_NEBULA_VERT, SHOOTING_STAR_FRAG, SHOOTING_STAR_VERT,
  STAR_FRAG, STAR_VERT, COMET_FRAG, COMET_VERT,
  ABSORPTION_BAKED_FRAG, FIELD_VERT, GLOW_BAKED_FRAG, OBLIQUE_BAKED_FRAG,
  MIST_DEEP_FRAG, MIST_DEEP_VERT, MIST_IGN_DITHER_GLSL, MIST_VEIL_FRAG, MIST_VEIL_VERT,
} from './shaders';
import {
  createMutableMistKey, interpolateMistKey, MIST_HERO_PHASE, MIST_HOME_KEYS, MIST_PORTRAIT_KEY,
  MIST_UNIVERSE_KEY, type MistKey,
} from '../mist-core';

/** A camera pose orbiting `target`. Angles in radians; `shift` slides the galaxy sideways (fraction of width). */
export interface Pose {
  target: [number, number, number];
  dist: number;
  azimuth: number;
  elevation: number;
  shift?: number;
  shiftY?: number;
  fov?: number;
}

export type Quality = 'high' | 'medium' | 'low';

export type MistPreset = 'home' | 'universe' | 'portrait' | 'none';
export type { ExplorerPreset };

export interface GalaxyOptions {
  poses: Pose[];
  quality?: Quality | 'auto';
  reducedMotion?: boolean;
  /** Allow dragging to orbit and wheel to zoom. */
  interactive?: boolean;
  zoom?: boolean;
  spin?: number; // rad/s of galactic rotation
  planets?: PlanetPreset; // default: 'home'
  explorers?: ExplorerPreset; // default: matches planets
  mist?: MistPreset; // default: 'home'
  shootingStar?: boolean; // default: true (auto-disabled on low/reduced/poster)
  /** Constellation filaments + real WebGL post stars for /universe.html. */
  universe?: UniverseLayerSpec;
  onFrame?: (engine: GalaxyEngine) => void;
  /** Keep the last frame readable (poster capture). */
  preserveDrawingBuffer?: boolean;
}

const TIERS: Record<Quality, {
  stars: number; dust: number; nebulae: number; sky: number;
  heroStars: number; motes: number; absorptionPlanes: number; obliqueSheets: number;
  bloom: boolean; dpr: number;
  /** Texture size of the baked disk fields. */
  field: number;
}> = {
  high: { stars: 280_000, dust: 40_000, nebulae: 260, sky: 9000, heroStars: 180, motes: 220, absorptionPlanes: 2, obliqueSheets: 2, bloom: true, dpr: 1.75, field: 2048 },
  medium: { stars: 160_000, dust: 24_000, nebulae: 190, sky: 6000, heroStars: 80, motes: 140, absorptionPlanes: 2, obliqueSheets: 1, bloom: true, dpr: 1.5, field: 2048 },
  low: { stars: 85_000, dust: 13_000, nebulae: 130, sky: 4000, heroStars: 0, motes: 0, absorptionPlanes: 1, obliqueSheets: 0, bloom: false, dpr: 1.25, field: 1024 },
};

export function pickQuality(): Quality {
  const coarse = matchMedia('(pointer: coarse)').matches;
  const small = Math.min(innerWidth, innerHeight) < 700;
  const cores = navigator.hardwareConcurrency || 4;
  const memory = (navigator as any).deviceMemory || 4;
  if (coarse || small) return memory >= 6 && cores >= 6 ? 'medium' : 'low';
  return cores >= 6 ? 'high' : 'medium';
}

export function webglAvailable(): boolean {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return false;
    // Release the throwaway probe context immediately so it never counts against the browser's context limit.
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

const smooth = (t: number) => t * t * (3 - 2 * t);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
function lerpAngle(a: number, b: number, t: number) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

function createDitheredOutputPass(): OutputPass {
  const pass = new OutputPass();
  const src = pass.material.fragmentShader;
  const end = src.lastIndexOf('}');
  if (end > 0) {
    // Static triangular-PDF IGN dither (±0.75/255) right after ACESFilmicToneMapping + sRGBTransferOETF.
    pass.material.fragmentShader = `${src.slice(0, end)}\n${MIST_IGN_DITHER_GLSL}\n}`;
    pass.material.needsUpdate = true;
  }
  return pass;
}

export class GalaxyEngine {
  readonly canvas: HTMLCanvasElement;
  readonly scene = new THREE.Scene();
  readonly galaxy = new THREE.Group();
  readonly camera: THREE.PerspectiveCamera;
  readonly quality: Quality;
  private renderer: THREE.WebGLRenderer;
  private composer?: EffectComposer;
  private bloom?: UnrealBloomPass;
  private layered: { mat: THREE.ShaderMaterial; weight: number; kind: 'glow' | 'oblique' | 'core' | 'absorption' }[] = [];
  private pointMaterials: THREE.ShaderMaterial[] = [];
  private shaderMaterials: THREE.ShaderMaterial[] = [];
  private disposables: { dispose(): void }[] = [];
  private planetSystem: PlanetSystem;
  private explorerSystem: ExplorerSystem;
  private universeLayer?: UniverseLayer;
  private readonly haloGuardTmp = new THREE.Vector3();
  private moteMat?: THREE.ShaderMaterial;
  private mistDeepMat?: THREE.ShaderMaterial;
  private mistVeilMat?: THREE.ShaderMaterial;
  private readonly mistKey = createMutableMistKey();
  private readonly mistOrigin = new THREE.Vector3(0, 0, 0);
  private readonly mistAurelia = new THREE.Vector3(21.77, 40.65, 33.88);
  private readonly mistVesper = new THREE.Vector3(9.9, 41.3, 14.53);
  private readonly mistHaloUni = new THREE.Vector3(48.27, 9.85, -37.85);
  private readonly mistProjTmp = new THREE.Vector3();
  private mistPointerX = 0;
  private mistPointerY = 0;
  private mistPrevShown = 0;
  private mistVel = 0;
  private mistScrollDrift = 0;
  private mistCamAz = 0;
  private mistCamEl = 0;
  private shootSlots: { mesh: THREE.Mesh; mat: THREE.ShaderMaterial; active: boolean; elapsed: number; duration: number }[] = [];
  private readonly shootRng = rng(137);
  private shootWait = 1.6;
  private twinDelay = -1;
  private twinX = 0;
  private twinY = 0;
  private twinLen = 1;
  private twinHeight = 1;
  private twinRot = 0;
  private twinDir = 1;
  private twinDuration = 0.75;
  private cometMesh: THREE.Mesh | null = null;
  private cometMat: THREE.ShaderMaterial | null = null;
  private readonly cometRng = rng(911);
  private cometWait = 3.6;
  private cometActive = false;
  private cometElapsed = 0;
  private idleWeight = 1;
  private zoomEnabled = false;
  private skyTarget = 0;
  private skyAmount = 0;
  private skyEase = 0;
  private returning = false;
  private baseDist = 100;
  private poses: Pose[];
  private opts: GalaxyOptions;
  private clock = new THREE.Timer();
  private raf = 0;
  private resizeRaf = 0;
  /** Caller intent: true after start() until stop(). Pausing for document.hidden keeps this true. */
  private running = false;
  private time = 0;
  private fade = 0;
  private tier: (typeof TIERS)[Quality];
  private dprCeiling: number;
  /** Last canvas CSS dimensions, cached in resize() so rAF never reads layout. */
  private viewWidth = 1;
  private viewHeight = 1;
  private readonly targetTmp = new THREE.Vector3();
  private readonly focusTmp = new THREE.Vector3();
  private readonly projTmp = new THREE.Vector3();
  private readonly camDirTmp = new THREE.Vector3();
  private readonly camUpTmp = new THREE.Vector3(0, 1, 0);
  private readonly sizeTmp = new THREE.Vector2();
  private readonly planetCtx: PlanetUpdateContext = {
    time: 0, dt: 0, fade: 0, camOriginDist: 0, focusAmt: 0, exposure: 0.95, applyToneMap: 0, pixelRatio: 1, pointScale: 1, reducedMotion: false,
  };
  private readonly explorerCtx: ExplorerUpdateContext = {
    time: 0, dt: 0, fade: 0, cameraPosition: new THREE.Vector3(), cameraUp: new THREE.Vector3(0, 1, 0),
    focusAmt: 0, exposure: 0.95, applyToneMap: 0, reducedMotion: false,
  };

  /** Continuous index into `poses` (e.g. 1.5 = halfway between pose 1 and 2). */
  progress = 0;
  private shown = 0;
  private drag: { az: number; el: number; vaz: number; vel: number; active: boolean; pointerId: number | null; x: number; y: number; zoom: number; zoomTarget: number } = {
    az: 0, el: 0, vaz: 0, vel: 0, active: false, pointerId: null, x: 0, y: 0, zoom: 1, zoomTarget: 1,
  };
  private pointers = new Map<number, { x: number; y: number }>();
  private pinchDist = 0;
  private pointer = { x: 0, y: 0, sx: 0, sy: 0 };
  private frameTimes: number[] = [];
  private fastAdaptFrames = 0;
  private focusLocal: THREE.Vector3 | null = null;
  private focusDist = 30;
  private focusAz = 0.22;
  private focusEl = -0.10;
  private focusAmt = 0;
  private dpr: number;
  /** Drawing-buffer point scale (px per world unit at unit distance), shared with planet particle rings. */
  private pointScale = 1;

  constructor(canvas: HTMLCanvasElement, opts: GalaxyOptions) {
    this.canvas = canvas;
    this.opts = opts;
    this.zoomEnabled = !!opts.zoom;
    this.poses = opts.poses;
    this.quality = opts.quality && opts.quality !== 'auto' ? opts.quality : pickQuality();
    const tier = TIERS[this.quality];
    this.tier = tier;
    this.dprCeiling = tier.dpr;
    this.dpr = Math.min(devicePixelRatio || 1, this.dprCeiling);

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false, preserveDrawingBuffer: !!opts.preserveDrawingBuffer });
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(1, 1, false);
    this.renderer.setClearColor(0x010206, 1);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.95;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.camera = new THREE.PerspectiveCamera(50, 1, 0.05, 3000);
    this.scene.add(this.galaxy);
    this.galaxy.rotation.y = 0.6;

    this.build(this.tier);
    if (opts.universe) {
      this.universeLayer = createUniverseLayer(opts.universe);
      this.galaxy.add(this.universeLayer.group);
    }
    this.buildMist();
    this.planetSystem = createPlanetSystem(opts.planets ?? 'home', this.quality);
    this.scene.add(this.planetSystem.group);
    const explorerPreset: ExplorerPreset = opts.explorers ?? (opts.planets ?? 'home');
    this.explorerSystem = createExplorerSystem(
      explorerPreset,
      this.quality,
      (id, out) => this.planetSystem.getBodyState(id, out),
    );
    this.scene.add(this.explorerSystem.group);
    this.buildShootingStars();
    this.buildComet();
    if (this.tier.bloom) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.setPixelRatio(this.dpr);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.56, 0.38, 0.3);
      this.composer.addPass(this.bloom);
      this.composer.addPass(createDitheredOutputPass());
    }
    this.resize();
    this.bind();
    this.applyPose(0, true);
  }

  /* ------------------------------------------------------------- scene */

  private toneUniforms() {
    return {
      uApplyToneMap: { value: 0 },
      uExposure: { value: 0.95 },
    };
  }

  private pointsFrom(
    cloud: PointCloud,
    vert: string,
    frag: string,
    blending: THREE.Blending,
    maxSize: number,
    extra: Record<string, THREE.IUniform> = {},
    depthTest = true,
  ) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(cloud.positions.subarray(0, cloud.count * 3), 3));
    g.setAttribute('color', new THREE.BufferAttribute(cloud.colors.subarray(0, cloud.count * 3), 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(cloud.sizes.subarray(0, cloud.count), 1));
    g.setAttribute('aBright', new THREE.BufferAttribute(cloud.brightness.subarray(0, cloud.count), 1));
    g.setAttribute('aSeed', new THREE.BufferAttribute(cloud.seeds.subarray(0, cloud.count), 1));
    g.setAttribute('aMotion', new THREE.BufferAttribute(cloud.motion.subarray(0, cloud.count * 2), 2));
    const m = new THREE.ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      depthTest,
      blending,
      uniforms: {
        uScale: { value: 1 },
        uPixelRatio: { value: this.dpr },
        uMaxSize: { value: maxSize },
        uTime: { value: 0 },
        uFade: { value: 0 },
        uTwinkle: { value: this.opts.reducedMotion ? 0 : 1 },
        uNear: { value: 2.2 },
        ...this.toneUniforms(),
        ...extra,
      },
    });
    const p = new THREE.Points(g, m);
    p.frustumCulled = false;
    this.disposables.push(g, m);
    this.pointMaterials.push(m);
    this.shaderMaterials.push(m);
    return p;
  }

  /** Uniform `uField` holding a static field baked at full strength, or null to shade it live. */
  private field(frag: string, uniforms: Record<string, THREE.IUniform>, half: number, size: number) {
    if (!canBake(this.renderer)) return null;
    const baked = bakeField(this.renderer, frag, { ...uniforms, ...this.toneUniforms() }, half, size);
    this.disposables.push(baked);
    return { uField: { value: baked.texture } };
  }

  private build(tier: (typeof TIERS)[Quality]) {
    // Transparent layers share depth testing (opaque planet spheres populate the Z-buffer first)
    // and paint in strict ascending renderOrder so no layer bleeds through another.
    const sky = this.pointsFrom(generateSky(tier.sky), STAR_VERT, STAR_FRAG, THREE.AdditiveBlending, 3);
    sky.renderOrder = 0;
    this.scene.add(sky);
    this.addFarGalaxies();

    // Diffuse disk light: three stacked planes give the disk a little thickness from the side.
    // Both disk fields fade to zero inside these half-widths, so the planes end there.
    const spiral = { uB: { value: PITCH }, uR0: { value: R0 } };
    const glowHalf = 60;
    const glowField = this.field(GLOW_FRAG, { uIntensity: { value: 1 }, ...spiral }, glowHalf, tier.field);
    const glowGeo = new THREE.PlaneGeometry(glowHalf * 2, glowHalf * 2, 1, 1);
    this.disposables.push(glowGeo);
    const layers = [-0.55, 0, 0.55];
    layers.forEach((y, i) => {
      const m = new THREE.ShaderMaterial({
        vertexShader: glowField ? FIELD_VERT : GLOW_VERT,
        fragmentShader: glowField ? GLOW_BAKED_FRAG : GLOW_FRAG,
        transparent: true,
        depthWrite: false,
        depthTest: true,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: { uIntensity: { value: 0 }, ...(glowField ?? spiral), ...this.toneUniforms() },
      });
      const weight = Math.exp(-(y * y) / 0.35) / 2.05;
      const mesh = new THREE.Mesh(glowGeo, m);
      mesh.rotation.x = Math.PI / 2;
      mesh.position.y = y;
      mesh.renderOrder = 1 + i * 0.01;
      mesh.frustumCulled = false;
      this.galaxy.add(mesh);
      this.layered.push({ mat: m, weight, kind: 'glow' });
      this.disposables.push(m);
      this.shaderMaterials.push(m);
    });

    // Oblique violet nebula sheets add 3D volumetric depth to the disk.
    if (tier.obliqueSheets > 0) {
      const tilts: [number, number, number][] = [
        [0.45, 0.3, 0.18],
        [-0.58, -0.45, -0.22],
      ];
      const obliqueGeo = new THREE.PlaneGeometry(112, 112, 1, 1);
      this.disposables.push(obliqueGeo);
      // Share one 1024² oblique bake across both high-tier sheets (−11.2 MB VRAM).
      const sharedObliqueField = this.field(
        OBLIQUE_NEBULA_FRAG,
        { uIntensity: { value: 1 }, uSeed: { value: 0.17 } },
        1,
        1024,
      );
      for (let i = 0; i < tier.obliqueSheets; i++) {
        const seed = { uSeed: { value: i === 0 ? 0.17 : 0.63 } };
        const sheetField = sharedObliqueField;
        const m = new THREE.ShaderMaterial({
          vertexShader: OBLIQUE_NEBULA_VERT,
          fragmentShader: sheetField ? OBLIQUE_BAKED_FRAG : OBLIQUE_NEBULA_FRAG,
          transparent: true,
          depthWrite: false,
          depthTest: true,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          uniforms: {
            uIntensity: { value: 0 },
            ...(sheetField ?? seed),
            ...this.toneUniforms(),
          },
        });
        const mesh = new THREE.Mesh(obliqueGeo, m);
        mesh.rotation.set(tilts[i][0], tilts[i][1], tilts[i][2]);
        mesh.renderOrder = i === 0 ? 1.2 : 1.25;
        mesh.frustumCulled = false;
        this.galaxy.add(mesh);
        this.layered.push({ mat: m, weight: 1, kind: 'oblique' });
        this.disposables.push(m);
        this.shaderMaterials.push(m);
      }
    }

    const stars = this.pointsFrom(generateStars(tier.stars), STAR_VERT, STAR_FRAG, THREE.AdditiveBlending, 7);
    stars.renderOrder = 2;
    this.galaxy.add(stars);

    if (tier.heroStars > 0) {
      const heroStars = this.pointsFrom(generateHeroStars(tier.heroStars), HERO_STAR_VERT, HERO_STAR_FRAG, THREE.AdditiveBlending, 28, {
        uNear: { value: 6.0 },
      });
      heroStars.renderOrder = 2.2;
      this.galaxy.add(heroStars);
    }

    const nebulae = this.pointsFrom(generateNebulae(tier.nebulae), STAR_VERT, NEBULA_FRAG, THREE.AdditiveBlending, 160);
    (nebulae.material as THREE.ShaderMaterial).uniforms.uTwinkle.value = 0;
    (nebulae.material as THREE.ShaderMaterial).uniforms.uNear.value = 9;
    nebulae.renderOrder = 3;
    this.galaxy.add(nebulae);

    const coreGeo = new THREE.PlaneGeometry(2, 2);
    const coreMat = new THREE.ShaderMaterial({
      vertexShader: CORE_VERT,
      fragmentShader: CORE_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      uniforms: { uIntensity: { value: 0 }, uTime: { value: 0 }, ...this.toneUniforms() },
    });
    const core = new THREE.Mesh(coreGeo, coreMat);
    core.scale.setScalar(7.6);
    core.renderOrder = 4;
    core.frustumCulled = false;
    this.galaxy.add(core);
    this.layered.push({ mat: coreMat, weight: 1, kind: 'core' });
    this.disposables.push(coreGeo, coreMat);
    this.shaderMaterials.push(coreMat);

    // Dark absorption dust planes silhouette far-side starlight into depth.
    const dustHalf = 42;
    const dustField = this.field(ABSORPTION_DUST_FRAG, { uOpacity: { value: 1 }, ...spiral }, dustHalf, tier.field);
    const absorptionGeo = new THREE.PlaneGeometry(dustHalf * 2, dustHalf * 2, 1, 1);
    this.disposables.push(absorptionGeo);
    const absorptionY = tier.absorptionPlanes > 1 ? [-0.14, 0.14] : [0];
    absorptionY.forEach((y, i) => {
      const m = new THREE.ShaderMaterial({
        vertexShader: dustField ? FIELD_VERT : GLOW_VERT,
        fragmentShader: dustField ? ABSORPTION_BAKED_FRAG : ABSORPTION_DUST_FRAG,
        transparent: true,
        depthWrite: false,
        depthTest: true,
        side: THREE.DoubleSide,
        blending: THREE.NormalBlending,
        uniforms: { uOpacity: { value: 0 }, ...(dustField ?? spiral), ...this.toneUniforms() },
      });
      const weight = tier.absorptionPlanes > 1 ? 0.44 : 0.62;
      const mesh = new THREE.Mesh(absorptionGeo, m);
      mesh.rotation.x = Math.PI / 2;
      mesh.position.y = y;
      mesh.renderOrder = 4.15 + i * 0.1;
      mesh.frustumCulled = false;
      this.galaxy.add(mesh);
      this.layered.push({ mat: m, weight, kind: 'absorption' });
      this.disposables.push(m);
      this.shaderMaterials.push(m);
    });

    const dust = this.pointsFrom(generateDust(tier.dust), DUST_VERT, DUST_FRAG, THREE.NormalBlending, 200);
    dust.renderOrder = 5;
    this.galaxy.add(dust);

    // Foreground parallax motes live in scene space and wrap around the live camera.
    if (tier.motes > 0) {
      const motes = this.pointsFrom(generateMotes(tier.motes), MOTE_VERT, MOTE_FRAG, THREE.AdditiveBlending, 18, {
        uCamPos: { value: new THREE.Vector3() },
        uBoxSize: { value: MOTE_BOX_SIZE },
      }, false);
      const mm = motes.material as THREE.ShaderMaterial;
      motes.renderOrder = 7;
      this.scene.add(motes);
      this.moteMat = mm;
    }
  }

  private addFarGalaxies() {
    const R = rng(99);
    const count = 26;
    const geo = new THREE.PlaneGeometry(1, 1);
    const positions = new Float32Array(count * 3);
    const scales = new Float32Array(count * 2);
    const colors = new Float32Array(count * 3);
    const shapes = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const u = R.next() * 2 - 1;
      const phi = R.next() * Math.PI * 2;
      const s = Math.sqrt(1 - u * u);
      const r = 620;
      const hue = R.next();
      const size = 2.5 + R.next() * 5;
      const aspect = 0.36 + R.next() * 0.5;
      const c = new THREE.Color().setRGB(hue < 0.5 ? 1 : 0.75, hue < 0.5 ? 0.85 : 0.82, hue < 0.5 ? 0.7 : 1);
      positions[i * 3] = r * s * Math.cos(phi);
      positions[i * 3 + 1] = r * u;
      positions[i * 3 + 2] = r * s * Math.sin(phi);
      scales[i * 2] = size;
      scales[i * 2 + 1] = size * aspect;
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
      shapes[i * 3] = R.next() * Math.PI * 2; // tilt
      shapes[i * 3 + 1] = aspect;
      shapes[i * 3 + 2] = R.next(); // arm phase seed
    }
    geo.setAttribute('aInstPos', new THREE.InstancedBufferAttribute(positions, 3));
    geo.setAttribute('aInstScale', new THREE.InstancedBufferAttribute(scales, 2));
    geo.setAttribute('aInstColor', new THREE.InstancedBufferAttribute(colors, 3));
    geo.setAttribute('aInstShape', new THREE.InstancedBufferAttribute(shapes, 3));
    const mat = new THREE.ShaderMaterial({
      vertexShader: FAR_GALAXY_VERT,
      fragmentShader: FAR_GALAXY_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { ...this.toneUniforms() },
    });
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    mesh.frustumCulled = false;
    mesh.renderOrder = 0.2;
    this.scene.add(mesh);
    this.disposables.push(geo, mat, mesh);
    this.shaderMaterials.push(mat);
  }

  private buildMist() {
    const preset: MistPreset = this.opts.mist ?? 'home';
    if (preset === 'none') return;
    const lut = bakeMistLut(this.renderer, 256);
    this.disposables.push(lut);
    const quadGeo = new THREE.PlaneGeometry(2, 2);
    this.disposables.push(quadGeo);
    const init = preset === 'universe' ? MIST_UNIVERSE_KEY : preset === 'portrait' ? MIST_PORTRAIT_KEY : MIST_HOME_KEYS[0];

    const sharedUniforms = () => ({
      uMistLut: { value: lut.texture },
      uTime: { value: MIST_HERO_PHASE },
      uFade: { value: 0 },
      uAspect: { value: 1.6 },
      uScale: { value: init.scale },
      uWarp: { value: init.warp },
      uGuardAmt: { value: init.guardAmt },
      uFlow: { value: new THREE.Vector2(init.flowX, init.flowY) },
      uPan: { value: new THREE.Vector2(0, 0) },
      uCoreUv: { value: new THREE.Vector2(0.72, 0.5) },
      uGuard: { value: new THREE.Vector4(...init.guard) },
      uPlanetUv: { value: new THREE.Vector4(-9, -9, -9, -9) },
      uColMid: { value: new THREE.Color(...init.colMid) },
      uColRim: { value: new THREE.Color(...init.colRim) },
      uColAccent: { value: new THREE.Color(...init.colAccent) },
      ...this.toneUniforms(),
    });

    // Deep Silk backdrop: clip-space quad at z=0.99999 (behind r=700 sky stars & opaque planets).
    // On high/med uses AdditiveBlending; on low uses NormalBlending with ACES-matched output.
    const deepMat = new THREE.ShaderMaterial({
      vertexShader: MIST_DEEP_VERT,
      fragmentShader: MIST_DEEP_FRAG,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      blending: this.tier.bloom ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: {
        ...sharedUniforms(),
        uStrength: { value: init.deepStrength },
        uAccentAmt: { value: init.accentAmt },
        uCoreScatter: { value: init.coreScatter },
        uCenterDip: { value: new THREE.Vector2(...init.centerDip) },
        uMaskX: { value: new THREE.Vector2(...init.maskX) },
        uMaskY: { value: new THREE.Vector2(...init.maskY) },
        uColShadow: { value: new THREE.Color(...init.colShadow) },
      },
    });
    const deepMesh = new THREE.Mesh(quadGeo, deepMat);
    deepMesh.frustumCulled = false;
    deepMesh.renderOrder = -0.5;
    this.scene.add(deepMesh);
    this.mistDeepMat = deepMat;
    this.disposables.push(deepMat);
    this.shaderMaterials.push(deepMat);

    // Foreground Gossamer Veil: high/medium homepage/portrait only (off on low tier & /universe.html).
    if (this.tier.bloom && preset !== 'universe') {
      const veilMat = new THREE.ShaderMaterial({
        vertexShader: MIST_VEIL_VERT,
        fragmentShader: MIST_VEIL_FRAG,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          ...sharedUniforms(),
          uStrength: { value: init.veilStrength },
          uViewH: { value: 900 },
          uSkyView: { value: 0 },
        },
      });
      const veilMesh = new THREE.Mesh(quadGeo, veilMat);
      veilMesh.frustumCulled = false;
      veilMesh.renderOrder = 6.2;
      this.scene.add(veilMesh);
      this.mistVeilMat = veilMat;
      this.disposables.push(veilMat);
      this.shaderMaterials.push(veilMat);
    }
  }

  private updateMist(dt: number, fadeIn: number, reduced: boolean) {
    const deep = this.mistDeepMat;
    if (!deep) return;
    const preset: MistPreset = this.opts.mist ?? 'home';
    const aspect = this.viewWidth / Math.max(1, this.viewHeight);
    let key: MistKey;
    if (preset === 'universe') {
      key = MIST_UNIVERSE_KEY;
    } else if (preset === 'portrait') {
      key = MIST_PORTRAIT_KEY;
    } else {
      key = interpolateMistKey(MIST_HOME_KEYS, this.shown, this.mistKey);
    }

    const mistTime = MIST_HERO_PHASE + (reduced ? 0 : this.time);

    // Heavily damped atmospheric pointer & scroll-velocity parallax (zero DOM reads)
    if (reduced) {
      this.mistPointerX = 0;
      this.mistPointerY = 0;
      this.mistVel = 0;
      this.mistScrollDrift = 0;
    } else {
      const pk = 1 - Math.exp(-dt * 1.35);
      this.mistPointerX += (this.pointer.sx - this.mistPointerX) * pk;
      this.mistPointerY += (this.pointer.sy - this.mistPointerY) * pk;
      const rawVel = dt > 0 ? Math.max(-2.2, Math.min(2.2, (this.shown - this.mistPrevShown) / dt)) : 0;
      const targetVel = Math.abs(rawVel) < 0.02 ? 0 : rawVel;
      this.mistVel += (targetVel - this.mistVel) * (1 - Math.exp(-dt * 3.0));
      this.mistScrollDrift += this.mistVel * dt * 0.045;
    }
    this.mistPrevShown = this.shown;

    // Projected galaxy core UV (y flipped to WebGL bottom-up)
    const invW = 1 / Math.max(1, this.viewWidth);
    const invH = 1 / Math.max(1, this.viewHeight);
    const proj = this.project(this.mistOrigin, this.mistProjTmp);
    const coreU = Math.max(-0.35, Math.min(1.35, proj.x * invW));
    const coreV = Math.max(-0.35, Math.min(1.35, 1 - proj.y * invH));

    // Projected planet quiet-zone UVs (Aurelia + Vesper on home/portrait, Halo_Uni on universe)
    let pAx = -9;
    let pAy = -9;
    let pBx = -9;
    let pBy = -9;
    if (preset === 'universe') {
      const pH = this.project(this.mistHaloUni, this.mistProjTmp);
      if (pH.visible) {
        pAx = pH.x * invW;
        pAy = 1 - pH.y * invH;
      }
    } else {
      const pA = this.project(this.mistAurelia, this.mistProjTmp);
      if (pA.visible) {
        pAx = pA.x * invW;
        pAy = 1 - pA.y * invH;
      }
      const pB = this.project(this.mistVesper, this.mistProjTmp);
      if (pB.visible) {
        pBx = pB.x * invW;
        pBy = 1 - pB.y * invH;
      }
    }

    // Gentle 3D camera-angle sky drift + damped pointer/scroll separation
    const camPanX = this.mistCamAz * 0.075;
    const camPanY = -this.mistCamEl * 0.065;
    const velAbs = Math.min(2, Math.abs(this.mistVel));

    const writeShared = (u: Record<string, THREE.IUniform>, strength: number, warpBoost: number, panX: number, panY: number) => {
      u.uTime.value = mistTime;
      u.uFade.value = fadeIn;
      u.uAspect.value = aspect;
      u.uStrength.value = strength;
      u.uScale.value = key.scale;
      u.uWarp.value = key.warp * (1 + warpBoost * velAbs);
      u.uGuardAmt.value = key.guardAmt * (1 - this.skyEase);
      if (u.uSkyView) u.uSkyView.value = this.skyEase;
      u.uFlow.value.set(key.flowX, key.flowY);
      u.uPan.value.set(panX, panY);
      u.uCoreUv.value.set(coreU, coreV);
      u.uGuard.value.set(key.guard[0], key.guard[1], key.guard[2], key.guard[3]);
      u.uPlanetUv.value.set(pAx, pAy, pBx, pBy);
      u.uColMid.value.setRGB(key.colMid[0], key.colMid[1], key.colMid[2]);
      u.uColRim.value.setRGB(key.colRim[0], key.colRim[1], key.colRim[2]);
      u.uColAccent.value.setRGB(key.colAccent[0], key.colAccent[1], key.colAccent[2]);
    };

    const u = deep.uniforms;
    writeShared(
      u,
      key.deepStrength,
      0.08,
      camPanX - this.mistPointerX * 0.016 - this.mistScrollDrift * 0.35,
      camPanY + this.mistPointerY * 0.012 + this.mistScrollDrift * 0.55,
    );
    u.uAccentAmt.value = key.accentAmt;
    u.uCoreScatter.value = key.coreScatter;
    u.uCenterDip.value.set(key.centerDip[0], key.centerDip[1]);
    u.uMaskX.value.set(key.maskX[0], key.maskX[1]);
    u.uMaskY.value.set(key.maskY[0], key.maskY[1]);
    u.uColShadow.value.setRGB(key.colShadow[0], key.colShadow[1], key.colShadow[2]);

    const veil = this.mistVeilMat;
    if (veil) {
      const vu = veil.uniforms;
      // 2.4x stronger pointer/scroll parallax separation for volumetric fore/back depth
      writeShared(
        vu,
        key.veilStrength,
        0.12,
        camPanX * 1.45 - this.mistPointerX * 0.042 - this.mistScrollDrift * 0.85,
        camPanY * 1.45 + this.mistPointerY * 0.032 + this.mistScrollDrift * 1.25,
      );
      vu.uViewH.value = this.viewHeight;
    }
  }

  private eventsEnabled() {
    return this.opts.shootingStar !== false && !this.opts.reducedMotion && !this.opts.preserveDrawingBuffer && this.quality !== 'low';
  }

  private buildShootingStars() {
    if (!this.eventsEnabled()) return;
    const geo = new THREE.PlaneGeometry(1, 1);
    this.disposables.push(geo);
    // The camera is a scene child so the streaks (camera children) inherit the upper-frustum view pose.
    if (!this.camera.parent) this.scene.add(this.camera);
    for (let i = 0; i < 2; i++) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: SHOOTING_STAR_VERT,
        fragmentShader: SHOOTING_STAR_FRAG,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: { uProgress: { value: 0 }, uOpacity: { value: 0 }, ...this.toneUniforms() },
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      mesh.renderOrder = 7.10;
      mesh.visible = false;
      this.camera.add(mesh);
      this.shootSlots.push({ mesh, mat, active: false, elapsed: 0, duration: 0.75 });
      this.disposables.push(mat);
      this.shaderMaterials.push(mat);
    }
  }

  private buildComet() {
    if (!this.eventsEnabled()) return;
    const geo = new THREE.PlaneGeometry(1, 1);
    const mat = new THREE.ShaderMaterial({
      vertexShader: COMET_VERT,
      fragmentShader: COMET_FRAG,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uProgress: { value: 0 },
        uOpacity: { value: 0 },
        uTime: { value: 0 },
        ...this.toneUniforms(),
      },
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 0.35;
    mesh.visible = false;
    if (!this.camera.parent) this.scene.add(this.camera);
    const d = 180;
    const hh = Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2) * d;
    mesh.position.set(hh * 0.28, hh * 0.60, -d);
    mesh.scale.set(hh * 1.15, hh * 0.16, 1);
    mesh.rotation.z = -0.18;
    this.camera.add(mesh);
    this.cometMesh = mesh;
    this.cometMat = mat;
    this.disposables.push(geo, mat);
    this.shaderMaterials.push(mat);
  }

  /* ------------------------------------------------------------- input */

  private onResize = () => {
    // Throttle to one resize per animation frame so window dragging doesn't reallocate RTs per pixel.
    if (this.resizeRaf) return;
    this.resizeRaf = requestAnimationFrame(() => {
      this.resizeRaf = 0;
      this.resize();
    });
  };
  private onVisibility = () => {
    if (document.hidden) {
      // Pause rAF but keep `running` as the caller's intent.
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    } else if (this.running) {
      this.schedule();
    }
  };
  private onPointerMove = (e: PointerEvent) => {
    this.pointer.x = (e.clientX / innerWidth) * 2 - 1;
    this.pointer.y = (e.clientY / innerHeight) * 2 - 1;
    const tracked = this.pointers.get(e.pointerId);
    if (tracked) {
      tracked.x = e.clientX;
      tracked.y = e.clientY;
    }
    if (this.zoomEnabled && this.pointers.size >= 2 && this.pinchDist > 0) {
      const pts = this.pointers.values();
      const a = pts.next().value as { x: number; y: number } | undefined;
      const b = pts.next().value as { x: number; y: number } | undefined;
      if (a && b) {
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d > 4 && this.pinchDist > 4) this.zoomBy(this.pinchDist / d);
        this.pinchDist = d;
      }
      return;
    }
    if (!this.drag.active || e.pointerId !== this.drag.pointerId) return;
    const dx = e.clientX - this.drag.x;
    const dy = e.clientY - this.drag.y;
    this.drag.x = e.clientX;
    this.drag.y = e.clientY;
    this.drag.vaz = -dx * 0.005;
    this.drag.vel = dy * 0.004;
    this.drag.az += this.drag.vaz;
    this.drag.el = Math.max(-0.9, Math.min(0.9, this.drag.el + this.drag.vel));
  };
  private onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    this.returning = false;
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.canvas.setPointerCapture?.(e.pointerId);
    if (this.zoomEnabled && this.pointers.size >= 2) {
      this.beginPinch();
      return;
    }
    if (this.drag.pointerId === null) {
      this.drag.active = true;
      this.drag.pointerId = e.pointerId;
      this.drag.x = e.clientX;
      this.drag.y = e.clientY;
      this.canvas.style.cursor = 'grabbing';
    }
  };
  private onPointerUp = (e: PointerEvent) => {
    this.pointers.delete(e.pointerId);
    if (this.pointers.size < 2) this.pinchDist = 0;
    if (this.drag.active && e.pointerId === this.drag.pointerId) this.resetDrag();
    // After lifting one finger of a pinch, keep orbiting with the remaining finger.
    if (this.zoomEnabled && this.pointers.size === 1 && this.drag.pointerId === null) {
      const entry = this.pointers.entries().next().value as [number, { x: number; y: number }] | undefined;
      if (entry) {
        this.drag.active = true;
        this.drag.pointerId = entry[0];
        this.drag.x = entry[1].x;
        this.drag.y = entry[1].y;
        this.canvas.style.cursor = 'grabbing';
      }
    }
  };
  private beginPinch = () => {
    const pts = this.pointers.values();
    const a = pts.next().value as { x: number; y: number } | undefined;
    const b = pts.next().value as { x: number; y: number } | undefined;
    this.pinchDist = a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
    this.drag.active = false;
    this.drag.pointerId = null;
    this.drag.vaz = 0;
    this.drag.vel = 0;
    this.canvas.style.cursor = 'grab';
  };
  private resetDrag = () => {
    if (!this.drag.active && this.drag.pointerId === null) return;
    this.drag.active = false;
    this.drag.pointerId = null;
    this.canvas.style.cursor = 'grab';
  };
  private onBlur = () => {
    this.pointers.clear();
    this.pinchDist = 0;
    this.resetDrag();
  };
  private onLostCapture = (e: PointerEvent) => {
    this.pointers.delete(e.pointerId);
    if (this.pointers.size < 2) this.pinchDist = 0;
    if (e.pointerId === this.drag.pointerId) this.resetDrag();
  };
  private onWheel = (e: WheelEvent) => {
    if (!this.zoomEnabled) return;
    e.preventDefault();
    const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * innerHeight : e.deltaY;
    this.zoomBy(Math.exp(dy * 0.0012));
  };

  private get zoomMin() {
    if (this.opts.planets === 'universe') return 0.32;
    // Keep the camera outside the inner home system (#learning dist 22 must not collapse to 3.96).
    return Math.max(0.18, 12.0 / Math.max(this.baseDist, 1));
  }

  private get zoomMax() {
    return Math.min(2.2, 280 / Math.max(this.baseDist, 1));
  }

  private bind() {
    addEventListener('resize', this.onResize);
    document.addEventListener('visibilitychange', this.onVisibility);
    addEventListener('pointermove', this.onPointerMove, { passive: true });
    if (this.opts.interactive) {
      this.canvas.addEventListener('pointerdown', this.onPointerDown);
      this.canvas.addEventListener('lostpointercapture', this.onLostCapture);
      addEventListener('pointerup', this.onPointerUp);
      addEventListener('pointercancel', this.onPointerUp);
      addEventListener('blur', this.onBlur);
      // Keep the listener bound so runtime Sky View can enable wheel zoom; it early-returns while disabled.
      this.canvas.addEventListener('wheel', this.onWheel, { passive: false });
      this.canvas.style.touchAction = this.zoomEnabled ? 'none' : 'pan-y pinch-zoom';
    }
  }

  /** Enable or disable wheel/pinch zoom interactions at runtime (used by Sky View). */
  setZoomEnabled(on: boolean) {
    this.zoomEnabled = on;
    if (this.opts.interactive) {
      this.canvas.style.touchAction = this.zoomEnabled ? 'none' : 'pan-y pinch-zoom';
    }
  }

  /** Blend toward the centered, unobstructed Sky View composition (and back on exit). */
  setSkyView(on: boolean) {
    this.skyTarget = on ? 1 : 0;
    if (this.opts.reducedMotion) {
      this.skyAmount = this.skyTarget;
      this.skyEase = smooth(this.skyAmount);
    }
  }

  /** Zoom by a factor (pinch / buttons on the universe page). */
  zoomBy(f: number) {
    this.drag.zoomTarget = Math.max(this.zoomMin, Math.min(this.zoomMax, this.drag.zoomTarget * f));
  }

  /** Glide the camera to a galaxy-local point (or back out with null), with a gentle orbital arc. */
  focus(local: THREE.Vector3 | null, dist = 26, opts?: { az?: number; el?: number }) {
    if (local) {
      this.focusLocal = local.clone();
      this.focusDist = dist;
      this.focusAz = opts?.az ?? 0.22;
      this.focusEl = opts?.el ?? -0.10;
    }
    this.focusWanted = local ? 1 : 0;
  }
  private focusWanted = 0;

  /** Live camera azimuth/elevation in radians, for the celestial telemetry HUD. */
  get viewAzimuth() {
    return this.mistCamAz;
  }
  get viewElevation() {
    return this.mistCamEl;
  }

  /** Focus / hover / filter state for the WebGL constellation layer. */
  setUniverseFocus(index: number | null) {
    this.universeLayer?.setFocus(index);
  }
  setUniverseHover(index: number | null) {
    this.universeLayer?.setHover(index);
  }
  setUniverseVisibility(vis: ArrayLike<number>) {
    this.universeLayer?.setVisibility(vis);
  }

  resetView() {
    this.drag.az = this.drag.el = this.drag.vaz = this.drag.vel = 0;
    this.drag.zoomTarget = 1;
    this.returning = false;
  }

  /** Smoothly return orbit offsets and zoom to the authored pose (used when exiting Sky View). */
  resetViewSmooth() {
    this.drag.vaz = 0;
    this.drag.vel = 0;
    this.drag.zoomTarget = 1;
    this.returning = true;
  }

  resize() {
    const w = Math.max(1, Math.round(this.canvas.clientWidth || innerWidth));
    const h = Math.max(1, Math.round(this.canvas.clientHeight || innerHeight));
    this.viewWidth = w;
    this.viewHeight = h;
    // Recompute from the live device pixel ratio while preserving any adaptive step-down ceiling.
    this.dpr = Math.min(devicePixelRatio || 1, this.dprCeiling);
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(w, h, false);
    if (this.composer) {
      this.composer.setPixelRatio(this.dpr);
      this.composer.setSize(w, h);
    }
    // NOTE: do NOT call bloom.setSize() separately. EffectComposer.setSize(w, h) already passes
    // (w * dpr, h * dpr) to every pass, and UnrealBloomPass halves that internally — landing at
    // crisp half-res bloom. Halving here as well produced blurry quarter-res mips.
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.updateScale();
  }

  private updateScale() {
    const h = this.renderer.getDrawingBufferSize(this.sizeTmp).y;
    const scale = h / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2));
    this.pointScale = scale;
    for (const m of this.pointMaterials) {
      m.uniforms.uScale.value = scale;
      m.uniforms.uPixelRatio.value = this.renderer.getPixelRatio();
    }
  }

  /* ------------------------------------------------------------- camera */

  private applyPose(p: number, instant = false) {
    const n = this.poses.length;
    const clamped = Math.max(0, Math.min(n - 1, p));
    const i = Math.min(n - 2, Math.floor(clamped));
    const t = n === 1 ? 0 : smooth(clamped - i);
    const a = this.poses[Math.max(0, i)];
    const b = this.poses[Math.min(n - 1, i + 1)];

    const poseDist = Math.exp(lerp(Math.log(a.dist), Math.log(b.dist), t));
    this.baseDist = poseDist;
    const zoom = Math.max(this.zoomMin, Math.min(this.zoomMax, this.drag.zoom));
    const target = this.targetTmp.set(lerp(a.target[0], b.target[0], t), lerp(a.target[1], b.target[1], t), lerp(a.target[2], b.target[2], t));
    // Interpolate distance in log space so long dollies feel even.
    let dist = poseDist;
    let focusSwoop = 0;
    if (this.focusAmt > 0.0001 && this.focusLocal) {
      const f = this.focusTmp.copy(this.focusLocal).applyMatrix4(this.galaxy.matrixWorld);
      const e = smooth(this.focusAmt);
      focusSwoop = e;
      target.lerp(f, e);
      dist = Math.exp(lerp(Math.log(dist), Math.log(this.focusDist), e));
    }
    dist *= zoom;
    dist = Math.min(280, dist);
    // Zero-G Lissajous idle breathing; yields smoothly to drag/zoom/focus and freezes under reduced motion.
    const reduced = !!this.opts.reducedMotion;
    const tw = this.time;
    const breathScale = reduced ? 0 : this.idleWeight * (this.zoomEnabled ? 0.35 : 1);
    const breathAz = (Math.sin(tw * 0.27) * 0.022 + Math.sin(tw * 0.13 + 1.1) * 0.012) * breathScale;
    const breathEl = (Math.cos(tw * 0.21 + 0.4) * 0.014 + Math.sin(tw * 0.11) * 0.008) * breathScale;
    dist *= 1 + Math.sin(tw * 0.17 + 0.8) * 0.018 * breathScale;
    // Orbital camera swoop: nudging azimuth/elevation toward a 3/4 view as focus ramps.
    const az = lerpAngle(a.azimuth, b.azimuth, t) + this.drag.az + this.pointer.sx * 0.105 + breathAz + this.focusAz * focusSwoop;
    const el = Math.max(-1.45, Math.min(1.5, lerp(a.elevation, b.elevation, t) + this.drag.el - this.pointer.sy * 0.062 + breathEl + this.focusEl * focusSwoop));
    this.mistCamAz = az;
    this.mistCamEl = el;
    const fov = lerp(a.fov ?? 50, b.fov ?? 50, t);
    const shift = lerp(a.shift ?? 0, b.shift ?? 0, t);
    const explicitSy = lerp(a.shiftY ?? 0, b.shiftY ?? 0, t);

    let camX = target.x + dist * Math.cos(el) * Math.sin(az);
    let camY = target.y + dist * Math.sin(el);
    let camZ = target.z + dist * Math.cos(el) * Math.cos(az);
    // Hard outer distance cap (world units from origin) so far zoom-outs stay in the sky.
    const originDist = Math.hypot(camX, camY, camZ);
    if (originDist > 280) {
      const s = 280 / originDist;
      camX *= s;
      camY *= s;
      camZ *= s;
    }
    // Per-body live sphere standoff guards (plus galaxy core) keep the camera outside every solid body.
    const pushOut = (cx: number, cy: number, cz: number, clearance: number) => {
      const dx = camX - cx;
      const dy = camY - cy;
      const dz = camZ - cz;
      const d = Math.hypot(dx, dy, dz);
      if (d >= clearance) return;
      if (d < 1e-3) {
        camX = cx;
        camY = cy + clearance;
        camZ = cz;
        return;
      }
      const s = clearance / d;
      camX = cx + dx * s;
      camY = cy + dy * s;
      camZ = cz + dz * s;
    };
    const preset = this.opts.planets ?? 'home';
    const GUARD_MARGIN = 0.15;
    if (preset === 'home' && this.planetSystem && this.explorerSystem) {
      const guards: [PlanetAnchorId, number][] = [
        ['aurelia', 13.5],
        ['vesper', 7.0],
        ['cinder', 5.5],
        ['nyx', 4.0],
      ];
      // Two passes resolve mutual proximity (e.g. Aurelia/Vesper overlap) cleanly.
      for (let pass = 0; pass < 2; pass++) {
        for (const [id, clearance] of guards) {
          const body = this.planetSystem.getBodyState(id, this.haloGuardTmp);
          if (body) pushOut(this.haloGuardTmp.x, this.haloGuardTmp.y, this.haloGuardTmp.z, clearance + GUARD_MARGIN);
        }
        const b612 = this.explorerSystem.getBodyState('b612', this.haloGuardTmp);
        if (b612) pushOut(this.haloGuardTmp.x, this.haloGuardTmp.y, this.haloGuardTmp.z, 4.0 + GUARD_MARGIN);
        pushOut(0, 0, 0, 12.0 + GUARD_MARGIN);
      }
    } else if (preset === 'universe' && this.planetSystem) {
      const halo = this.planetSystem.getBodyState('halo_uni', this.haloGuardTmp);
      if (halo) pushOut(this.haloGuardTmp.x, this.haloGuardTmp.y, this.haloGuardTmp.z, 14.0 + GUARD_MARGIN);
      pushOut(0, 0, 0, 8.0 + GUARD_MARGIN);
    } else {
      pushOut(0, 0, 0, 8.0 + GUARD_MARGIN);
    }
    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(target);
    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov = fov;
      this.updateScale();
    }
    const w = this.viewWidth;
    const h = this.viewHeight;
    // Wide screens slide the galaxy sideways; narrow ones push it below the text instead.
    const narrow = w < 820;
    const sx = narrow ? 0 : shift;
    const sy = narrow
      ? (Math.abs(explicitSy) > 0.001 ? explicitSy : Math.abs(shift) * 1.1)
      : explicitSy;
    // Sky View centers the galaxy by blending the authored directional framing offset to zero.
    const skyKeep = 1 - this.skyEase;
    const viewSx = sx * skyKeep;
    const viewSy = sy * skyKeep;
    if (Math.abs(viewSx) > 0.001 || Math.abs(viewSy) > 0.001) this.camera.setViewOffset(w, h, -viewSx * w, -viewSy * h, w, h);
    else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
    if (instant) this.shown = p;
  }

  /* ------------------------------------------------------------- loop */

  start() {
    this.running = true;
    if (document.hidden) return;
    this.schedule();
  }

  private schedule() {
    if (this.raf || !this.running || document.hidden) return;
    this.clock.update();
    const loop = () => {
      this.raf = 0;
      if (!this.running || document.hidden) return;
      this.raf = requestAnimationFrame(loop);
      this.frame();
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  /** Render a single frame (used for reduced motion and poster capture). */
  renderOnce() {
    this.frame(1 / 60);
  }

  private frame(fixedDt?: number) {
    if (fixedDt === undefined) this.clock.update();
    const dt = Math.min(0.05, fixedDt ?? this.clock.getDelta());
    const reduced = !!this.opts.reducedMotion;
    if (!reduced) this.time += dt;
    this.fade = Math.min(1, this.fade + dt / (reduced ? 0.01 : 1.8));
    const fadeIn = smooth(this.fade);

    if (!reduced) this.galaxy.rotation.y += dt * (this.opts.spin ?? 0.012);

    // Damped follow of scroll progress, drag inertia and pointer parallax.
    // Under reduced motion, single on-demand frames snap straight to their target pose.
    const k = reduced ? 1 : 1 - Math.exp(-dt * 2.6);
    this.shown += (this.progress - this.shown) * k;
    if (reduced) {
      this.skyAmount = this.skyTarget;
    } else {
      this.skyAmount += (this.skyTarget - this.skyAmount) * (1 - Math.exp(-dt * 3.2));
      if (Math.abs(this.skyTarget - this.skyAmount) < 0.0005) this.skyAmount = this.skyTarget;
    }
    this.skyEase = smooth(this.skyAmount);
    if (!this.drag.active) {
      if (this.returning) {
        const rk = reduced ? 1 : 1 - Math.exp(-dt * 4.5);
        this.drag.az += (0 - this.drag.az) * rk;
        this.drag.el += (0 - this.drag.el) * rk;
        this.drag.vaz = 0;
        this.drag.vel = 0;
        if (Math.abs(this.drag.az) < 0.0005 && Math.abs(this.drag.el) < 0.0005) {
          this.drag.az = 0;
          this.drag.el = 0;
          this.returning = false;
        }
      } else {
        this.drag.vaz *= Math.exp(-dt * 3);
        this.drag.vel *= Math.exp(-dt * 3);
        this.drag.az += this.drag.vaz * dt * 20;
        this.drag.el = Math.max(-0.9, Math.min(0.9, this.drag.el + this.drag.vel * dt * 20));
      }
    } else if (this.returning) {
      this.returning = false;
    }
    this.drag.zoom += (this.drag.zoomTarget - this.drag.zoom) * (reduced ? 1 : 1 - Math.exp(-dt * 5));
    this.focusAmt += (this.focusWanted - this.focusAmt) * (reduced ? 1 : 1 - Math.exp(-dt * 2.2));
    if (!reduced) {
      const idle = !this.drag.active && Math.abs(this.drag.zoomTarget - this.drag.zoom) <= 0.01 && this.focusAmt <= 0.05;
      if (idle) this.idleWeight = Math.min(1, this.idleWeight + dt * 0.45);
      else this.idleWeight *= Math.exp(-dt * 4);
    }
    const pk = 1 - Math.exp(-dt * 2.4);
    this.pointer.sx += ((reduced ? 0 : this.pointer.x) - this.pointer.sx) * pk;
    this.pointer.sy += ((reduced ? 0 : this.pointer.y) - this.pointer.sy) * pk;
    this.applyPose(this.shown);

    // Diffuse light dims as we get close (resolved stars take over) and is boosted edge-on.
    const dist = this.camera.position.length();
    const near = THREE.MathUtils.smoothstep(dist, 6, 40);
    // Attenuate the galactic core up close so `#learning` (dist = 22) preserves swirling filaments.
    const coreNear = 0.38 + 0.62 * THREE.MathUtils.smoothstep(dist, 14, 48);
    // Auto-exposure: the bulge is very bright up close.
    this.renderer.toneMappingExposure = 0.5 + 0.48 * THREE.MathUtils.smoothstep(dist, 8, 70);
    const exposure = this.renderer.toneMappingExposure;
    const applyToneMap = this.composer ? 0 : 1;
    for (const { mat, weight, kind } of this.layered) {
      if (kind === 'core') {
        mat.uniforms.uIntensity.value = weight * fadeIn * coreNear;
        mat.uniforms.uTime.value = this.time;
      } else if (kind === 'absorption') {
        mat.uniforms.uOpacity.value = weight * fadeIn * (0.45 + 0.55 * near);
      } else {
        mat.uniforms.uIntensity.value = 0.95 * weight * fadeIn * (0.45 + 0.55 * near);
      }
    }
    for (const m of this.pointMaterials) {
      m.uniforms.uTime.value = this.time;
      m.uniforms.uFade.value = fadeIn;
    }
    for (const m of this.shaderMaterials) {
      m.uniforms.uApplyToneMap.value = applyToneMap;
      m.uniforms.uExposure.value = exposure;
    }
    if (this.moteMat) this.moteMat.uniforms.uCamPos.value.copy(this.camera.position);
    this.updateMist(dt, fadeIn, reduced);
    this.updateShootingStars(dt);
    this.updateComet(dt);
    this.planetCtx.time = this.time;
    this.planetCtx.dt = dt;
    this.planetCtx.fade = fadeIn;
    this.planetCtx.camOriginDist = dist;
    this.planetCtx.focusAmt = this.focusAmt;
    this.planetCtx.exposure = exposure;
    this.planetCtx.applyToneMap = applyToneMap;
    this.planetCtx.pixelRatio = this.dpr;
    this.planetCtx.pointScale = this.pointScale;
    this.planetCtx.reducedMotion = reduced;
    this.planetSystem.update(this.planetCtx);
    this.camUpTmp.set(0, 1, 0).applyQuaternion(this.camera.quaternion).normalize();
    this.explorerCtx.time = this.time;
    this.explorerCtx.dt = dt;
    this.explorerCtx.fade = fadeIn;
    this.explorerCtx.cameraPosition.copy(this.camera.position);
    this.explorerCtx.cameraUp.copy(this.camUpTmp);
    this.explorerCtx.focusAmt = this.focusAmt;
    this.explorerCtx.exposure = exposure;
    this.explorerCtx.applyToneMap = applyToneMap;
    this.explorerCtx.reducedMotion = reduced;
    this.explorerSystem.update(this.explorerCtx);
    this.universeLayer?.update({
      time: this.time,
      dt,
      fade: fadeIn,
      pointScale: this.pointScale,
      pixelRatio: this.dpr,
      applyToneMap,
      exposure,
      reducedMotion: reduced,
    });
    if (this.composer) this.composer.render(dt);
    else this.renderer.render(this.scene, this.camera);

    this.opts.onFrame?.(this);
    this.adapt(dt);
  }

  private fireShootSlot(
    slot: { mesh: THREE.Mesh; mat: THREE.ShaderMaterial; active: boolean; elapsed: number; duration: number },
    x: number,
    y: number,
    len: number,
    height: number,
    rot: number,
    dir: number,
    duration: number,
  ) {
    // Camera-local placement inside the upper frustum, angled like a falling meteor.
    slot.mesh.position.set(x, y, -12);
    slot.mesh.scale.set(dir * len, height, 1);
    slot.mesh.rotation.z = -dir * rot;
    slot.mat.uniforms.uProgress.value = 0;
    slot.mat.uniforms.uOpacity.value = 0;
    slot.mesh.visible = true;
    slot.active = true;
    slot.elapsed = 0;
    slot.duration = duration;
  }

  private updateShootingStars(dt: number) {
    if (this.shootSlots.length === 0) return;
    const r = this.shootRng;
    for (let i = 0; i < this.shootSlots.length; i++) {
      const slot = this.shootSlots[i];
      if (!slot.active) continue;
      slot.elapsed += dt;
      const prog = slot.elapsed / slot.duration;
      if (prog >= 1) {
        slot.active = false;
        slot.mesh.visible = false;
        slot.mat.uniforms.uOpacity.value = 0;
      } else {
        const env = Math.min(1, prog / 0.15) * Math.min(1, (1 - prog) / 0.25);
        slot.mat.uniforms.uProgress.value = prog;
        slot.mat.uniforms.uOpacity.value = Math.max(0, env);
      }
    }

    // Delicate offset twin meteor scheduled shortly after Slot 0.
    if (this.twinDelay >= 0) {
      this.twinDelay -= dt;
      if (this.twinDelay <= 0) {
        this.twinDelay = -1;
        const twin = this.shootSlots[1];
        if (twin && !twin.active) {
          this.fireShootSlot(twin, this.twinX, this.twinY, this.twinLen, this.twinHeight, this.twinRot, this.twinDir, this.twinDuration);
        }
      }
    }

    this.shootWait -= dt;
    if (this.shootWait > 0) return;
    const slot = this.shootSlots[0];
    if (slot.active) return;
    const d = 12;
    const hh = Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2) * d;
    const dir = r.next() < 0.5 ? 1 : -1;
    const x = (r.next() - 0.5) * hh * 1.5;
    const y = hh * (0.38 + r.next() * 0.3);
    const len = hh * (1.15 + r.next() * 0.55);
    const height = hh * 0.045;
    const rot = 0.22 + r.next() * 0.2;
    const duration = 0.65 + r.next() * 0.25;
    this.fireShootSlot(slot, x, y, len, height, rot, dir, duration);
    this.shootWait = 3.0 + r.next() * 2.2;
    if (r.next() < 0.32) {
      this.twinDelay = 0.28 + r.next() * 0.27;
      this.twinX = x - dir * hh * 0.1;
      this.twinY = y - hh * 0.12;
      this.twinLen = len * 0.72;
      this.twinHeight = height * 0.72;
      this.twinRot = rot + 0.04;
      this.twinDir = dir;
      this.twinDuration = duration * 0.85;
    }
  }

  private updateComet(dt: number) {
    const mesh = this.cometMesh;
    const mat = this.cometMat;
    if (!mesh || !mat) return;
    if (this.cometActive) {
      this.cometElapsed += dt;
      const p = this.cometElapsed / 11;
      if (p >= 1) {
        this.cometActive = false;
        mesh.visible = false;
        mat.uniforms.uOpacity.value = 0;
        this.cometWait = 14 + this.cometRng.next() * 4;
      } else {
        const env = THREE.MathUtils.smoothstep(p, 0, 0.16) * (1 - THREE.MathUtils.smoothstep(p, 0.80, 1));
        mat.uniforms.uProgress.value = p;
        mat.uniforms.uOpacity.value = env;
        mat.uniforms.uTime.value = this.time;
      }
      return;
    }
    this.cometWait -= dt;
    if (this.cometWait > 0) return;
    const d = 180;
    const hh = Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2) * d;
    mesh.position.set(hh * 0.28, hh * 0.60, -d);
    mesh.scale.set(hh * 1.15, hh * 0.16, 1);
    this.cometActive = true;
    this.cometElapsed = 0;
    mesh.visible = true;
    mat.uniforms.uProgress.value = 0;
    mat.uniforms.uOpacity.value = 0;
    mat.uniforms.uTime.value = this.time;
  }

  /** If frames are slow, lower the pixel ratio rather than stutter. */
  private adapt(dt: number) {
    if (this.time < 1.5) return;
    // Sustained fast frames (< 13.5 ms for 240 frames) allow a gentle DPR recovery step.
    if (dt < 0.0135) this.fastAdaptFrames += 1;
    else this.fastAdaptFrames = 0;

    this.frameTimes.push(dt);
    if (this.frameTimes.length < 90) return;
    const avg = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length;
    this.frameTimes.length = 0;
    const floor = 0.85;
    if (avg > 1 / 50) {
      this.fastAdaptFrames = 0;
      if (this.dpr > floor + 0.0001) {
        this.dprCeiling = Math.max(floor, Math.min(this.dprCeiling, this.dpr) - 0.2);
        this.dpr = Math.min(devicePixelRatio || 1, this.dprCeiling);
        this.renderer.setPixelRatio(this.dpr);
        this.composer?.setPixelRatio(this.dpr);
        this.resize();
      }
      return;
    }
    if (this.fastAdaptFrames >= 240 && this.dprCeiling < this.tier.dpr - 0.001) {
      this.fastAdaptFrames = 0;
      this.dprCeiling = Math.min(this.tier.dpr, this.dprCeiling + 0.15);
      this.dpr = Math.min(devicePixelRatio || 1, this.dprCeiling);
      this.renderer.setPixelRatio(this.dpr);
      this.composer?.setPixelRatio(this.dpr);
      this.resize();
    }
  }

  /** Screen position (CSS px) of a point given in galaxy-local coordinates. */
  project(local: THREE.Vector3, out = new THREE.Vector3()) {
    out.copy(local).applyMatrix4(this.galaxy.matrixWorld);
    const toCam = this.projTmp.copy(out).sub(this.camera.position);
    const facing = toCam.dot(this.camera.getWorldDirection(this.camDirTmp)) > 0;
    const depth = toCam.length();
    out.project(this.camera);
    return {
      x: (out.x * 0.5 + 0.5) * this.viewWidth,
      y: (-out.y * 0.5 + 0.5) * this.viewHeight,
      visible: facing && Math.abs(out.x) < 1.1 && Math.abs(out.y) < 1.1,
      depth,
    };
  }

  dispose() {
    this.stop();
    cancelAnimationFrame(this.resizeRaf);
    this.resizeRaf = 0;
    removeEventListener('resize', this.onResize);
    document.removeEventListener('visibilitychange', this.onVisibility);
    removeEventListener('pointermove', this.onPointerMove);
    removeEventListener('pointerup', this.onPointerUp);
    removeEventListener('pointercancel', this.onPointerUp);
    removeEventListener('blur', this.onBlur);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('lostpointercapture', this.onLostCapture);
    this.canvas.removeEventListener('wheel', this.onWheel);
    for (const pass of this.composer?.passes || []) {
      if (pass === this.bloom) continue;
      (pass as any).dispose?.();
    }
    this.bloom?.dispose();
    this.composer?.dispose();
    for (let i = 0; i < this.shootSlots.length; i++) this.camera.remove(this.shootSlots[i].mesh);
    this.shootSlots.length = 0;
    if (this.cometMesh) {
      this.camera.remove(this.cometMesh);
      this.cometMesh = null;
    }
    this.cometMat = null;
    this.scene.remove(this.camera);
    this.scene.remove(this.explorerSystem.group);
    this.explorerSystem.dispose();
    this.scene.remove(this.planetSystem.group);
    this.planetSystem.dispose();
    this.universeLayer?.dispose();
    this.universeLayer = undefined;
    this.moteMat = undefined;
    this.mistDeepMat = undefined;
    this.mistVeilMat = undefined;
    this.disposables.forEach((d) => d.dispose());
    this.renderer.dispose();
  }
}
