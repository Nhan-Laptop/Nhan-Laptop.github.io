import * as THREE from 'three';
import { TONE_MAP_CHUNK } from './shaders';
import type { Quality } from './engine';

export type PlanetPreset = 'home' | 'universe' | 'none';

export interface PlanetUpdateContext {
  time: number;
  dt: number;
  fade: number;
  camOriginDist: number;
  focusAmt: number;
  exposure: number;
  applyToneMap: number;
  reducedMotion: boolean;
}

export interface PlanetSystem {
  readonly group: THREE.Group;
  update(ctx: PlanetUpdateContext): void;
  dispose(): void;
}

const NOISE3 = /* glsl */ `float h13(vec3 p){p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}float n3(vec3 p){vec3 i=floor(p),f=fract(p);vec3 u=f*f*(3.-2.*f);return mix(mix(mix(h13(i),h13(i+vec3(1,0,0)),u.x),mix(h13(i+vec3(0,1,0)),h13(i+vec3(1,1,0)),u.x),u.y),mix(mix(h13(i+vec3(0,0,1)),h13(i+vec3(1,0,1)),u.x),mix(h13(i+vec3(0,1,1)),h13(i+vec3(1,1,1)),u.x),u.y),u.z);}float fbm(vec3 p){float v=0.,a=.5;for(int i=0;i<4;i++){v+=a*n3(p);p=p*2.03+vec3(1.7,9.2,3.1);a*=.5;}return v;}float rdg(vec3 p){float v=0.,a=.5;for(int i=0;i<3;i++){float n=1.-abs(n3(p)*2.-1.);v+=a*n*n;p=p*2.07+vec3(4.1,1.3,7.7);a*=.5;}return v;}`;

const RING_FN = /* glsl */ `float ringDens(float x){if(x<.0||x>1.)return .0;float c=.28*smoothstep(.0,.05,x)*(1.-smoothstep(.19,.24,x));float b=.92*smoothstep(.22,.28,x)*(1.-smoothstep(.585,.62,x));float a=.62*smoothstep(.665,.71,x)*(1.-smoothstep(.95,1.,x));float ed=(x-.86)/.011;float encke=1.-.85*exp(-ed*ed);return(c+b+a)*encke;}float ringShadow(vec3 P,vec3 L,float rin,float rout){if(abs(L.y)<1e-4)return 1.;float t= -P.y/L.y;if(t<=.0)return 1.;vec3 Q=P+t*L;float x=(length(Q.xz)-rin)/(rout-rin);return 1.-ringDens(x)*.88;}`;

const VARY = /* glsl */ `varying vec3 vN;varying vec3 vWN;varying vec3 vWP;`;
const UL = /* glsl */ `uniform vec3 uLight;uniform float uVisibility;uniform float uFade;`;
const OUT = /* glsl */ `
  gl_FragColor=vec4(applyLowTierOutput(col*uFade),uVisibility);
}`;

const SPHERE_VERT = /* glsl */ `uniform float uRadius;varying vec3 vN;varying vec3 vP;varying vec3 vWN;varying vec3 vWP;void main(){vN=normalize(normal);vP=position*uRadius;vWN=normalize(mat3(modelMatrix)*normal);vec4 wp=modelMatrix*vec4(position,1.);vWP=wp.xyz;gl_Position=projectionMatrix*viewMatrix*wp;}`;

