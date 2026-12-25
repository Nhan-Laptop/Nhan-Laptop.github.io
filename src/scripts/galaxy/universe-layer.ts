/* /universe.html constellation filaments + 26 real WebGL post stars.
 *
 * Two draw calls total (1 LineSegments + 1 Points), living inside the rotating `galaxy` group so
 * the stars rotate and depth-occlude behind Halo_Uni and the galactic core natively. DOM markers
 * stay purely as invisible 44px hit targets, focus rings and hover labels. */
import * as THREE from 'three';
import { TONE_MAP_CHUNK } from './shaders';

export type UniverseEdgeKind = 'series' | 'tag';

export interface UniverseEdge {
  a: number;
  b: number;
  kind: UniverseEdgeKind;
}

export interface UniverseLayerSpec {
  /** Galaxy-local positions for each post star (same coordinates as DOM markers). */
  positions: Float32Array;
  /** Linear RGB colour per post star (category token). */
  colors: Float32Array;
  edges: UniverseEdge[];
  reducedMotion?: boolean;
}

export interface UniverseLayerContext {
  time: number;
  dt: number;
  fade: number;
  pointScale: number;
  pixelRatio: number;
  applyToneMap: number;
  exposure: number;
  reducedMotion: boolean;
}

export interface UniverseLayer {
  readonly group: THREE.Group;
  readonly lines: THREE.LineSegments;
  readonly stars: THREE.Points;
  setFocus(index: number | null): void;
  setHover(index: number | null): void;
  setVisibility(targets: ArrayLike<number>): void;
  update(ctx: UniverseLayerContext): void;
  dispose(): void;
}

const LINE_VERT = /* glsl */ `
attribute vec2 aIdx;
attribute vec2 aVis;
attribute vec2 aMeta;
uniform float uFocusIndex;
uniform float uHoverIndex;
uniform float uFocusAmt;
uniform float uHoverAmt;
uniform float uTime;
uniform float uFade;
uniform float uPulse;
uniform vec3 uColorTag;
uniform vec3 uColorSeries;
varying vec3 vColor;
varying float vIntensity;
void main() {
  float a = aIdx.x;
  float b = aIdx.y;
  bool onFocus = uFocusIndex > -0.5 && (abs(a - uFocusIndex) < 0.5 || abs(b - uFocusIndex) < 0.5);
  bool onHover = uHoverIndex > -0.5 && (abs(a - uHoverIndex) < 0.5 || abs(b - uHoverIndex) < 0.5);
  float connect = max(onFocus ? uFocusAmt : 0.0, onHover ? uHoverAmt : 0.0);
  float activeAmt = max(uFocusAmt, uHoverAmt);
  float kind = aMeta.x;
  float restAmt = mix(0.034, 0.055, kind);
  float connectedAmt = mix(0.155, 0.180, kind);
  float unrelatedAmt = 0.015;
  float pulse = 1.0 + 0.10 * sin(uTime * 1.65 + aMeta.y * 6.2831853) * uPulse;
  float intensity = mix(restAmt, unrelatedAmt, activeAmt);
  intensity = mix(intensity, connectedAmt * pulse, connect);
  intensity *= min(aVis.x, aVis.y) * uFade;
  vColor = mix(uColorTag, uColorSeries, kind);
  vIntensity = intensity;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const LINE_FRAG = /* glsl */ `
