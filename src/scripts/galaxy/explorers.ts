/**
 * Procedural 3D living cosmos entities (zero .glb models, zero external textures):
 * 1. Armillary Scout — dark observatory lens-saucer + 14°-tilted armillary halo ring
 *    patrolling Aurelia -> Vesper -> Cinder with parking orbits, aurora scan cone & ion slingshot.
 * 2. B-612 Horizon Walker — dedicated charcoal moonlet + glowing minimalist silhouette
 *    ("Chú Cuội / Little Prince") strolling & low-g hopping on a tilted horizon with real Z-buffer occlusion.
 */
import * as THREE from 'three';
import { TONE_MAP_CHUNK } from './shaders';
import type { Quality } from './engine';
import type { PlanetAnchorId, PlanetBodyState } from './planets';

export type ExplorerPreset = 'home' | 'universe' | 'none';

export interface ExplorerUpdateContext {
  time: number;
  dt: number;
  fade: number;
  cameraPosition: THREE.Vector3;
  cameraUp: THREE.Vector3;
  focusAmt: number;
  exposure: number;
  applyToneMap: number;
  reducedMotion: boolean;
}

export interface ExplorerSystem {
  readonly group: THREE.Group;
  getBodyState(id: 'b612', outPos: THREE.Vector3): PlanetBodyState | null;
  update(ctx: ExplorerUpdateContext): void;
  dispose(): void;
}

export type BodyStateGetter = (id: PlanetAnchorId, outPos: THREE.Vector3) => PlanetBodyState | null;

const TAU = Math.PI * 2;
const SIN_06 = Math.sin(0.6);

/* --------------------------------------------------------------- shaders */

const EXPLORER_TOKENS_GLSL = /* glsl */ `
const vec3 TOK_INK=vec3(.905,.922,.984);
const vec3 TOK_NEBULA=vec3(.434,.527,1.);
const vec3 TOK_STAR=vec3(1.,.631,.292);
const vec3 TOK_AURORA=vec3(.246,.888,.578);
const vec3 TOK_ROSE=vec3(1.,.381,.527);
`;

const SCOUT_HULL_VERT = /* glsl */ `
attribute float aPart;
attribute float aAngle;
varying vec3 vWN;
varying vec3 vWP;
varying float vPart;
varying float vAngle;
void main(){
  vPart=aPart;
  vAngle=aAngle;
  vWN=normalize(mat3(modelMatrix)*normal);
  vec4 wp=modelMatrix*vec4(position,1.);
  vWP=wp.xyz;
  gl_Position=projectionMatrix*viewMatrix*wp;
}`;

const SCOUT_HULL_FRAG = /* glsl */ `
varying vec3 vWN;
varying vec3 vWP;
varying float vPart;
varying float vAngle;
uniform float uTime,uFade,uScan,uSlingshot,uVisibility;
${TONE_MAP_CHUNK}
${EXPLORER_TOKENS_GLSL}
void main(){
  vec3 N=normalize(vWN);
  vec3 V=normalize(cameraPosition-vWP);
  vec3 L=normalize(-vWP);
  float dif=smoothstep(-.25,.85,dot(N,L));
  float fres=pow(1.-max(dot(N,V),.0),2.8);

  vec3 col;
  if(vPart>.5 && vPart<1.5){
    // Pinpoint warm star-gold cockpit/sensor slits (1-2px)
    col=mix(TOK_STAR,TOK_AURORA,uScan*.35)*.78;
  }else if(vPart>=1.5){
    // Tilted armillary halo ring (<= 0.30 linear) + single pinpoint orbiting beacon bead (7s period)
    float d=mod(vAngle-uTime*.8976+3.14159265,6.2831853)-3.14159265;
    float bead=exp(-(d*d)/.14);
    vec3 baseRing=min(mix(TOK_NEBULA,TOK_AURORA,uScan*.55)*(.18+.14*dif+.08*fres),vec3(.30));
    vec3 beadCol=mix(TOK_STAR,TOK_AURORA,max(uScan,uSlingshot*.75))*.72;
    col=baseRing+beadCol*bead;
  }else{
    // Dark observatory metallic slate hull + crisp starlight/nebula Fresnel rim (<= 0.28 linear)
    vec3 base=vec3(.034,.044,.082)*(.30+.88*dif);
    vec3 rim=min(mix(TOK_NEBULA,TOK_INK,.35)*fres*(.22+.45*dif+.22*uScan),vec3(.28));
    col=base+rim+TOK_AURORA*uScan*.035*(1.-dif);
  }
  // Low-tier direct render boosts emissive core slightly since UnrealBloomPass is off
  col*=mix(1.,1.18,uApplyToneMap);
  gl_FragColor=vec4(applyLowTierOutput(col*uFade*uVisibility),1.);
}`;

const SCOUT_FX_VERT = /* glsl */ `
attribute vec2 aUv;
attribute float aKind;
varying vec2 vUv;
varying float vKind;
varying vec3 vWN;
varying vec3 vWP;
void main(){
  vUv=aUv;
  vKind=aKind;
  vWN=normalize(mat3(modelMatrix)*normal);
  vec4 wp=modelMatrix*vec4(position,1.);
  vWP=wp.xyz;
  gl_Position=projectionMatrix*viewMatrix*wp;
}`;

const SCOUT_FX_FRAG = /* glsl */ `
varying vec2 vUv;
varying float vKind;
varying vec3 vWN;
varying vec3 vWP;
uniform float uFade,uScan,uSlingshot,uVisibility;
${TONE_MAP_CHUNK}
${EXPLORER_TOKENS_GLSL}
void main(){
  vec3 col=vec3(.0);

  if(vKind<.5){
    // Analytic tapered ion trail: vUv.x = 0 (head) -> 1 (tail), vUv.y = -1..1 across ribbon (<= 0.28 linear)
    float across=exp(-vUv.y*vUv.y*3.6);
    float along=pow(max(1.-vUv.x,.0),1.85)*smoothstep(.0,.05,vUv.x);
    vec3 headCol=mix(TOK_STAR,TOK_AURORA,uSlingshot*.85);
    vec3 tailCol=mix(TOK_NEBULA,TOK_AURORA,uSlingshot*.45);
    vec3 tint=mix(headCol,tailCol,smoothstep(.0,.62,vUv.x));
    float amp=(.32+.28*uSlingshot)*across*along;
    col=min(tint*amp,vec3(.28));
  }else if(vKind<1.5){
    // Translucent Fresnel-faded aurora scan cone (<= 0.18 linear)
    vec3 N=normalize(vWN);
    vec3 V=normalize(cameraPosition-vWP);
    float ndv=pow(abs(dot(N,V)),1.4);
    float axial=smoothstep(.0,.16,vUv.x)*(1.-smoothstep(.68,1.,vUv.x));
    float pulse=.86+.14*sin(vUv.x*18.);
    col=min(TOK_AURORA*ndv*axial*pulse*uScan*.18,vec3(.18));
  }else{
    // Curved aurora surface sweep ribbon hugging planet crust (<= 0.20 linear)
    float band=exp(-vUv.y*vUv.y*4.5);
    float edge=sin(clamp(vUv.x,.0,1.)*3.14159265);
    col=min(mix(TOK_AURORA,TOK_NEBULA,.22)*band*edge*uScan*.20,vec3(.20));
  }
  col*=uFade*uVisibility;
  if(dot(col,vec3(1.))<=.0005)discard;
  gl_FragColor=vec4(applyLowTierAdditive(col),1.);
}`;

const B612_VERT = /* glsl */ `
varying vec3 vN;
varying vec3 vWN;
varying vec3 vWP;
void main(){
  vN=normalize(normal);
  vWN=normalize(mat3(modelMatrix)*normal);
  vec4 wp=modelMatrix*vec4(position,1.);
  vWP=wp.xyz;
  gl_Position=projectionMatrix*viewMatrix*wp;
}`;

const B612_FRAG = /* glsl */ `
varying vec3 vN;
varying vec3 vWN;
varying vec3 vWP;
uniform float uFade;
uniform vec3 uLanternPos;
${TONE_MAP_CHUNK}
float h13(vec3 p){p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
float n3(vec3 p){vec3 i=floor(p),f=fract(p);vec3 u=f*f*(3.-2.*f);return mix(mix(mix(h13(i),h13(i+vec3(1,0,0)),u.x),mix(h13(i+vec3(0,1,0)),h13(i+vec3(1,1,0)),u.x),u.y),mix(mix(h13(i+vec3(0,0,1)),h13(i+vec3(1,0,1)),u.x),mix(h13(i+vec3(0,1,1)),h13(i+vec3(1,1,1)),u.x),u.y),u.z);}
void main(){
  vec3 N=normalize(vN);
  vec3 WN=normalize(vWN);
  vec3 V=normalize(cameraPosition-vWP);
  vec3 L=normalize(-vWP);
  float dif=max(dot(WN,L),.0);
  float c1=n3(N*4.8+vec3(1.7,3.1,2.3));
  float c2=n3(N*11.5-vec3(2.4,1.2,4.1));
  float mare=smoothstep(.28,.76,c1*.68+c2*.32);
  vec3 alb=mix(vec3(.011,.013,.026),vec3(.048,.056,.092),mare);
  vec3 col=alb*(.16+.84*dif);
  // Subtle cool starlight rim so the dark moonlet reads cleanly on obsidian void
  float fres=pow(1.-max(dot(WN,V),.0),3.0);
  col+=min(vec3(.434,.527,1.)*fres*(.10+.16*smoothstep(-.2,.5,dot(WN,L))),vec3(.22));
  // Warm --color-star (#ffd093) lantern fill on the B-612 surface beneath the walker (<= 0.24 linear)
  vec3 toLamp=uLanternPos-vWP;
  float lampD2=dot(toLamp,toLamp);
  vec3 lampL=toLamp*inversesqrt(max(lampD2,1e-4));
  float fill=min(.14/(1.+lampD2*2.2),.24)*max(dot(WN,lampL),.15);
  col+=min(vec3(1.,.631,.292)*fill,vec3(.24));
  gl_FragColor=vec4(applyLowTierOutput(col*uFade),1.);
}`;