const RING_VERT = /* glsl */ `varying vec3 vP;void main(){vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;

const ATMO_VERT = /* glsl */ `varying vec3 vWN;varying vec3 vWP;void main(){vWN=normalize(mat3(modelMatrix)*normal);vec4 wp=modelMatrix*vec4(position,1.);vWP=wp.xyz;gl_Position=projectionMatrix*viewMatrix*wp;}`;

const ATMO_FRAG = /* glsl */ `varying vec3 vWN;varying vec3 vWP;uniform vec3 uLightW;uniform float uVisibility;uniform float uFade;uniform float uStrength;uniform vec3 uColA;uniform vec3 uColB;${TONE_MAP_CHUNK}void main(){vec3 WN=normalize(vWN);vec3 V=normalize(cameraPosition-vWP);float ndv=abs(dot(WN,V));float halo=smoothstep(.0,.30,ndv)*(1.-smoothstep(.33,.44,ndv));halo*=halo;float lit=smoothstep(-.25,.65,dot(WN,normalize(uLightW)));vec3 col=mix(uColB,uColA,lit)*halo*uStrength*uVisibility*uFade;gl_FragColor=vec4(applyLowTierAdditive(col),1.);}`;

const GIANT_FRAG = /* glsl */ `${VARY}varying vec3 vP;${UL}uniform float uTime;uniform vec3 uColA;uniform vec3 uColB;uniform vec3 uColC;uniform vec3 uColD;uniform vec2 uRing;uniform float uBand;uniform float uStorm;${TONE_MAP_CHUNK}${NOISE3}${RING_FN}void main(){vec3 N=normalize(vN);vec3 L=normalize(uLight);vec3 WN=normalize(vWN);vec3 V=normalize(cameraPosition-vWP);vec3 p=N*2.2;float w1=fbm(p+vec3(.0,uTime*.008,.0));float w2=fbm(p*2.1+vec3(5.2,1.3,7.4));float lat=N.y+(w1-.5)*.16+(w2-.5)*.05;float band=.5+.5*sin(lat*uBand+sin(lat*uBand*.5)*1.3+w1*3.);float fine=fbm(vec3(N.x*5.5+w2*1.5,lat*24.,N.z*5.5-w1*1.5));vec3 alb=mix(uColB,uColA,smoothstep(.24,.80,band*.66+fine*.52));alb=mix(alb,uColC,smoothstep(.54,.9,fine)*.44);if(uStorm>.5){vec3 sd=normalize(vec3(.34,.06,.94));float ang=acos(clamp(dot(N,sd),-1.,1.));vec3 t1=normalize(cross(sd,vec3(.0,1.,.0)));vec3 t2=cross(sd,t1);float rot=atan(dot(N,t2),dot(N,t1)+1e-6);float sp=.5+.5*sin(ang*28.-rot*2.5-uTime*.25+fbm(N*6.)*2.);vec3 sc=mix(vec3(.66,.46,.30),vec3(.56,.22,.12),sp);alb=mix(alb,sc,exp(-ang*ang*7.5)*.86);}float ndl=dot(N,L);float dif=max(ndl,.0);float soft=smoothstep(-.18,.6,ndl);vec3 col=alb*(.015+.84*dif);col+=vec3(.008,.010,.030)*(.5+.5*alb.g);float fres=pow(clamp(1.-dot(WN,V),.0,1.),3.2);col+=mix(vec3(.05,.06,.18),uColD,soft)*fres*.40;col*=ringShadow(vP,L,uRing.x,uRing.y);${OUT}`;

const VESPER_FRAG = /* glsl */ `${VARY}${UL}uniform vec3 uLightW;uniform float uTime;${TONE_MAP_CHUNK}${NOISE3}void main(){vec3 N=normalize(vN);vec3 WN=normalize(vWN);vec3 L=normalize(uLight);vec3 LW=normalize(uLightW);vec3 V=normalize(cameraPosition-vWP);float warp=fbm(N*2.0+vec3(1.3,4.7,2.2));float rid=rdg(N*3.4+warp*.85);float ice=fbm(N*4.2-warp*.9);float ndl=dot(N,L);float dif=max(ndl,.0);float soft=smoothstep(-.22,.52,ndl);vec3 alb=mix(vec3(.020,.045,.11),vec3(.24,.40,.58),smoothstep(.24,.84,rid*.7+ice*.3));alb=mix(alb,vec3(.38,.56,.74),smoothstep(.60,.92,rid)*.35);vec3 col=alb*(.014+.84*dif);vec3 H=normalize(LW+V);float spec=pow(max(dot(WN,H),.0),26.)*smoothstep(.08,.55,dot(WN,LW))*(.4+.6*rid);col+=vec3(.45,.66,.86)*spec*.36;col+=vec3(.006,.010,.028)*(.5+.5*N.y);float fres=pow(clamp(1.-dot(WN,V),.0,1.),3.2);col+=mix(vec3(.06,.10,.26),vec3(.34,.60,.74),soft)*fres*.48;float pole=smoothstep(.56,.88,abs(N.y));float rib=.5+.5*sin(atan(N.z,N.x+1e-6)*4.+N.y*9.+uTime*.45+warp*2.8);float curtain=pow(rib,2.6)*smoothstep(.28,.82,fbm(N*2.6+vec3(.0,uTime*.06,.0)));float night=1.-smoothstep(-.18,.12,ndl);float amt=pole*curtain*night;vec3 aur=mix(vec3(.20,.82,.54),vec3(.30,.46,.95),.5+.5*sin(uTime*.21+N.z*3.));col+=min(aur*amt*.75,vec3(0.55));${OUT}`;

const CINDER_FRAG = /* glsl */ `${VARY}${UL}${TONE_MAP_CHUNK}${NOISE3}void main(){vec3 N=normalize(vN);vec3 L=normalize(uLight);vec3 WN=normalize(vWN);vec3 V=normalize(cameraPosition-vWP);float ndl=dot(N,L);float dif=max(ndl,.0);vec3 q=N*3.8+vec3(.4,1.9,2.7);float warp=fbm(q*1.3);float ridge=rdg(q+warp*1.1);float basalt=fbm(q*3.1+ridge*1.5);vec3 obs=mix(vec3(.016,.014,.024),vec3(.085,.070,.075),ridge*.65+basalt*.35);vec3 col=obs*(.03+.95*dif);float vein=rdg(N*6.+warp*2.2);float fissure=smoothstep(.64,.88,vein)*smoothstep(.38,.76,basalt*.6+vein*.4);vec3 lava=mix(vec3(.95,.58,.24),vec3(.92,.34,.48),smoothstep(.3,.78,fbm(N*4.2+3.)));float night=1.-smoothstep(-.1,.45,ndl);vec3 emit=min(lava*fissure*(.38+.58*night+.20*dif),vec3(0.92));col+=emit;float fres=pow(clamp(1.-dot(WN,V),.0,1.),3.4);col+=mix(vec3(.12,.06,.08),vec3(.88,.54,.28),smoothstep(-.3,.35,ndl))*fres*.68;col=min(col,vec3(0.95));${OUT}`;

const NYX_FRAG = /* glsl */ `${VARY}${UL}${TONE_MAP_CHUNK}${NOISE3}void main(){vec3 N=normalize(vN);vec3 L=normalize(uLight);vec3 WN=normalize(vWN);vec3 V=normalize(cameraPosition-vWP);float ndl=dot(N,L);float dif=max(ndl,.0);float frost=fbm(N*4.2+vec3(2.1,.7,5.3));float ridge=rdg(N*5.8);vec3 alb=mix(vec3(.007,.008,.017),vec3(.075,.082,.14),smoothstep(.42,.86,ridge)*.75+frost*.25);vec3 col=alb*(.02+.86*dif);col+=vec3(.005,.006,.018)*(.4+.6*N.y);float fres=pow(clamp(1.-dot(WN,V),.0,1.),3.4);vec3 rim=mix(vec3(.24,.30,.72),vec3(.86,.60,.36),smoothstep(-.18,.35,ndl));col+=rim*fres*(.16+.82*smoothstep(-.22,.32,ndl));${OUT}`;

const MOON_FRAG = /* glsl */ `${VARY}${UL}uniform vec3 uColA;uniform vec3 uColB;${TONE_MAP_CHUNK}${NOISE3}void main(){vec3 N=normalize(vN);vec3 WN=normalize(vWN);vec3 L=normalize(uLight);float ndl=dot(WN,L);float dif=max(ndl,.0);float crater=rdg(N*5.+vec3(1.7));float fine=fbm(N*13.-vec3(2.));float mare=smoothstep(.3,.68,fbm(N*3.+7.));vec3 alb=mix(uColA,uColB,smoothstep(.22,.75,crater*.7+fine*.5));alb*=.70+.36*(1.-mare);vec3 col=alb*(.02+.78*dif);col+=vec3(.006,.008,.020)*(.5+.5*WN.y);vec3 V=normalize(cameraPosition-vWP);col+=uColB*(pow(clamp(1.-dot(WN,V),.0,1.),3.2)*.14*smoothstep(-.2,.4,ndl));${OUT}`;

const RING_FRAG = /* glsl */ `varying vec3 vP;${UL}uniform vec2 uRing;uniform float uPlanetR;uniform vec3 uColA;uniform vec3 uColB;${TONE_MAP_CHUNK}${RING_FN}void main(){float r=length(vP.xz);float x=(r-uRing.x)/(uRing.y-uRing.x);float dens=ringDens(x);if(dens<.004)discard;vec3 L=normalize(uLight);float tca= -dot(vP,L);float d=sqrt(max(dot(vP,vP)-tca*tca,.0));float sh=tca>.0?1.-smoothstep(uPlanetR*.94,uPlanetR*1.04,d):.0;float grain=.72+.28*sin(x*190.+sin(x*67.)*2.);float phase=.76+.24*max(dot(normalize(vP),L),.0);vec3 col=mix(uColA,uColB,smoothstep(.25,.95,x))*grain*phase*(1.-.94*sh);float alpha=clamp(dens*uVisibility*uFade*.94,.0,1.);gl_FragColor=vec4(applyLowTierOutput(col),alpha);}`;

const SEGS: Record<Quality, { w: number; h: number; ring: number }> = {
  high: { w: 48, h: 32, ring: 128 },
  medium: { w: 36, h: 24, ring: 96 },
  low: { w: 24, h: 16, ring: 64 },
};

const col3 = (r: number, g: number, b: number) => new THREE.Color(r, g, b);
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));
const smooth = (t: number) => t * t * (3 - 2 * t);
const tone = () => ({ uApplyToneMap: { value: 0 }, uExposure: { value: 0.95 } });

function ringGeo(rin: number, rout: number, seg: number) {
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array((seg + 1) * 6);
  const idx: number[] = [];
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const o = i * 6;
    pos[o] = c * rin;
    pos[o + 1] = 0;
    pos[o + 2] = s * rin;
    pos[o + 3] = c * rout;
    pos[o + 4] = 0;
    pos[o + 5] = s * rout;
    if (i < seg) {
      const v = i * 2;
      idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
    }
  }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

export function createPlanetSystem(preset: PlanetPreset, quality: Quality): PlanetSystem {
  const group = new THREE.Group();
  group.name = 'planetSystem';
  const disposables: { dispose(): void }[] = [];
  const mats: THREE.ShaderMaterial[] = [];
  const updaters: ((c: PlanetUpdateContext) => void)[] = [];
  let drift = 0;
  if (preset === 'none') {
    return {
      group,
      update() {},
      dispose() {
        group.removeFromParent();
      },
    };
  }

  const seg = SEGS[quality];
  const sphereGeo = new THREE.SphereGeometry(1, seg.w, seg.h);
  disposables.push(sphereGeo);

  const addMat = (vert: string, frag: string, opts: THREE.ShaderMaterialParameters) => {
    const m = new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, ...opts });
    disposables.push(m);
    mats.push(m);
    return m;
  };

  const addSphere = (parent: THREE.Object3D, R: number, frag: string, extra: Record<string, THREE.IUniform>) => {
    const mat = addMat(SPHERE_VERT, frag, {
      transparent: false,
      depthTest: true,
      depthWrite: true,
      uniforms: { uRadius: { value: R }, uVisibility: { value: 1 }, uFade: { value: 1 }, ...tone(), ...extra },
    });
    const mesh = new THREE.Mesh(sphereGeo, mat);
    mesh.scale.setScalar(R);
    mesh.renderOrder = 0.5;
    parent.add(mesh);
    return { mesh, mat };
  };

  const addAtmo = (
    parent: THREE.Object3D,
    R: number,
    lightW: THREE.Vector3,
    strength: number,
    colA: [number, number, number],
    colB: [number, number, number],
  ) => {
    const mat = addMat(ATMO_VERT, ATMO_FRAG, {
      transparent: true,
      depthTest: true,
      depthWrite: false,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uVisibility: { value: 1 },
        uFade: { value: 1 },
        uStrength: { value: strength },
        uColA: { value: col3(...colA) },
        uColB: { value: col3(...colB) },
        uLightW: { value: lightW },
        ...tone(),
      },
    });
    const mesh = new THREE.Mesh(sphereGeo, mat);
    mesh.scale.setScalar(R * 1.06);
    mesh.renderOrder = 5.3;
    parent.add(mesh);
    return { mesh, mat };
  };

  const addRing = (
    parent: THREE.Object3D,
    R: number,
    rin: number,
    rout: number,
    light: THREE.Vector3,
    colA: [number, number, number],
    colB: [number, number, number],
  ) => {
    const geo = ringGeo(rin, rout, seg.ring);
    disposables.push(geo);
    const mat = addMat(RING_VERT, RING_FRAG, {
      transparent: true,
      depthTest: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.NormalBlending,
      uniforms: {
        uLight: { value: light },
        uVisibility: { value: 1 },
        uFade: { value: 1 },
        uRing: { value: new THREE.Vector2(rin, rout) },
        uPlanetR: { value: R },
        uColA: { value: col3(...colA) },
        uColB: { value: col3(...colB) },
        ...tone(),
      },
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 5.2;
    parent.add(mesh);
    return { mesh, mat };
  };

  const makeBody = (pos: [number, number, number], tilt: [number, number, number]) => {
    const g = new THREE.Group();
    g.position.set(pos[0], pos[1], pos[2]);
    const e = new THREE.Euler(tilt[0], tilt[1], tilt[2]);
    g.rotation.copy(e);
    group.add(g);
    return { g, q: new THREE.Quaternion().setFromEuler(e) };
  };

  const addOrbitingMoon = (
    parent: THREE.Object3D,
    R: number,
    orbitR: number,
    angle: number,
    speed: number,
    light: THREE.Vector3,
    colA: [number, number, number],
    colB: [number, number, number],
  ) => {
    const pivot = new THREE.Group();
    parent.add(pivot);
    const m = addSphere(pivot, R, MOON_FRAG, {
      uLight: { value: light },
      uColA: { value: col3(...colA) },
      uColB: { value: col3(...colB) },
    });
    m.mesh.position.set(orbitR, 0, 0);
    updaters.push((c) => {
      pivot.rotation.y = -(angle + (c.reducedMotion ? 0 : c.time * speed));
    });
    return m;
  };

  const dirLight = (
    lightW: THREE.Vector3,
    lightLocal: THREE.Vector3,
    invQ: THREE.Quaternion,
  ) => {
    lightLocal.copy(lightW).applyQuaternion(invQ);
    updaters.push(() => {
      lightLocal.copy(lightW).applyAxisAngle(Y_AXIS, -drift).applyQuaternion(invQ);
    });
  };

  /* ------------------------------------------------------------ bodies */

  if (preset === 'home') {
    // Aurelia — hero ringed gas giant (3/4 directional key light).
    {
      const R = 3.55;
      const tilt: [number, number, number] = [-0.05, 0, 0.314];
      const { g, q } = makeBody([21.77, 40.65, 33.88], tilt);
      const lightW = v3(-0.6324, -0.3093, 0.7102).normalize();
      const light = v3();
      dirLight(lightW, light, q.clone().invert());
      const rin = 1.34 * R;
      const rout = 2.18 * R;
      addSphere(g, R, GIANT_FRAG, {
        uLight: { value: light },
        uTime: { value: 0 },
        uRing: { value: new THREE.Vector2(rin, rout) },
        uColA: { value: col3(0.52, 0.27, 0.11) },
        uColB: { value: col3(0.68, 0.54, 0.37) },
        uColC: { value: col3(0.03, 0.04, 0.12) },
        uColD: { value: col3(0.62, 0.40, 0.20) },
        uBand: { value: 34.0 },
        uStorm: { value: 1.0 },
      });
      addAtmo(g, R, lightW, 0.24, [0.82, 0.54, 0.24], [0.08, 0.10, 0.28]);
      addRing(g, R, rin, rout, light, [0.54, 0.43, 0.30], [0.34, 0.36, 0.48]);
      addOrbitingMoon(g, 0.54, 2.85 * R, 0.42, 0.07, lightW, [0.07, 0.08, 0.12], [0.48, 0.48, 0.54]);
    }

    // Vesper — fractured ice crust + polar aurora curtains (core-lit).
    {
      const R = 2.2;
      const { g, q } = makeBody([9.9, 41.3, 14.53], [0.22, 0, -0.24]);
      const base = v3(9.9, 41.3, 14.53);
      const coreDir = base.clone().multiplyScalar(-1).normalize();
      const local = coreDir.clone().applyQuaternion(q.clone().invert());
      const lightW = coreDir.clone();
      updaters.push(() => {
        lightW.copy(coreDir).applyAxisAngle(Y_AXIS, drift);
      });
      addSphere(g, R, VESPER_FRAG, {
        uLight: { value: local },
        uLightW: { value: lightW },
        uTime: { value: 0 },
      });
      addAtmo(g, R, lightW, 0.22, [0.32, 0.72, 0.62], [0.12, 0.18, 0.44]);
      if (quality === 'high') {
        addOrbitingMoon(g, 0.3, 2.25 * R, 2.3, 0.09, lightW, [0.08, 0.12, 0.20], [0.52, 0.62, 0.72]);
      }
    }

    // Cinder — obsidian basalt + natural crystalline/geothermal lava veins.
    {
      const R = 1.6;
      const { g, q } = makeBody([26.42, 8.86, 2.61], [0.15, 0, 0.28]);
      const lightW = v3(-0.7031, -0.4311, 0.5655).normalize();
      const light = v3();
      dirLight(lightW, light, q.clone().invert());
      addSphere(g, R, CINDER_FRAG, { uLight: { value: light } });
      addAtmo(g, R, lightW, 0.24, [0.85, 0.52, 0.30], [0.16, 0.08, 0.10]);
    }

    // Nyx — proximity-revealed obsidian/frost world with warm-periwinkle rim.
    {
      const R = 1.35;
      const { g, q } = makeBody([4.42, 2.68, -3.14], [-0.18, 0, 0.14]);
      const base = v3(4.42, 2.68, -3.14);
      const coreDir = base.clone().multiplyScalar(-1).normalize();
      const local = coreDir.clone().applyQuaternion(q.clone().invert());
      const lightW = coreDir.clone();
      updaters.push(() => {
        lightW.copy(coreDir).applyAxisAngle(Y_AXIS, drift);
      });
      const sph = addSphere(g, R, NYX_FRAG, { uLight: { value: local } });
      const atmo = addAtmo(g, R, lightW, 0.26, [0.70, 0.54, 0.92], [0.10, 0.12, 0.30]);
      updaters.push((c) => {
        const t = clamp01((26.5 - c.camOriginDist) / (26.5 - 22.8));
        const vis = smooth(t);
        g.visible = vis > 0.005;
        if (!g.visible) return;
        sph.mat.uniforms.uVisibility.value = vis;
        atmo.mat.uniforms.uVisibility.value = vis;
        const fade = vis < 0.98;
        if (sph.mat.transparent !== fade) {
          sph.mat.transparent = fade;
          sph.mat.depthWrite = !fade;
        }
        sph.mesh.renderOrder = fade ? 5.1 : 0.5;
      });
    }
  } else if (preset === 'universe') {
    // Halo_Uni — universe-only sentinel ringed ice giant in upper-right open sky.
    const R = 4.3;
    const { g, q } = makeBody([48.27, 9.85, -37.85], [-0.08, 0.25, 0.30]);
    const lightW = v3(-0.6956, -0.3654, 0.6186).normalize();
    const light = v3();
    dirLight(lightW, light, q.clone().invert());
    const rin = 1.42 * R;
    const rout = 2.28 * R;
    const sph = addSphere(g, R, GIANT_FRAG, {
      uLight: { value: light },
      uTime: { value: 0 },
      uRing: { value: new THREE.Vector2(rin, rout) },
      uColA: { value: col3(0.14, 0.10, 0.38) },
      uColB: { value: col3(0.36, 0.44, 0.80) },
      uColC: { value: col3(0.64, 0.70, 0.88) },
      uColD: { value: col3(0.52, 0.60, 0.90) },
      uBand: { value: 26.0 },
      uStorm: { value: 0.0 },
    });
    const atmo = addAtmo(g, R, lightW, 0.24, [0.48, 0.56, 0.92], [0.10, 0.10, 0.32]);
    const ring = addRing(g, R, rin, rout, light, [0.46, 0.44, 0.78], [0.26, 0.24, 0.60]);
    updaters.push((c) => {
      const vis = 1 + (0.15 - 1) * smooth(clamp01(c.focusAmt));
      g.visible = vis > 0.005;
      if (!g.visible) return;
      sph.mat.uniforms.uVisibility.value = vis;
      ring.mat.uniforms.uVisibility.value = vis;
      atmo.mat.uniforms.uVisibility.value = vis;
      const fade = vis < 0.98;
      if (sph.mat.transparent !== fade) {
        sph.mat.transparent = fade;
        sph.mat.depthWrite = !fade;
      }
      sph.mesh.renderOrder = fade ? 5.1 : 0.5;
    });
  }

  return {
    group,
    update(ctx) {
      if (!ctx.reducedMotion) drift += ctx.dt * 0.0008;
      group.rotation.y = drift;
      for (const u of updaters) u(ctx);
      for (const m of mats) {
        m.uniforms.uApplyToneMap.value = ctx.applyToneMap;
        m.uniforms.uExposure.value = ctx.exposure;
        m.uniforms.uFade.value = ctx.fade;
        if (m.uniforms.uTime) m.uniforms.uTime.value = ctx.time;
      }
    },
    dispose() {
      group.removeFromParent();
      group.clear();
      for (const d of disposables) d.dispose();
      disposables.length = 0;
      mats.length = 0;
      updaters.length = 0;
    },
  };
}