varying vec3 vColor;
varying float vIntensity;
${TONE_MAP_CHUNK}
void main() {
  vec3 col = min(vColor * vIntensity, vec3(0.18));
  if (dot(col, vec3(1.0)) <= 0.0004) discard;
  gl_FragColor = vec4(applyLowTierAdditive(col), 1.0);
}`;

const STAR_VERT = /* glsl */ `
attribute vec3 aColor;
attribute float aIndex;
attribute float aVis;
uniform float uScale;
uniform float uPixelRatio;
uniform float uSize;
uniform float uFocusIndex;
uniform float uHoverIndex;
uniform float uFocusAmt;
uniform float uHoverAmt;
varying vec3 vColor;
varying float vBoost;
varying float vVis;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vec4 mv = viewMatrix * wp;
  float dist = max(-mv.z, 1.0);
  bool focused = uFocusIndex > -0.5 && abs(aIndex - uFocusIndex) < 0.5;
  bool hovered = uHoverIndex > -0.5 && abs(aIndex - uHoverIndex) < 0.5;
  float boost = 1.0 + 0.42 * (focused ? uFocusAmt : 0.0) + 0.30 * (hovered ? uHoverAmt : 0.0);
  float px = clamp(uScale * uSize * boost / dist, 9.5 * uPixelRatio, 56.0 * uPixelRatio);
  gl_PointSize = px;
  gl_Position = projectionMatrix * mv;
  vColor = aColor;
  vBoost = boost;
  vVis = aVis;
}`;

const STAR_FRAG = /* glsl */ `
varying vec3 vColor;
varying float vBoost;
varying float vVis;
uniform float uTime;
uniform float uFade;
uniform float uTwinkle;
${TONE_MAP_CHUNK}
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;
  float r2 = r * r;
  float core = exp(-r2 * 34.0);
  float halo = exp(-r2 * 6.2) * 0.55 + exp(-r2 * 2.1) * 0.12;
  vec2 q = abs(p);
  float fade = 1.0 - smoothstep(0.6, 1.0, r);
  float spikeX = exp(-q.y * 15.0) * exp(-q.x * 4.6) * fade;
  float spikeY = exp(-q.x * 15.0) * exp(-q.y * 4.6) * fade;
  float spikes = (spikeX + spikeY) * 0.30;
  float edge = 1.0 - smoothstep(0.84, 1.0, r);
  float shimmer = 1.0 + 0.06 * sin(uTime * 1.35 + vColor.r * 9.0 + vColor.b * 5.0) * uTwinkle;
  float amp = vBoost * vVis * uFade * shimmer;
  // Non-pinpoint halo/spikes stay <= 0.20 linear (below bloom threshold); only the tiny core is pinpoint bright.
  vec3 haloCol = vColor * (halo * 0.34 + spikes * 0.55) * amp * edge;
  haloCol = min(haloCol, vec3(0.20));
  vec3 coreCol = mix(vColor, vec3(1.0), 0.55) * core * amp * edge * 0.95;
  vec3 col = min(haloCol + coreCol, vec3(1.05));
  if (dot(col, vec3(1.0)) <= 0.0006) discard;
  gl_FragColor = vec4(applyLowTierAdditive(col), 1.0);
}`;

export function createUniverseLayer(spec: UniverseLayerSpec): UniverseLayer {
  const group = new THREE.Group();
  group.name = 'universeLayer';
  const count = spec.positions.length / 3;
  const edges = spec.edges;
  const reducedDefault = !!spec.reducedMotion;

  /* ------------------------------------------------------------ filaments */
  const eCount = edges.length;
  const linePos = new Float32Array(eCount * 6);
  const lineIdx = new Float32Array(eCount * 4);
  const lineMeta = new Float32Array(eCount * 4);
  const lineVis = new Float32Array(eCount * 4);
  for (let i = 0; i < eCount; i++) {
    const e = edges[i];
    const a = Math.max(0, Math.min(count - 1, e.a));
    const b = Math.max(0, Math.min(count - 1, e.b));
    const ax = spec.positions[a * 3];
    const ay = spec.positions[a * 3 + 1];
    const az = spec.positions[a * 3 + 2];
    const bx = spec.positions[b * 3];
    const by = spec.positions[b * 3 + 1];
    const bz = spec.positions[b * 3 + 2];
    const o = i * 6;
    linePos[o] = ax; linePos[o + 1] = ay; linePos[o + 2] = az;
    linePos[o + 3] = bx; linePos[o + 4] = by; linePos[o + 5] = bz;
    const io = i * 4;
    lineIdx[io] = a; lineIdx[io + 1] = b;
    lineIdx[io + 2] = a; lineIdx[io + 3] = b;
    const mo = i * 4;
    const kind = e.kind === 'series' ? 1 : 0;
    const seed = ((i + 1) * 0.6180339887) % 1;
    lineMeta[mo] = kind;
    lineMeta[mo + 1] = seed;
    lineMeta[mo + 2] = kind;
    lineMeta[mo + 3] = seed;
    lineVis[io] = 1; lineVis[io + 1] = 1;
    lineVis[io + 2] = 1; lineVis[io + 3] = 1;
  }
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.BufferAttribute(linePos, 3));
  lineGeo.setAttribute('aIdx', new THREE.BufferAttribute(lineIdx, 2));
  lineGeo.setAttribute('aMeta', new THREE.BufferAttribute(lineMeta, 2));
  lineGeo.setAttribute('aVis', new THREE.BufferAttribute(lineVis, 2));

  const lineMat = new THREE.ShaderMaterial({
    vertexShader: LINE_VERT,
    fragmentShader: LINE_FRAG,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uFocusIndex: { value: -1 },
      uHoverIndex: { value: -1 },
      uFocusAmt: { value: 0 },
      uHoverAmt: { value: 0 },
      uTime: { value: 0 },
      uFade: { value: 0 },
      uPulse: { value: reducedDefault ? 0 : 1 },
      uColorTag: { value: new THREE.Color('#b0c0ff') },
      uColorSeries: { value: new THREE.Color('#ffd093') },
      uApplyToneMap: { value: 0 },
      uExposure: { value: 0.95 },
    },
  });
  const lines = new THREE.LineSegments(lineGeo, lineMat);
  lines.frustumCulled = false;
  lines.renderOrder = 4.8;
  group.add(lines);

  /* --------------------------------------------------------------- stars */
  const starGeo = new THREE.BufferGeometry();
  const starIdx = new Float32Array(count);
  const starVis = new Float32Array(count).fill(1);
  for (let i = 0; i < count; i++) {
    starIdx[i] = i;
    starVis[i] = 1;
  }
  starGeo.setAttribute('position', new THREE.BufferAttribute(spec.positions.slice(), 3));
  starGeo.setAttribute('aColor', new THREE.BufferAttribute(spec.colors.slice(), 3));
  starGeo.setAttribute('aIndex', new THREE.BufferAttribute(starIdx, 1));
  starGeo.setAttribute('aVis', new THREE.BufferAttribute(starVis, 1));

  const starMat = new THREE.ShaderMaterial({
    vertexShader: STAR_VERT,
    fragmentShader: STAR_FRAG,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uScale: { value: 1 },
      uPixelRatio: { value: 1 },
      uSize: { value: 2.55 },
      uFocusIndex: { value: -1 },
      uHoverIndex: { value: -1 },
      uFocusAmt: { value: 0 },
      uHoverAmt: { value: 0 },
      uTime: { value: 0 },
      uFade: { value: 0 },
      uTwinkle: { value: reducedDefault ? 0 : 1 },
      uApplyToneMap: { value: 0 },
      uExposure: { value: 0.95 },
    },
  });
  const stars = new THREE.Points(starGeo, starMat);
  stars.frustumCulled = false;
  stars.renderOrder = 5.38;
  group.add(stars);

  const visTargets = new Float32Array(count).fill(1);
  const visCur = new Float32Array(count).fill(1);
  let visDirty = true;

  let focusTargetIdx = -1;
  let focusUniformIdx = -1;
  let focusWanted = 0;
  let focusAmt = 0;
  let hoverTargetIdx = -1;
  let hoverUniformIdx = -1;
  let hoverWanted = 0;
  let hoverAmt = 0;

  const writeStarVis = () => {
    const attr = starGeo.getAttribute('aVis') as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    arr.set(visCur);
    attr.needsUpdate = true;
  };
  const writeEdgeVis = () => {
    const attr = lineGeo.getAttribute('aVis') as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    for (let i = 0; i < eCount; i++) {
      const e = edges[i];
      const a = Math.max(0, Math.min(count - 1, e.a));
      const b = Math.max(0, Math.min(count - 1, e.b));
      const io = i * 4;
      const va = visCur[a];
      const vb = visCur[b];
      arr[io] = va; arr[io + 1] = vb;
      arr[io + 2] = va; arr[io + 3] = vb;
    }
    attr.needsUpdate = true;
  };
  writeStarVis();
  writeEdgeVis();

  const layer: UniverseLayer = {
    group,
    lines,
    stars,
    setFocus(index: number | null) {
      if (index === null || index < 0) {
        focusWanted = 0;
        return;
      }
      if (index !== focusTargetIdx) {
        focusTargetIdx = index;
        focusUniformIdx = index;
        if (!reducedDefault) focusAmt = 0;
      }
      focusWanted = 1;
    },
    setHover(index: number | null) {
      if (index === null || index < 0) {
        hoverWanted = 0;
        return;
      }
      if (index !== hoverTargetIdx) {
        hoverTargetIdx = index;
        hoverUniformIdx = index;
        if (!reducedDefault) hoverAmt = 0;
      }
      hoverWanted = 1;
    },
    setVisibility(targets: ArrayLike<number>) {
      for (let i = 0; i < count; i++) visTargets[i] = targets[i] ?? 1;
    },
    update(ctx: UniverseLayerContext) {
      const reduced = ctx.reducedMotion;
      const kv = reduced ? 1 : 1 - Math.exp(-ctx.dt * 7.0);
      let changed = false;
      for (let i = 0; i < count; i++) {
        const next = visCur[i] + (visTargets[i] - visCur[i]) * kv;
        if (Math.abs(next - visCur[i]) > 0.0005 || (reduced && next !== visCur[i])) {
          visCur[i] = Math.abs(next - visTargets[i]) < 0.002 ? visTargets[i] : next;
          changed = true;
        }
      }
      if (changed || visDirty) {
        visDirty = false;
        writeStarVis();
        writeEdgeVis();
      }

      const kf = reduced ? 1 : 1 - Math.exp(-ctx.dt * 5.6);
      const kh = reduced ? 1 : 1 - Math.exp(-ctx.dt * 8.8);
      focusAmt += (focusWanted - focusAmt) * kf;
      hoverAmt += (hoverWanted - hoverAmt) * kh;
      if (focusWanted < 0.5 && focusAmt < 0.004) {
        focusAmt = 0;
        focusUniformIdx = -1;
        focusTargetIdx = -1;
      }
      if (hoverWanted < 0.5 && hoverAmt < 0.004) {
        hoverAmt = 0;
        hoverUniformIdx = -1;
        hoverTargetIdx = -1;
      }

      const lu = lineMat.uniforms;
      lu.uFocusIndex.value = focusUniformIdx;
      lu.uHoverIndex.value = hoverUniformIdx;
      lu.uFocusAmt.value = focusAmt;
      lu.uHoverAmt.value = hoverAmt;
      lu.uTime.value = reduced ? 0 : ctx.time;
      lu.uFade.value = ctx.fade;
      lu.uPulse.value = reduced ? 0 : 1;
      lu.uApplyToneMap.value = ctx.applyToneMap;
      lu.uExposure.value = ctx.exposure;

      const su = starMat.uniforms;
      su.uScale.value = ctx.pointScale;
      su.uPixelRatio.value = ctx.pixelRatio;
      su.uFocusIndex.value = focusUniformIdx;
      su.uHoverIndex.value = hoverUniformIdx;
      su.uFocusAmt.value = focusAmt;
      su.uHoverAmt.value = hoverAmt;
      su.uTime.value = reduced ? 0 : ctx.time;
      su.uFade.value = ctx.fade;
      su.uTwinkle.value = reduced ? 0 : 1;
      su.uApplyToneMap.value = ctx.applyToneMap;
      su.uExposure.value = ctx.exposure;
    },
    dispose() {
      group.removeFromParent();
      group.clear();
      lineGeo.dispose();
      starGeo.dispose();
      lineMat.dispose();
      starMat.dispose();
    },
  };
  return layer;
}