const WALKER_BODY_VERT = /* glsl */ `
attribute float aLimb;
uniform float uWalkPhase;
uniform float uSquash;
uniform float uLanternRaise;
uniform float uGazeYaw;
varying vec3 vWN;
varying vec3 vWP;
varying vec3 vLocal;
void main(){
  vec3 p=position;
  vec3 n=normal;
  // Articulated legs (aLimb = +/-1) and arms (aLimb = +/-2) without skinning matrices
  if(abs(aLimb)>.5 && abs(aLimb)<1.5){
    float pivotY=.34;
    float ang=sin(uWalkPhase)*aLimb*.46;
    float c=cos(ang),s=sin(ang);
    float dy=p.y-pivotY;
    p.y=pivotY+dy*c-p.z*s;
    p.z=dy*s+p.z*c;
    n=vec3(n.x,n.y*c-n.z*s,n.y*s+n.z*c);
  }else if(abs(aLimb)>=1.5){
    float pivotY=.68;
    float swing=aLimb>0.?(-sin(uWalkPhase)*.22-uLanternRaise*.72):(sin(uWalkPhase)*.28);
    float c=cos(swing),s=sin(swing);
    float dy=p.y-pivotY;
    p.y=pivotY+dy*c-p.z*s;
    p.z=dy*s+p.z*c;
    n=vec3(n.x,n.y*c-n.z*s,n.y*s+n.z*c);
  }
  // Head & upper shoulders turn slightly toward nearby aurora scan beam
  if(p.y>.72 && abs(uGazeYaw)>.001){
    float c=cos(uGazeYaw),s=sin(uGazeYaw);
    p.xz=vec2(p.x*c+p.z*s,-p.x*s+p.z*c);
    n.xz=vec2(n.x*c+n.z*s,-n.x*s+n.z*c);
  }
  // Feet-anchored landing squash / breath
  float sy=1.-uSquash;
  float sxz=1.+uSquash*.52;
  p.x*=sxz;
  p.y*=sy;
  p.z*=sxz;

  vLocal=p;
  vWN=normalize(mat3(modelMatrix)*n);
  vec4 wp=modelMatrix*vec4(p,1.);
  vWP=wp.xyz;
  gl_Position=projectionMatrix*viewMatrix*wp;
}`;

const WALKER_BODY_FRAG = /* glsl */ `
varying vec3 vWN;
varying vec3 vWP;
varying vec3 vLocal;
uniform float uFade,uGazeGlow;
uniform vec3 uLanternPos;
${TONE_MAP_CHUNK}
${EXPLORER_TOKENS_GLSL}
void main(){
  vec3 N=normalize(vWN);
  vec3 V=normalize(cameraPosition-vWP);
  vec3 L=normalize(-vWP);
  float coreLit=smoothstep(-.25,.85,dot(N,L));
  float fres=pow(1.-max(dot(N,V),.0),2.2);

  // Deep obsidian silhouette core + crisp luminous starlight/periwinkle rim (<= 0.42 linear)
  vec3 base=vec3(.008,.011,.024)*(.45+.55*coreLit);
  vec3 rim=min(mix(TOK_INK,TOK_NEBULA,.25)*fres*(.42+.48*coreLit)+TOK_AURORA*fres*uGazeGlow*.10,vec3(.42));
  // Warm --color-star (#ffd093) lantern fill onto cloak/helmet (<= 0.24 linear, below bloom threshold)
  vec3 toLamp=uLanternPos-vWP;
  float lampD2=dot(toLamp,toLamp);
  vec3 lampL=toLamp*inversesqrt(max(lampD2,1e-4));
  float fill=min(.18/(1.+lampD2*3.8),.24)*max(dot(N,lampL),.15);
  vec3 col=(base+rim)*mix(1.,1.18,uApplyToneMap)+min(TOK_STAR*fill,vec3(.24));
  gl_FragColor=vec4(applyLowTierOutput(col*uFade),1.);
}`;

const WALKER_FX_VERT = /* glsl */ `
attribute vec2 aUv;
attribute float aKind;
varying vec2 vUv;
varying float vKind;
void main(){
  vUv=aUv;
  vKind=aKind;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`;

const WALKER_FX_FRAG = /* glsl */ `
varying vec2 vUv;
varying float vKind;
uniform float uFade;
${TONE_MAP_CHUNK}
${EXPLORER_TOKENS_GLSL}
void main(){
  vec3 col;

  if(vKind<.5){
    // Flowing Little-Prince scarf: #f4f6fc -> #b0c0ff -> whisper #ffa6c0 tip (<= 0.24 linear)
    float across=exp(-vUv.y*vUv.y*2.8);
    float along=smoothstep(.0,.08,vUv.x)*(1.-smoothstep(.76,1.,vUv.x));
    vec3 c1=mix(TOK_INK,TOK_NEBULA,smoothstep(.0,.62,vUv.x));
    vec3 tint=mix(c1,TOK_ROSE,smoothstep(.65,.98,vUv.x)*.78);
    col=min(tint*across*along*.24,vec3(.24));
  }else if(vKind<1.5){
    // Pinpoint warm star-gold lantern core
    col=TOK_STAR*.78*mix(1.,1.20,uApplyToneMap);
  }else{
    // Soft radial lantern halo quad (<= 0.22 linear, 2-3px pinpoint glow without muddy bloom)
    float r2=dot(vUv,vUv);
    if(r2>1.)discard;
    float halo=exp(-r2*4.2)*(1.-r2);
    col=min(TOK_STAR*halo*.22,vec3(.22));
  }
  gl_FragColor=vec4(applyLowTierAdditive(col*uFade),1.);
}`;

/* ----------------------------------------------------- geometry builders */

interface TriBuilder {
  pos: number[];
  norm: number[];
  a1: number[];
  a2: number[];
}

function pushTri(
  b: TriBuilder,
  ax: number, ay: number, az: number,
  bx: number, by: number, bz: number,
  cx: number, cy: number, cz: number,
  v1: number, v2: number,
  nOverride?: [number, number, number],
) {
  let nx: number;
  let ny: number;
  let nz: number;
  if (nOverride) {
    [nx, ny, nz] = nOverride;
  } else {
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    nx = uy * vz - uz * vy;
    ny = uz * vx - ux * vz;
    nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;
  }
  b.pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
  b.norm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
  b.a1.push(v1, v1, v1);
  b.a2.push(v2, v2, v2);
}

/** Procedural Armillary Scout hull (~296 tris): lens saucer + 3 fins + 3 slits + 14°-tilted halo ring. */
function buildScoutHullGeometry(): THREE.BufferGeometry {
  const b: TriBuilder = { pos: [], norm: [], a1: [], a2: [] };

  // 1. Biconvex lens saucer lathe (12 radial x 6 rings = 144 tris)
  const radSeg = 12;
  const profile: [number, number, number, number][] = [
    // [r, y, nr, ny]
    [0.002, 0.25, 0.0, 1.0],
    [0.42, 0.18, 0.36, 0.93],
    [0.78, 0.08, 0.72, 0.69],
    [0.95, 0.0, 1.0, 0.0],
    [0.74, -0.09, 0.74, -0.67],
    [0.34, -0.16, 0.35, -0.94],
    [0.002, -0.19, 0.0, -1.0],
  ];
  for (let i = 0; i < profile.length - 1; i++) {
    const [r0, y0, nr0, ny0] = profile[i];
    const [r1, y1, nr1, ny1] = profile[i + 1];
    for (let j = 0; j < radSeg; j++) {
      const t0 = (j / radSeg) * TAU;
      const t1 = ((j + 1) / radSeg) * TAU;
      const c0 = Math.cos(t0), s0 = Math.sin(t0);
      const c1 = Math.cos(t1), s1 = Math.sin(t1);
      const p00: [number, number, number] = [c0 * r0, y0, s0 * r0];
      const p10: [number, number, number] = [c1 * r0, y0, s1 * r0];
      const p01: [number, number, number] = [c0 * r1, y1, s0 * r1];
      const p11: [number, number, number] = [c1 * r1, y1, s1 * r1];
      const n00: [number, number, number] = [c0 * nr0, ny0, s0 * nr0];
      const n10: [number, number, number] = [c1 * nr0, ny0, s1 * nr0];
      const n01: [number, number, number] = [c0 * nr1, ny1, s0 * nr1];
      const n11: [number, number, number] = [c1 * nr1, ny1, s1 * nr1];
      // Outward CCW winding
      b.pos.push(...p00, ...p10, ...p11, ...p00, ...p11, ...p01);
      b.norm.push(...n00, ...n10, ...n11, ...n00, ...n11, ...n01);
      b.a1.push(0, 0, 0, 0, 0, 0);
      b.a2.push(0, 0, 0, 0, 0, 0);
    }
  }

  // 2. Three cockpit/sensor window slits (aPart = 1, 6 tris, lifted slightly above upper dome)
  for (let k = 0; k < 3; k++) {
    const aMid = (k / 3) * TAU + 0.15;
    const da = 0.24;
    const rIn = 0.48, yIn = 0.185;
    const rOut = 0.64, yOut = 0.138;
    const c0 = Math.cos(aMid - da), s0 = Math.sin(aMid - da);
    const c1 = Math.cos(aMid + da), s1 = Math.sin(aMid + da);
    const nMid: [number, number, number] = [Math.cos(aMid) * 0.55, 0.835, Math.sin(aMid) * 0.55];
    pushTri(b, c0 * rIn, yIn, s0 * rIn, c1 * rIn, yIn, s1 * rIn, c1 * rOut, yOut, s1 * rOut, 1, aMid, nMid);
    pushTri(b, c0 * rIn, yIn, s0 * rIn, c1 * rOut, yOut, s1 * rOut, c0 * rOut, yOut, s0 * rOut, 1, aMid, nMid);
  }

  // 3. Three ventral micro-fins (aPart = 0, 12 tris)
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * TAU + Math.PI / 3;
    const ca = Math.cos(a), sa = Math.sin(a);
    const tx = -sa * 0.032, tz = ca * 0.032;
    const pTopA: [number, number, number] = [ca * 0.28 + tx, -0.14, sa * 0.28 + tz];
    const pTopB: [number, number, number] = [ca * 0.28 - tx, -0.14, sa * 0.28 - tz];
    const pOutA: [number, number, number] = [ca * 0.72 + tx * 0.6, -0.09, sa * 0.72 + tz * 0.6];
    const pOutB: [number, number, number] = [ca * 0.72 - tx * 0.6, -0.09, sa * 0.72 - tz * 0.6];
    const pTip: [number, number, number] = [ca * 0.56, -0.34, sa * 0.56];
    pushTri(b, ...pTopA, ...pOutA, ...pTip, 0, 0);
    pushTri(b, ...pOutB, ...pTopB, ...pTip, 0, 0);
    pushTri(b, ...pOutA, ...pOutB, ...pTip, 0, 0);
    pushTri(b, ...pTopB, ...pTopA, ...pTip, 0, 0);
  }

  // 4. 14°-tilted Armillary Halo Ring (16 seg x 4 faces = 128 tris, aPart = 2, aAngle = azimuth)
  const ringSeg = 16;
  const R = 1.38;
  const hw = 0.044;
  const ht = 0.024;
  const tilt = (14 * Math.PI) / 180;
  const ct = Math.cos(tilt), st = Math.sin(tilt);
  const xform = (x: number, y: number, z: number): [number, number, number] => [x, y * ct - z * st, y * st + z * ct];
  const prof: [number, number][] = [[R - hw, ht], [R + hw, ht], [R + hw, -ht], [R - hw, -ht]];
  for (let i = 0; i < ringSeg; i++) {
    const a0 = (i / ringSeg) * TAU;
    const a1 = ((i + 1) / ringSeg) * TAU;
    const c0 = Math.cos(a0), s0 = Math.sin(a0);
    const c1 = Math.cos(a1), s1 = Math.sin(a1);
    const aMid = (a0 + a1) * 0.5;
    for (let f = 0; f < 4; f++) {
      const [ra, ya] = prof[f];
      const [rb, yb] = prof[(f + 1) % 4];
      const v00 = xform(c0 * ra, ya, s0 * ra);
      const v01 = xform(c0 * rb, yb, s0 * rb);
      const v10 = xform(c1 * ra, ya, s1 * ra);
      const v11 = xform(c1 * rb, yb, s1 * rb);
      pushTri(b, ...v00, ...v10, ...v11, 2, aMid);
      pushTri(b, ...v00, ...v11, ...v01, 2, aMid);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(b.norm, 3));
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(b.a1, 1));
  g.setAttribute('aAngle', new THREE.Float32BufferAttribute(b.a2, 1));
  return g;
}

/** Procedural Glowing Minimalist Silhouette Walker (~144 tris opaque body, feet at y=0, H=1.08). */
function buildWalkerBodyGeometry(): THREE.BufferGeometry {
  const b: TriBuilder = { pos: [], norm: [], a1: [], a2: [] };
  const addFrustum = (
    cx: number, cz: number, y0: number, y1: number, r0: number, r1: number, segs: number, limb: number,
  ) => {
    for (let i = 0; i < segs; i++) {
      const t0 = (i / segs) * TAU;
      const t1 = ((i + 1) / segs) * TAU;
      const c0 = Math.cos(t0), s0 = Math.sin(t0);
      const c1 = Math.cos(t1), s1 = Math.sin(t1);
      const p00: [number, number, number] = [cx + c0 * r0, y0, cz + s0 * r0];
      const p10: [number, number, number] = [cx + c1 * r0, y0, cz + s1 * r0];
      const p01: [number, number, number] = [cx + c0 * r1, y1, cz + s0 * r1];
      const p11: [number, number, number] = [cx + c1 * r1, y1, cz + s1 * r1];
      pushTri(b, ...p00, ...p11, ...p10, limb, 0);
      pushTri(b, ...p00, ...p01, ...p11, limb, 0);
    }
  };

  // 1. Helmeted head sphere (8 x 6 = 80 tris, centered y = 0.90, r = 0.185)
  const hSeg = 8, vSeg = 6, hy = 0.90, hr = 0.185;
  for (let iy = 0; iy < vSeg; iy++) {
    const phi0 = (iy / vSeg) * Math.PI;
    const phi1 = ((iy + 1) / vSeg) * Math.PI;
    const sy0 = Math.sin(phi0), cy0 = Math.cos(phi0);
    const sy1 = Math.sin(phi1), cy1 = Math.cos(phi1);
    for (let ix = 0; ix < hSeg; ix++) {
      const th0 = (ix / hSeg) * TAU;
      const th1 = ((ix + 1) / hSeg) * TAU;
      const c0 = Math.cos(th0), s0 = Math.sin(th0);
      const c1 = Math.cos(th1), s1 = Math.sin(th1);
      const n00: [number, number, number] = [c0 * sy0, cy0, s0 * sy0];
      const n10: [number, number, number] = [c1 * sy0, cy0, s1 * sy0];
      const n01: [number, number, number] = [c0 * sy1, cy1, s0 * sy1];
      const n11: [number, number, number] = [c1 * sy1, cy1, s1 * sy1];
      const p00: [number, number, number] = [n00[0] * hr, hy + n00[1] * hr, n00[2] * hr];
      const p10: [number, number, number] = [n10[0] * hr, hy + n10[1] * hr, n10[2] * hr];
      const p01: [number, number, number] = [n01[0] * hr, hy + n01[1] * hr, n01[2] * hr];
      const p11: [number, number, number] = [n11[0] * hr, hy + n11[1] * hr, n11[2] * hr];
      if (iy > 0) {
        b.pos.push(...p00, ...p10, ...p11);
        b.norm.push(...n00, ...n10, ...n11);
        b.a1.push(0, 0, 0); b.a2.push(0, 0, 0);
      }
      if (iy < vSeg - 1) {
        b.pos.push(...p00, ...p11, ...p01);
        b.norm.push(...n00, ...n11, ...n01);
        b.a1.push(0, 0, 0); b.a2.push(0, 0, 0);
      }
    }
  }

  // 2. Flowing Little-Prince cloak/coat (8-sided truncated cone, 16 tris)
  addFrustum(0, 0, 0.30, 0.74, 0.22, 0.125, 8, 0);

  // 3. Legs + tiny boots (3-sided prisms, aLimb = +1 left / -1 right, 24 tris)
  addFrustum(0.085, 0.0, 0.0, 0.34, 0.056, 0.062, 3, 1);
  addFrustum(-0.085, 0.0, 0.0, 0.34, 0.056, 0.062, 3, -1);
  // Subtle forward boot toe wedges
  addFrustum(0.085, 0.04, 0.0, 0.075, 0.058, 0.045, 3, 1);
  addFrustum(-0.085, 0.04, 0.0, 0.075, 0.058, 0.045, 3, -1);

  // 4. Arms (3-sided prisms, aLimb = +2 lantern arm / -2 back arm, 12 tris)
  addFrustum(0.165, 0.06, 0.43, 0.69, 0.044, 0.050, 3, 2);
  addFrustum(-0.165, -0.02, 0.44, 0.69, 0.042, 0.048, 3, -2);

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(b.norm, 3));
  g.setAttribute('aLimb', new THREE.Float32BufferAttribute(b.a1, 1));
  return g;
}

/* ----------------------------------------------------- patrol kinematics */

const LEG_DURATION = 52;
const TARGET_ORDER: readonly PlanetAnchorId[] = ['aurelia', 'vesper', 'cinder'];

// Three outer-arm waypoints (index 0 = curated Hero poster anchor A, clearly outside Aurelia's ring)
const CRUISE_ANCHORS = [
  new THREE.Vector3(28.2, 34.0, 33.2), // A — Hero lower-right clear of Aurelia's outer ring
  new THREE.Vector3(17.5, 44.0, 22.0), // B — Mid-bridge between Aurelia and Vesper
  new THREE.Vector3(22.0, 22.0, 14.0), // C — Outer descent toward Cinder
];

// Shared C1-continuous Catmull-Rom tangents at each cruise anchor (eliminates seams at u = 0 / 52 s)
const CRUISE_TANGENTS = CRUISE_ANCHORS.map((_, i) =>
  new THREE.Vector3()
    .subVectors(CRUISE_ANCHORS[(i + 1) % 3], CRUISE_ANCHORS[(i + 2) % 3])
    .multiplyScalar(0.55),
);

const OCT_FACES: readonly [number, number, number, number, number, number, number, number, number][] = [
  [0, 1, 0, 1, 0, 0, 0, 0, 1], [0, 1, 0, 0, 0, 1, -1, 0, 0],
  [0, 1, 0, -1, 0, 0, 0, 0, -1], [0, 1, 0, 0, 0, -1, 1, 0, 0],
  [0, -1, 0, 0, 0, 1, 1, 0, 0], [0, -1, 0, -1, 0, 0, 0, 0, 1],
  [0, -1, 0, 0, 0, -1, -1, 0, 0], [0, -1, 0, 1, 0, 0, 0, 0, -1],
];

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
const smoothRange = (e0: number, e1: number, x: number) => smooth((x - e0) / (e1 - e0));

function hermite(
  out: THREE.Vector3,
  p0: THREE.Vector3, m0: THREE.Vector3,
  p1: THREE.Vector3, m1: THREE.Vector3,
  t: number,
) {
  const t2 = t * t;
  const t3 = t2 * t;
  const h00 = 2 * t3 - 3 * t2 + 1;
  const h10 = t3 - 2 * t2 + t;
  const h01 = -2 * t3 + 3 * t2;
  const h11 = t3 - t2;
  out.set(
    h00 * p0.x + h10 * m0.x + h01 * p1.x + h11 * m1.x,
    h00 * p0.y + h10 * m0.y + h01 * p1.y + h11 * m1.y,
    h00 * p0.z + h10 * m0.z + h01 * p1.z + h11 * m1.z,
  );
}

/** Smooth analytic integral of orbital speed (0.52 rad/s, slowing to 0.35x during scan 25..29.5s). */
function orbitAngleAt(u: number): number {
  const s = Math.max(0, u - 19.0);
  // Smooth dip centered at u = 27.25s (s = 8.25), half-width ~2.5s
  const base = 0.52 * s;
  const dip = 0.34 * 2.5 * (Math.tanh((s - 8.25) / 2.2) - Math.tanh(-8.25 / 2.2));
  return base - dip;
}

/* ---------------------------------------------------------- main factory */

export function createExplorerSystem(
  preset: ExplorerPreset,
  quality: Quality,
  getBodyState: BodyStateGetter,
): ExplorerSystem {
  const group = new THREE.Group();
  if (preset === 'none') {
    return { group, getBodyState: () => null, update() {}, dispose() {} };
  }

  const isLow = quality === 'low';
  const disposables: { dispose(): void }[] = [];
  const mats: THREE.ShaderMaterial[] = [];

  /* -------------------------------------------- 1. Armillary Scout mesh */

  const scoutHullGeo = buildScoutHullGeometry();
  disposables.push(scoutHullGeo);
  const scoutHullMat = new THREE.ShaderMaterial({
    vertexShader: SCOUT_HULL_VERT,
    fragmentShader: SCOUT_HULL_FRAG,
    transparent: false,
    depthTest: true,
    depthWrite: true,
    side: THREE.FrontSide,
    uniforms: {
      uTime: { value: 0 },
      uFade: { value: 0 },
      uScan: { value: 0 },
      uSlingshot: { value: 0 },
      uVisibility: { value: 1 },
      uApplyToneMap: { value: 0 },
      uExposure: { value: 0.95 },
    },
  });
  disposables.push(scoutHullMat);
  mats.push(scoutHullMat);

  const scoutMesh = new THREE.Mesh(scoutHullGeo, scoutHullMat);
  scoutMesh.scale.setScalar(0.86);
  scoutMesh.renderOrder = 0.52;
  scoutMesh.frustumCulled = false;
  group.add(scoutMesh);

  // Merged dynamic Additive FX mesh (ion trail + scan cone + surface sweep = 1 draw call)
  const trailQuads = isLow ? 16 : 48;
  const coneSegs = isLow ? 8 : 16;
  const sweepSegs = isLow ? 12 : 20;
  const totalFxQuads = trailQuads + coneSegs + sweepSegs;
  const totalFxVerts = totalFxQuads * 6;

  const fxPos = new Float32Array(totalFxVerts * 3);
  const fxNorm = new Float32Array(totalFxVerts * 3);
  const fxUv = new Float32Array(totalFxVerts * 2);
  const fxKind = new Float32Array(totalFxVerts);

  // Pre-fill constant aKind labels once
  for (let i = 0; i < totalFxQuads; i++) {
    const kind = i < trailQuads ? 0 : i < trailQuads + coneSegs ? 1 : 2;
    const base = i * 6;
    for (let k = 0; k < 6; k++) fxKind[base + k] = kind;
  }

  const scoutFxGeo = new THREE.BufferGeometry();
  const fxPosAttr = new THREE.BufferAttribute(fxPos, 3);
  const fxNormAttr = new THREE.BufferAttribute(fxNorm, 3);
  const fxUvAttr = new THREE.BufferAttribute(fxUv, 2);
  fxPosAttr.setUsage(THREE.DynamicDrawUsage);
  fxNormAttr.setUsage(THREE.DynamicDrawUsage);
  fxUvAttr.setUsage(THREE.DynamicDrawUsage);
  scoutFxGeo.setAttribute('position', fxPosAttr);
  scoutFxGeo.setAttribute('normal', fxNormAttr);
  scoutFxGeo.setAttribute('aUv', fxUvAttr);
  scoutFxGeo.setAttribute('aKind', new THREE.BufferAttribute(fxKind, 1));
  disposables.push(scoutFxGeo);

  const scoutFxMat = new THREE.ShaderMaterial({
    vertexShader: SCOUT_FX_VERT,
    fragmentShader: SCOUT_FX_FRAG,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uFade: { value: 0 },
      uScan: { value: 0 },
      uSlingshot: { value: 0 },
      uVisibility: { value: 1 },
      uApplyToneMap: { value: 0 },
      uExposure: { value: 0.95 },
    },
  });
  disposables.push(scoutFxMat);
  mats.push(scoutFxMat);

  const scoutFxMesh = new THREE.Mesh(scoutFxGeo, scoutFxMat);
  scoutFxMesh.renderOrder = 5.35;
  scoutFxMesh.frustumCulled = false;
  group.add(scoutFxMesh);

  /* ------------------------------------ 2. B-612 Moonlet + Walker (home) */

  const B612_BASE: readonly [number, number, number] = [15.0, 36.0, 1.0];
  const B612_AMP: readonly [number, number, number] = [0.25, 0.22, 0.20];
  const B612_OMEGA = 0.14;
  const B612_R = 1.50;
  const WALKER_H = 1.08;

  let b612Mesh: THREE.Mesh | null = null;
  let b612Mat: THREE.ShaderMaterial | null = null;
  let walkerGroup: THREE.Group | null = null;
  let walkerBodyMat: THREE.ShaderMaterial | null = null;
  let walkerFxPosAttr: THREE.BufferAttribute | null = null;
  let walkerFxPos: Float32Array | null = null;
  let scarfSegs = 0;

  if (preset === 'home') {
    const b612Geo = new THREE.SphereGeometry(B612_R, isLow ? 16 : 24, isLow ? 12 : 16);
    disposables.push(b612Geo);
    b612Mat = new THREE.ShaderMaterial({
      vertexShader: B612_VERT,
      fragmentShader: B612_FRAG,
      transparent: false,
      depthTest: true,
      depthWrite: true,
      side: THREE.FrontSide,
      uniforms: {
        uFade: { value: 0 },
        uLanternPos: { value: new THREE.Vector3() },
        uApplyToneMap: { value: 0 },
        uExposure: { value: 0.95 },
      },
    });
    disposables.push(b612Mat);
    mats.push(b612Mat);
    b612Mesh = new THREE.Mesh(b612Geo, b612Mat);
    b612Mesh.position.set(B612_BASE[0], B612_BASE[1], B612_BASE[2]);
    b612Mesh.renderOrder = 0.52;
    group.add(b612Mesh);

    walkerGroup = new THREE.Group();
    group.add(walkerGroup);

    const walkerBodyGeo = buildWalkerBodyGeometry();
    disposables.push(walkerBodyGeo);
    walkerBodyMat = new THREE.ShaderMaterial({
      vertexShader: WALKER_BODY_VERT,
      fragmentShader: WALKER_BODY_FRAG,
      transparent: false,
      depthTest: true,
      depthWrite: true,
      side: THREE.FrontSide,
      uniforms: {
        uFade: { value: 0 },
        uWalkPhase: { value: 0.45 },
        uSquash: { value: 0 },
        uLanternRaise: { value: 0.35 },
        uGazeYaw: { value: 0 },
        uGazeGlow: { value: 0 },
        uLanternPos: { value: new THREE.Vector3() },
        uApplyToneMap: { value: 0 },
        uExposure: { value: 0.95 },
      },
    });
    disposables.push(walkerBodyMat);
    mats.push(walkerBodyMat);

    const walkerBodyMesh = new THREE.Mesh(walkerBodyGeo, walkerBodyMat);
    walkerBodyMesh.renderOrder = 0.52;
    walkerGroup.add(walkerBodyMesh);

    // Merged Walker Additive FX: scarf ribbon (8 segs / 4 low) + octahedral lantern (8 tris) + halo quad (2 tris)
    scarfSegs = isLow ? 4 : 8;
    const totalWTris = scarfSegs * 2 + 8 + 2;
    walkerFxPos = new Float32Array(totalWTris * 9);
    const wUv = new Float32Array(totalWTris * 6);
    const wKind = new Float32Array(totalWTris * 3);

    // Pre-fill static UVs and kinds for scarf, lantern, and halo
    let vi = 0;
    for (let i = 0; i < scarfSegs; i++) {
      const s0 = i / scarfSegs;
      const s1 = (i + 1) / scarfSegs;
      const uvs = [s0, -1, s1, -1, s1, 1, s0, -1, s1, 1, s0, 1];
      for (let k = 0; k < 6; k++) {
        wUv[(vi + k) * 2] = uvs[k * 2];
        wUv[(vi + k) * 2 + 1] = uvs[k * 2 + 1];
        wKind[vi + k] = 0;
      }
      vi += 6;
    }
    for (let k = 0; k < 24; k++) {
      wKind[vi + k] = 1;
    }
    vi += 24;
    const hUvs = [-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1];
    for (let k = 0; k < 6; k++) {
      wUv[(vi + k) * 2] = hUvs[k * 2];
      wUv[(vi + k) * 2 + 1] = hUvs[k * 2 + 1];
      wKind[vi + k] = 2;
    }

    const walkerFxGeo = new THREE.BufferGeometry();
    walkerFxPosAttr = new THREE.BufferAttribute(walkerFxPos, 3);
    walkerFxPosAttr.setUsage(THREE.DynamicDrawUsage);
    walkerFxGeo.setAttribute('position', walkerFxPosAttr);
    walkerFxGeo.setAttribute('aUv', new THREE.BufferAttribute(wUv, 2));
    walkerFxGeo.setAttribute('aKind', new THREE.BufferAttribute(wKind, 1));
    disposables.push(walkerFxGeo);

    const walkerFxMat = new THREE.ShaderMaterial({
      vertexShader: WALKER_FX_VERT,
      fragmentShader: WALKER_FX_FRAG,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uFade: { value: 0 },
        uApplyToneMap: { value: 0 },
        uExposure: { value: 0.95 },
      },
    });
    disposables.push(walkerFxMat);
    mats.push(walkerFxMat);

    const walkerFxMesh = new THREE.Mesh(walkerFxGeo, walkerFxMat);
    walkerFxMesh.renderOrder = 5.35;
    walkerFxMesh.frustumCulled = false;
    walkerGroup.add(walkerFxMesh);
  }

  /* ------------------------------------ pre-allocated scratch variables */

  const craftPos = new THREE.Vector3();
  const craftPrev = new THREE.Vector3();
  const craftNext = new THREE.Vector3();
  const craftFwd = new THREE.Vector3(0, 0, 1);
  const craftUp = new THREE.Vector3(0, 1, 0);
  const craftRight = new THREE.Vector3(1, 0, 0);
  const craftMat4 = new THREE.Matrix4();
  const hostPos = new THREE.Vector3();
  const orbitP0 = new THREE.Vector3();
  const orbitT0 = new THREE.Vector3();
  const orbitP1 = new THREE.Vector3();
  const orbitT1 = new THREE.Vector3();
  const entryTan = new THREE.Vector3();
  const exitTan = new THREE.Vector3();
  const tmpA = new THREE.Vector3();
  const tmpB = new THREE.Vector3();
  const tmpC = new THREE.Vector3();
  const tmpD = new THREE.Vector3();
  const sideTmp = new THREE.Vector3();
  const quadCorner = new THREE.Vector3();
  const coneN0 = new THREE.Vector3();
  const coneN1 = new THREE.Vector3();
  const quadP00 = new THREE.Vector3();
  const quadP01 = new THREE.Vector3();
  const quadP10 = new THREE.Vector3();
  const quadP11 = new THREE.Vector3();
  const trailPts = Array.from({ length: trailQuads + 1 }, () => new THREE.Vector3());

  // Walker smoothed horizon frame & integrated locomotion state (zero phase-thrash during pauses)
  const b612Pos = new THREE.Vector3(B612_BASE[0], B612_BASE[1], B612_BASE[2]);
  const walkU0 = new THREE.Vector3(0, 1, 0);
  const walkV = new THREE.Vector3(0, 0, 1);
  const walkS = new THREE.Vector3(1, 0, 0);
  const walkCap = new THREE.Vector3();
  const walkB2 = new THREE.Vector3();
  const walkN = new THREE.Vector3();
  const walkT = new THREE.Vector3();
  const walkR = new THREE.Vector3();
  const walkMat4 = new THREE.Matrix4();
  const walkInvMat4 = new THREE.Matrix4();
  const localCamRight = new THREE.Vector3();
  const localCamUp = new THREE.Vector3();
  const lampWorld = new THREE.Vector3();
  let walkerBasisInit = false;
  let walkerPhi = 1.05;
  let walkerWalkPhase = 0.48;
  let bankSmoothed = 0;
  let pitchSmoothed = 0;
  let gazeSmoothed = 0;
  let gazeYawSmoothed = 0;

  // Helpers to evaluate tilted equatorial parking orbit around a host planet
  const ORBIT_TILT = (22 * Math.PI) / 180;
  const CT_ORB = Math.cos(ORBIT_TILT);
  const ST_ORB = Math.sin(ORBIT_TILT);

  function orbitPoint(center: THREE.Vector3, radius: number, yOff: number, ang: number, outPos: THREE.Vector3, outTan?: THREE.Vector3) {
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const lx = radius * ca;
    const ly = yOff;
    const lz = radius * sa;
    outPos.set(
      center.x + lx,
      center.y + ly * CT_ORB - lz * ST_ORB,
      center.z + ly * ST_ORB + lz * CT_ORB,
    );
    if (outTan) {
      const tx = -radius * sa;
      const tz = radius * ca;
      outTan.set(tx, -tz * ST_ORB, tz * CT_ORB).normalize();
    }
  }

  /** Pure C1-continuous analytic patrol evaluator for home preset (wraps every 156 s). */
  function evalHomeScout(
    tRaw: number,
    outPos: THREE.Vector3,
    meta?: { targetId: PlanetAnchorId; scanAmt: number; scanPhase: number; slingshotAmt: number; orbitAmt: number },
  ) {
    const cycle = LEG_DURATION * 3;
    const tWrap = ((tRaw % cycle) + cycle) % cycle;
    const leg = Math.min(2, Math.floor(tWrap / LEG_DURATION));
    const u = tWrap - leg * LEG_DURATION;
    const targetId = TARGET_ORDER[leg];
    const startA = CRUISE_ANCHORS[leg];
    const nextA = CRUISE_ANCHORS[(leg + 1) % 3];

    const body = getBodyState(targetId, hostPos);
    const hostR = body ? body.radius : 2.2;
    const orbR = targetId === 'aurelia' ? hostR * 2.68 : hostR * 2.75;
    const orbY = targetId === 'aurelia' ? hostR * 0.28 : 0;

    // Entry point on orbit (u = 19s) & exit point on orbit (u = 32.5s)
    const angStart = leg * 1.4 - 0.65;
    const angEnd = angStart + orbitAngleAt(32.5);
    orbitPoint(hostPos, orbR, orbY, angStart, orbitP0, orbitT0);
    orbitPoint(hostPos, orbR, orbY, angEnd, orbitP1, orbitT1);

    // Shared C1 Catmull-Rom tangents at leg start & next anchor
    entryTan.copy(CRUISE_TANGENTS[leg]);
    exitTan.copy(CRUISE_TANGENTS[(leg + 1) % 3]);

    let scanAmt = 0;
    let scanPhase = 0;
    let slingshotAmt = 0;
    let orbitAmt = 0;

    if (u < 19.0) {
      // CRUISE (0..16s) + APPROACH (16..19s): single C1 Hermite arc from startA -> orbitP0 matching orbital entry tangent
      const f = u / 19.0;
      const orbitSpeedTan = tmpA.copy(orbitT0).multiplyScalar(orbR * 0.52 * 19.0 * 0.55);
      hermite(outPos, startA, entryTan, orbitP0, orbitSpeedTan, f);
      orbitAmt = smoothRange(16.0, 19.0, u);
    } else if (u < 32.5) {
      // ORBIT (19..25s) -> SCAN (25..29.5s) -> ORBIT EXIT (29.5..32.5s)
      const ang = angStart + orbitAngleAt(u);
      orbitPoint(hostPos, orbR, orbY, ang, outPos);
      orbitAmt = 1;
      if (u >= 25.0 && u <= 29.5) {
        scanAmt = smoothRange(25.0, 25.6, u) * (1 - smoothRange(28.9, 29.5, u));
        scanPhase = (u - 25.0) / 4.5;
      }
    } else {
      // SLINGSHOT (32.5..35.5s) + CRUISE OUT (35.5..52s): energetic Hermite departure -> nextA
      const f = (u - 32.5) / (LEG_DURATION - 32.5);
      const fWarp = clamp01(f + 0.14 * Math.sin(f * Math.PI) * (1 - f));
      const slingTan = tmpA.copy(orbitT1).multiplyScalar(orbR * 0.52 * 19.5 * 1.45);
      hermite(outPos, orbitP1, slingTan, nextA, exitTan, fWarp);
      orbitAmt = 1 - smoothRange(32.5, 34.0, u);
      if (u < 35.8) {
        slingshotAmt = smoothRange(32.5, 33.1, u) * (1 - smoothRange(34.6, 35.8, u));
      }
    }

    if (meta) {
      meta.targetId = targetId;
      meta.scanAmt = scanAmt;
      meta.scanPhase = scanPhase;
      meta.slingshotAmt = slingshotAmt;
      meta.orbitAmt = orbitAmt;
    }
  }

  /** Silent circular orbit around Halo_Uni for /universe.html preset. */
  function evalUniverseScout(tRaw: number, outPos: THREE.Vector3): number {
    const body = getBodyState('halo_uni', hostPos);
    if (!body) return 0;
    const ang = 0.55 + tRaw * 0.28;
    orbitPoint(hostPos, body.radius * 2.65, body.radius * 0.30, ang, outPos);
    return body.visibility;
  }

  function writeQuad(
    quadIndex: number,
    p00: THREE.Vector3, p10: THREE.Vector3, p11: THREE.Vector3, p01: THREE.Vector3,
    n00: THREE.Vector3, n10: THREE.Vector3, n11: THREE.Vector3, n01: THREE.Vector3,
    u0: number, u1: number, v0: number, v1: number,
  ) {
    const oP = quadIndex * 18;
    const oU = quadIndex * 12;
    // tri 1: p00, p10, p11
    fxPos[oP] = p00.x; fxPos[oP + 1] = p00.y; fxPos[oP + 2] = p00.z;
    fxPos[oP + 3] = p10.x; fxPos[oP + 4] = p10.y; fxPos[oP + 5] = p10.z;
    fxPos[oP + 6] = p11.x; fxPos[oP + 7] = p11.y; fxPos[oP + 8] = p11.z;
    // tri 2: p00, p11, p01
    fxPos[oP + 9] = p00.x; fxPos[oP + 10] = p00.y; fxPos[oP + 11] = p00.z;
    fxPos[oP + 12] = p11.x; fxPos[oP + 13] = p11.y; fxPos[oP + 14] = p11.z;
    fxPos[oP + 15] = p01.x; fxPos[oP + 16] = p01.y; fxPos[oP + 17] = p01.z;

    fxNorm[oP] = n00.x; fxNorm[oP + 1] = n00.y; fxNorm[oP + 2] = n00.z;
    fxNorm[oP + 3] = n10.x; fxNorm[oP + 4] = n10.y; fxNorm[oP + 5] = n10.z;
    fxNorm[oP + 6] = n11.x; fxNorm[oP + 7] = n11.y; fxNorm[oP + 8] = n11.z;
    fxNorm[oP + 9] = n00.x; fxNorm[oP + 10] = n00.y; fxNorm[oP + 11] = n00.z;
    fxNorm[oP + 12] = n11.x; fxNorm[oP + 13] = n11.y; fxNorm[oP + 14] = n11.z;
    fxNorm[oP + 15] = n01.x; fxNorm[oP + 16] = n01.y; fxNorm[oP + 17] = n01.z;

    fxUv[oU] = u0; fxUv[oU + 1] = v0;
    fxUv[oU + 2] = u1; fxUv[oU + 3] = v0;
    fxUv[oU + 4] = u1; fxUv[oU + 5] = v1;
    fxUv[oU + 6] = u0; fxUv[oU + 7] = v0;
    fxUv[oU + 8] = u1; fxUv[oU + 9] = v1;
    fxUv[oU + 10] = u0; fxUv[oU + 11] = v1;
  }

  function collapseQuad(quadIndex: number) {
    const oP = quadIndex * 18;
    for (let k = 0; k < 18; k++) fxPos[oP + k] = 0;
  }

  const scoutMeta = { targetId: 'aurelia' as PlanetAnchorId, scanAmt: 0, scanPhase: 0, slingshotAmt: 0, orbitAmt: 0 };
  const dummyN = new THREE.Vector3(0, 1, 0);

  return {
    group,
    getBodyState(id, outPos) {
      if (id !== 'b612' || !b612Mesh) return null;
      outPos.copy(b612Mesh.position);
      return { radius: B612_R, visibility: 1 };
    },
    update(ctx) {
      const t = ctx.reducedMotion ? 0 : ctx.time;
      const dt = Math.max(0.0001, ctx.dt);

      /* ------------------------------ 1. Update Armillary Scout & FX */

      let hullVis = 1;
      let fxVis = 1;
      if (preset === 'universe') {
        const haloVis = evalUniverseScout(t, craftPos);
        evalUniverseScout(t - 0.08, craftPrev);
        evalUniverseScout(t + 0.08, craftNext);
        scoutMeta.scanAmt = 0;
        scoutMeta.scanPhase = 0;
        scoutMeta.slingshotAmt = 0;
        scoutMeta.orbitAmt = 1;
        // Smooth focus fade for additive FX; gate opaque hull cleanly off whenever Halo_Uni stops depth-writing (< 0.98)
        fxVis = 1 - 0.85 * smooth(clamp01(ctx.focusAmt));
        hullVis = haloVis < 0.98 ? 0 : fxVis;
      } else {
        evalHomeScout(t, craftPos, scoutMeta);
        evalHomeScout(t - 0.08, craftPrev);
        evalHomeScout(t + 0.08, craftNext);
      }

      scoutMesh.visible = hullVis > 0.01;
      scoutFxMesh.visible = fxVis > 0.01;

      if (scoutMesh.visible || scoutFxMesh.visible) {
        craftFwd.subVectors(craftNext, craftPrev);
        if (craftFwd.lengthSq() < 1e-8) craftFwd.set(0, 0, 1);
        else craftFwd.normalize();

        // Gimbal-free horizon-stabilized up-vector orthonormalization + refresh-rate-independent analytic banking
        craftUp.y += 0.22;
        const dotUp = craftUp.dot(craftFwd);
        craftUp.addScaledVector(craftFwd, -dotUp);
        if (craftUp.lengthSq() < 1e-6) craftUp.set(0, 1, 0).addScaledVector(craftFwd, -craftFwd.y);
        craftUp.normalize();
        craftRight.crossVectors(craftUp, craftFwd).normalize();
        craftUp.crossVectors(craftFwd, craftRight).normalize();

        // Analytic turn rate from 2nd finite difference (independent of refresh rate & safe at t = 0 reducedMotion)
        const v1 = tmpA.subVectors(craftNext, craftPos);
        const v0 = tmpB.subVectors(craftPos, craftPrev);
        const spd = Math.max(0.05, (v1.length() + v0.length()) * 0.5 / 0.08);
        const accelLat = craftRight.dot(v1.sub(v0)) / (0.08 * 0.08);
        const turnRate = accelLat / spd;
        const orbitInwardBank = scoutMeta.orbitAmt * 0.20;
        const targetBank = ctx.reducedMotion
          ? 0
          : Math.max(-0.58, Math.min(0.58, turnRate * 0.55)) + orbitInwardBank;
        const smoothK = ctx.reducedMotion ? 1 : 1 - Math.exp(-dt * 5.0);
        bankSmoothed += (targetBank - bankSmoothed) * smoothK;
        const targetPitch = scoutMeta.scanAmt * 0.24;
        pitchSmoothed += (targetPitch - pitchSmoothed) * smoothK;

        // Apply subtle inward pitch during scan + banking roll around forward axis
        const cp = Math.cos(pitchSmoothed), sp = Math.sin(pitchSmoothed);
        const cb = Math.cos(bankSmoothed), sb = Math.sin(bankSmoothed);
        tmpA.copy(craftFwd).multiplyScalar(cp).addScaledVector(craftUp, -sp).normalize(); // pitched fwd
        tmpB.copy(craftUp).multiplyScalar(cp).addScaledVector(craftFwd, sp).normalize();  // pitched up
        tmpC.copy(craftRight).multiplyScalar(cb).addScaledVector(tmpB, sb).normalize();    // banked right
        tmpD.crossVectors(tmpA, tmpC).normalize();                                         // banked up
        craftMat4.makeBasis(tmpC, tmpD, tmpA);
        scoutMesh.position.copy(craftPos);
        scoutMesh.quaternion.setFromRotationMatrix(craftMat4);

        // Analytic ion trail (48 quads desktop / 16 low)
        const trailSpan = preset === 'universe' ? 2.8 : (2.6 + scoutMeta.slingshotAmt * 2.4);
        const stepT = trailSpan / trailQuads;
        for (let i = 0; i <= trailQuads; i++) {
          const ti = t - i * stepT;
          if (preset === 'universe') evalUniverseScout(ti, trailPts[i]);
          else evalHomeScout(ti, trailPts[i]);
        }
        for (let i = 0; i < trailQuads; i++) {
          const s0 = i / trailQuads;
          const s1 = (i + 1) / trailQuads;
          const p0 = trailPts[i];
          const p1 = trailPts[i + 1];
          tmpA.subVectors(p0, p1);
          if (tmpA.lengthSq() < 1e-8) {
            collapseQuad(i);
            continue;
          }
          quadCorner.subVectors(ctx.cameraPosition, p0);
          sideTmp.crossVectors(tmpA, quadCorner);
          if (sideTmp.lengthSq() < 1e-8) sideTmp.set(0, 1, 0);
          else sideTmp.normalize();
          const wBase = 0.11 + 0.055 * scoutMeta.slingshotAmt;
          const w0 = wBase * Math.pow(1 - s0, 1.1);
          const w1 = wBase * Math.pow(1 - s1, 1.1);
          quadP00.copy(p0).addScaledVector(sideTmp, -w0);
          quadP10.copy(p1).addScaledVector(sideTmp, -w1);
          quadP11.copy(p1).addScaledVector(sideTmp, w1);
          quadP01.copy(p0).addScaledVector(sideTmp, w0);
          writeQuad(i, quadP00, quadP10, quadP11, quadP01, dummyN, dummyN, dummyN, dummyN, s0, s1, -1, 1);
        }

        // Translucent aurora scan cone & curved surface sweep (home preset only, active during SCAN)
        const scanActive = preset === 'home' && scoutMeta.scanAmt > 0.002;
        if (scanActive) {
          const body = getBodyState(scoutMeta.targetId, hostPos);
          const hostR = body ? body.radius : 2.2;
          tmpA.subVectors(hostPos, craftPos);
          const distCenter = tmpA.length() || 1;
          tmpA.divideScalar(distCenter);
          const beamLen = Math.max(0.5, distCenter - hostR * 0.96);
          tmpB.set(0, 1, 0);
          if (Math.abs(tmpA.dot(tmpB)) > 0.92) tmpB.set(1, 0, 0);
          const coneU = tmpC.crossVectors(tmpB, tmpA).normalize();
          const coneV = tmpD.crossVectors(tmpA, coneU).normalize();
          const rStart = 0.10;
          const rEnd = Math.min(hostR * 0.72, beamLen * 0.34);

          for (let i = 0; i < coneSegs; i++) {
            const a0 = (i / coneSegs) * TAU;
            const a1 = ((i + 1) / coneSegs) * TAU;
            const c0 = Math.cos(a0), s0 = Math.sin(a0);
            const c1 = Math.cos(a1), s1 = Math.sin(a1);
            // Outward radial normals matched accurately per azimuth edge: p00/p10 -> coneN0, p01/p11 -> coneN1
            coneN0.set(
              coneU.x * c0 + coneV.x * s0,
              coneU.y * c0 + coneV.y * s0,
              coneU.z * c0 + coneV.z * s0,
            );
            coneN1.set(
              coneU.x * c1 + coneV.x * s1,
              coneU.y * c1 + coneV.y * s1,
              coneU.z * c1 + coneV.z * s1,
            );
            quadP00.copy(craftPos).addScaledVector(tmpA, 0.22).addScaledVector(coneN0, rStart);
            quadP01.copy(craftPos).addScaledVector(tmpA, 0.22).addScaledVector(coneN1, rStart);
            quadP10.copy(craftPos).addScaledVector(tmpA, beamLen).addScaledVector(coneN0, rEnd);
            quadP11.copy(craftPos).addScaledVector(tmpA, beamLen).addScaledVector(coneN1, rEnd);
            writeQuad(trailQuads + i, quadP00, quadP10, quadP11, quadP01, coneN0, coneN0, coneN1, coneN1, 0, 1, 0, 1);
          }

          // Curved surface sweep ribbon hugging planet crust (craft-facing cap, radius sweeps 0.18 -> 0.76 rad)
          const sweepAng = 0.18 + scoutMeta.scanPhase * 0.58;
          const halfBand = 0.055;
          const surfR = hostR + 0.05;
          const caA = Math.cos(sweepAng - halfBand), saA = Math.sin(sweepAng - halfBand);
          const caB = Math.cos(sweepAng + halfBand), saB = Math.sin(sweepAng + halfBand);
          for (let i = 0; i < sweepSegs; i++) {
            const u0 = i / sweepSegs;
            const u1 = (i + 1) / sweepSegs;
            const cp0 = Math.cos(u0 * TAU), sp0 = Math.sin(u0 * TAU);
            const cp1 = Math.cos(u1 * TAU), sp1 = Math.sin(u1 * TAU);
            const r0x = coneU.x * cp0 + coneV.x * sp0;
            const r0y = coneU.y * cp0 + coneV.y * sp0;
            const r0z = coneU.z * cp0 + coneV.z * sp0;
            const r1x = coneU.x * cp1 + coneV.x * sp1;
            const r1y = coneU.y * cp1 + coneV.y * sp1;
            const r1z = coneU.z * cp1 + coneV.z * sp1;
            quadP00.set(hostPos.x + (-tmpA.x * caA + r0x * saA) * surfR, hostPos.y + (-tmpA.y * caA + r0y * saA) * surfR, hostPos.z + (-tmpA.z * caA + r0z * saA) * surfR);
            quadP10.set(hostPos.x + (-tmpA.x * caA + r1x * saA) * surfR, hostPos.y + (-tmpA.y * caA + r1y * saA) * surfR, hostPos.z + (-tmpA.z * caA + r1z * saA) * surfR);
            quadP11.set(hostPos.x + (-tmpA.x * caB + r1x * saB) * surfR, hostPos.y + (-tmpA.y * caB + r1y * saB) * surfR, hostPos.z + (-tmpA.z * caB + r1z * saB) * surfR);
            quadP01.set(hostPos.x + (-tmpA.x * caB + r0x * saB) * surfR, hostPos.y + (-tmpA.y * caB + r0y * saB) * surfR, hostPos.z + (-tmpA.z * caB + r0z * saB) * surfR);
            writeQuad(trailQuads + coneSegs + i, quadP00, quadP10, quadP11, quadP01, dummyN, dummyN, dummyN, dummyN, u0, u1, -1, 1);
          }
        } else {
          for (let i = 0; i < coneSegs + sweepSegs; i++) collapseQuad(trailQuads + i);
        }

        fxPosAttr.needsUpdate = true;
        fxNormAttr.needsUpdate = true;
        fxUvAttr.needsUpdate = true;
      }

      scoutHullMat.uniforms.uScan.value = scoutMeta.scanAmt;
      scoutHullMat.uniforms.uSlingshot.value = scoutMeta.slingshotAmt;
      scoutHullMat.uniforms.uVisibility.value = hullVis;
      scoutFxMat.uniforms.uScan.value = scoutMeta.scanAmt;
      scoutFxMat.uniforms.uSlingshot.value = scoutMeta.slingshotAmt;
      scoutFxMat.uniforms.uVisibility.value = fxVis;

      /* --------------------------- 2. Update B-612 Moonlet + Walker */

      if (b612Mesh && walkerGroup && walkerBodyMat && walkerFxPos && walkerFxPosAttr) {
        const th = t * B612_OMEGA;
        b612Pos.set(
          B612_BASE[0] + B612_AMP[0] * (Math.cos(th) - 1),
          B612_BASE[1] + B612_AMP[1] * Math.sin(th),
          B612_BASE[2] + B612_AMP[2] * (Math.sin(th + 0.6) - SIN_06),
        );
        b612Mesh.position.copy(b612Pos);

        // Smoothed camera-relative upper horizon frame tilted 18° backward for ~75% visible horizon + ~25% Z-buffer back occlusion
        tmpA.subVectors(ctx.cameraPosition, b612Pos).normalize(); // target V
        tmpB.copy(ctx.cameraUp).addScaledVector(tmpA, -ctx.cameraUp.dot(tmpA));
        if (tmpB.lengthSq() < 1e-6) tmpB.set(0, 1, 0);
        else tmpB.normalize(); // target U0
        if (!walkerBasisInit || ctx.reducedMotion) {
          walkV.copy(tmpA);
          walkU0.copy(tmpB);
          walkerBasisInit = true;
        } else {
          const bk = 1 - Math.exp(-dt * 3.5);
          walkV.lerp(tmpA, bk).normalize();
          walkU0.lerp(tmpB, bk);
          walkU0.addScaledVector(walkV, -walkU0.dot(walkV)).normalize();
        }
        walkS.crossVectors(walkU0, walkV).normalize();

        // Polar cap axis tilted 18° behind the moonlet, walking circle at colatitude 56°
        const tilt = 0.32;
        const alpha = 0.98;
        const cTilt = Math.cos(tilt), sTilt = Math.sin(tilt);
        const cAlpha = Math.cos(alpha), sAlpha = Math.sin(alpha);
        walkCap.copy(walkU0).multiplyScalar(cTilt).addScaledVector(walkV, -sTilt).normalize();
        // walkS x walkCap points toward +walkV (front hemisphere visible to camera; phi = PI passes behind sphere)
        walkB2.crossVectors(walkS, walkCap).normalize();

        // Cross-entity magic: when Armillary Scout scans Aurelia or Vesper, walker gently pauses & glances toward beam
        const nearScan = scoutMeta.scanAmt > 0.05 && (scoutMeta.targetId === 'vesper' || scoutMeta.targetId === 'aurelia')
          ? scoutMeta.scanAmt
          : 0;
        const gk = ctx.reducedMotion ? 1 : 1 - Math.exp(-dt * 4.0);
        gazeSmoothed += (nearScan - gazeSmoothed) * gk;

        // Deterministic 18 s cadence with periodic brief grounded pauses + scan gaze pause (smoothly integrated — zero phase thrash!)
        const walkRate = 0.175;
        let lift = 0;
        let squash = 0;
        let lanternRaise = 0.36;
        if (ctx.reducedMotion) {
          walkerPhi = 1.05;
          walkerWalkPhase = 0.48;
        } else {
          const cycle18 = t % 18.0;
          const curiousPause = smoothRange(7.0, 7.6, cycle18) * (1 - smoothRange(8.4, 9.0, cycle18));
          const pauseAmt = Math.max(gazeSmoothed, curiousPause);
          const moveSpeed = 1 - pauseAmt;
          walkerPhi = (walkerPhi + dt * walkRate * moveSpeed) % TAU;
          walkerWalkPhase = (walkerWalkPhase + dt * 4.4 * moveSpeed) % TAU;

          const hopCycle = t % 4.5;
          if (hopCycle >= 1.4 && hopCycle < 2.55) {
            const hu = (hopCycle - 1.4) / 1.15;
            lift = 4 * (WALKER_H * 0.40) * hu * (1 - hu) * moveSpeed;
          } else if (hopCycle >= 2.55 && hopCycle < 2.82) {
            const su = (hopCycle - 2.55) / 0.27;
            squash = Math.sin(su * Math.PI) * 0.14 * moveSpeed;
          } else {
            squash = Math.sin(t * 2.2) * 0.012;
          }
          lanternRaise = 0.24 + 0.54 * pauseAmt + 0.10 * Math.sin(t * 1.4);
        }

        const cPhi = Math.cos(walkerPhi), sPhi = Math.sin(walkerPhi);
        walkN.copy(walkCap).multiplyScalar(cAlpha)
          .addScaledVector(walkS, sPhi * sAlpha)
          .addScaledVector(walkB2, cPhi * sAlpha)
          .normalize();
        // Forward tangent dN/dphi
        walkT.copy(walkS).multiplyScalar(cPhi * sAlpha)
          .addScaledVector(walkB2, -sPhi * sAlpha)
          .normalize();
        walkR.crossVectors(walkN, walkT).normalize();
        const walkPhase = walkerWalkPhase;

        // Compute subtle head gaze yaw toward the scout when scanning nearby
        let targetYaw = 0;
        if (gazeSmoothed > 0.01) {
          tmpA.subVectors(craftPos, b612Pos).normalize();
          const sideDot = tmpA.dot(walkR);
          targetYaw = Math.max(-0.48, Math.min(0.48, sideDot * 0.7)) * gazeSmoothed;
        }
        gazeYawSmoothed += (targetYaw - gazeYawSmoothed) * gk;

        walkMat4.makeBasis(walkR, walkN, walkT);
        walkerGroup.position.copy(b612Pos).addScaledVector(walkN, B612_R + lift);
        walkerGroup.quaternion.setFromRotationMatrix(walkMat4);
        walkerGroup.scale.setScalar(WALKER_H / 1.08);

        walkerBodyMat.uniforms.uWalkPhase.value = walkPhase;
        walkerBodyMat.uniforms.uSquash.value = squash;
        walkerBodyMat.uniforms.uLanternRaise.value = lanternRaise;
        walkerBodyMat.uniforms.uGazeYaw.value = gazeYawSmoothed;
        walkerBodyMat.uniforms.uGazeGlow.value = gazeSmoothed;

        // Update scarf ribbon + lantern octahedron + camera-facing halo in walker local space
        let o = 0;
        const scarfLen = 0.56;
        for (let i = 0; i < scarfSegs; i++) {
          const s0 = i / scarfSegs;
          const s1 = (i + 1) / scarfSegs;
          const wave0 = Math.sin(s0 * 5.6 - t * 4.0) * 0.068 * s0;
          const wave1 = Math.sin(s1 * 5.6 - t * 4.0) * 0.068 * s1;
          const lift0 = Math.sin(s0 * 3.1 - t * 2.8) * 0.036 * s0 - s0 * 0.06;
          const lift1 = Math.sin(s1 * 3.1 - t * 2.8) * 0.036 * s1 - s1 * 0.06;
          const z0 = -0.10 - s0 * scarfLen;
          const z1 = -0.10 - s1 * scarfLen;
          const y0 = 0.72 + lift0;
          const y1 = 0.72 + lift1;
          const w0 = 0.052 * (1 - s0 * 0.45);
          const w1 = 0.052 * (1 - s1 * 0.45);
          // 2 tris per scarf quad
          walkerFxPos[o++] = wave0; walkerFxPos[o++] = y0 - w0; walkerFxPos[o++] = z0;
          walkerFxPos[o++] = wave1; walkerFxPos[o++] = y1 - w1; walkerFxPos[o++] = z1;
          walkerFxPos[o++] = wave1; walkerFxPos[o++] = y1 + w1; walkerFxPos[o++] = z1;
          walkerFxPos[o++] = wave0; walkerFxPos[o++] = y0 - w0; walkerFxPos[o++] = z0;
          walkerFxPos[o++] = wave1; walkerFxPos[o++] = y1 + w1; walkerFxPos[o++] = z1;
          walkerFxPos[o++] = wave0; walkerFxPos[o++] = y0 + w0; walkerFxPos[o++] = z0;
        }

        // Lantern position at raised arm tip in walker local space
        const armAng = -Math.sin(walkPhase) * 0.22 - lanternRaise * 0.72;
        const dyA = -0.27;
        const lx = 0.175;
        const ly = 0.68 + dyA * Math.cos(armAng) - 0.08 * Math.sin(armAng);
        const lz = 0.08 * Math.cos(armAng) + dyA * Math.sin(armAng) + 0.05;
        // World-space lantern position for the warm fill on the walker & B-612 ground patch
        const walkerScale = WALKER_H / 1.08;
        lampWorld.copy(walkerGroup.position)
          .addScaledVector(walkR, lx * walkerScale)
          .addScaledVector(walkN, ly * walkerScale)
          .addScaledVector(walkT, lz * walkerScale);
        if (b612Mat) b612Mat.uniforms.uLanternPos.value.copy(lampWorld);
        walkerBodyMat.uniforms.uLanternPos.value.copy(lampWorld);
        const lr = 0.065;
        // 8 octahedron faces around (lx, ly, lz)
        for (let fi = 0; fi < OCT_FACES.length; fi++) {
          const f = OCT_FACES[fi];
          walkerFxPos[o++] = lx + f[0] * lr; walkerFxPos[o++] = ly + f[1] * lr; walkerFxPos[o++] = lz + f[2] * lr;
          walkerFxPos[o++] = lx + f[3] * lr; walkerFxPos[o++] = ly + f[4] * lr; walkerFxPos[o++] = lz + f[5] * lr;
          walkerFxPos[o++] = lx + f[6] * lr; walkerFxPos[o++] = ly + f[7] * lr; walkerFxPos[o++] = lz + f[8] * lr;
        }

        // Camera-facing soft lantern halo quad transformed into walker local space
        walkInvMat4.copy(walkMat4).transpose();
        localCamRight.copy(walkS).applyMatrix4(walkInvMat4).normalize();
        localCamUp.copy(walkU0).applyMatrix4(walkInvMat4).normalize();
        const hr = 0.24;
        const rx = localCamRight.x * hr, ry = localCamRight.y * hr, rz = localCamRight.z * hr;
        const ux = localCamUp.x * hr, uy = localCamUp.y * hr, uz = localCamUp.z * hr;
        walkerFxPos[o++] = lx - rx - ux; walkerFxPos[o++] = ly - ry - uy; walkerFxPos[o++] = lz - rz - uz;
        walkerFxPos[o++] = lx + rx - ux; walkerFxPos[o++] = ly + ry - uy; walkerFxPos[o++] = lz + rz - uz;
        walkerFxPos[o++] = lx + rx + ux; walkerFxPos[o++] = ly + ry + uy; walkerFxPos[o++] = lz + rz + uz;
        walkerFxPos[o++] = lx - rx - ux; walkerFxPos[o++] = ly - ry - uy; walkerFxPos[o++] = lz - rz - uz;
        walkerFxPos[o++] = lx + rx + ux; walkerFxPos[o++] = ly + ry + uy; walkerFxPos[o++] = lz + rz + uz;
        walkerFxPos[o++] = lx - rx + ux; walkerFxPos[o++] = ly - ry + uy; walkerFxPos[o++] = lz - rz + uz;

        walkerFxPosAttr.needsUpdate = true;
      }

      /* ---------------------------------- 3. Sync shared tone uniforms */

      for (const m of mats) {
        if (m.uniforms.uApplyToneMap) m.uniforms.uApplyToneMap.value = ctx.applyToneMap;
        if (m.uniforms.uExposure) m.uniforms.uExposure.value = ctx.exposure;
        if (m.uniforms.uFade) m.uniforms.uFade.value = ctx.fade;
        if (m.uniforms.uTime) m.uniforms.uTime.value = t;
      }
    },
    dispose() {
      group.removeFromParent();
      group.clear();
      for (const d of disposables) d.dispose();
      disposables.length = 0;
      mats.length = 0;
    },
  };
}
