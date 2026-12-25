import * as THREE from 'three';
import { TONE_MAP_CHUNK } from './shaders';
import type { Quality } from './engine';

export type PlanetPreset = 'home' | 'universe' | 'none';
export type PlanetAnchorId = 'aurelia' | 'vesper' | 'cinder' | 'halo_uni';

export interface PlanetBodyState {
  radius: number;
  visibility: number;
}

export interface PlanetUpdateContext {
  time: number;
  dt: number;
  fade: number;
  camOriginDist: number;
  focusAmt: number;
  exposure: number;
  applyToneMap: number;
  pixelRatio: number;
  reducedMotion: boolean;
}

export interface PlanetSystem {
  readonly group: THREE.Group;
  getBodyState(id: PlanetAnchorId, outPos: THREE.Vector3): PlanetBodyState | null;
  update(ctx: PlanetUpdateContext): void;
  dispose(): void;
}

const NOISE3 = /* glsl */ `float h13(vec3 p){p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}float n3(vec3 p){vec3 i=floor(p),f=fract(p);vec3 u=f*f*(3.-2.*f);return mix(mix(mix(h13(i),h13(i+vec3(1,0,0)),u.x),mix(h13(i+vec3(0,1,0)),h13(i+vec3(1,1,0)),u.x),u.y),mix(mix(h13(i+vec3(0,0,1)),h13(i+vec3(1,0,1)),u.x),mix(h13(i+vec3(0,1,1)),h13(i+vec3(1,1,1)),u.x),u.y),u.z);}float fbm(vec3 p){float v=0.,a=.5;for(int i=0;i<4;i++){v+=a*n3(p);p=p*2.03+vec3(1.7,9.2,3.1);a*=.5;}return v;}float rdg(vec3 p){float v=0.,a=.5;for(int i=0;i<3;i++){float n=1.-abs(n3(p)*2.-1.);v+=a*n*n;p=p*2.07+vec3(4.1,1.3,7.7);a*=.5;}return v;}`;

const ROT_Y = /* glsl */ `vec3 rotY(vec3 v,float a){float c=cos(a),s=sin(a);return vec3(v.x*c+v.z*s,v.y,-v.x*s+v.z*c);}`;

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

const GIANT_FRAG = /* glsl */ `${VARY}varying vec3 vP;${UL}uniform float uTime;uniform float uSpin;uniform float uJet;uniform vec3 uColA;uniform vec3 uColB;uniform vec3 uColC;uniform vec3 uColD;uniform vec2 uRing;uniform float uBand;uniform float uStorm;${TONE_MAP_CHUNK}${NOISE3}${ROT_Y}${RING_FN}void main(){vec3 N=normalize(vN);vec3 L=normalize(uLight);vec3 WN=normalize(vWN);vec3 V=normalize(cameraPosition-vWP);vec3 S=rotY(N,uTime*(uSpin+uJet*sin(N.y*9.)));vec3 p=S*2.2;float w1=fbm(p+vec3(.0,uTime*.008,.0));float w2=fbm(p*2.1+vec3(5.2,1.3,7.4));float lat=N.y+(w1-.5)*.16+(w2-.5)*.05;float band=.5+.5*sin(lat*uBand+sin(lat*uBand*.5)*1.3+w1*3.);float fine=fbm(vec3(S.x*5.5+w2*1.5,lat*24.,S.z*5.5-w1*1.5));vec3 alb=mix(uColB,uColA,smoothstep(.24,.80,band*.66+fine*.52));alb=mix(alb,uColC,smoothstep(.54,.9,fine)*.44);if(uStorm>.5){vec3 sd=normalize(vec3(.34,.06,.94));float ang=acos(clamp(dot(S,sd),-1.,1.));vec3 t1=normalize(cross(sd,vec3(.0,1.,.0)));vec3 t2=cross(sd,t1);float rot=atan(dot(S,t2),dot(S,t1)+1e-6);float sp=.5+.5*sin(ang*28.-rot*2.5-uTime*.85+fbm(S*6.)*2.);vec3 sc=mix(vec3(.66,.46,.30),vec3(.56,.22,.12),sp);alb=mix(alb,sc,exp(-ang*ang*7.5)*.86);}float ndl=dot(N,L);float dif=max(ndl,.0);float soft=smoothstep(-.18,.6,ndl);vec3 col=alb*(.015+.84*dif);col+=vec3(.008,.010,.030)*(.5+.5*alb.g);float fres=pow(clamp(1.-dot(WN,V),.0,1.),3.2);col+=mix(vec3(.05,.06,.18),uColD,soft)*fres*.40;col*=ringShadow(vP,L,uRing.x,uRing.y);${OUT}`;

const VESPER_FRAG = /* glsl */ `${VARY}${UL}uniform vec3 uLightW;uniform float uTime;uniform float uSpin;${TONE_MAP_CHUNK}${NOISE3}${ROT_Y}void main(){vec3 N=normalize(vN);vec3 WN=normalize(vWN);vec3 L=normalize(uLight);vec3 LW=normalize(uLightW);vec3 V=normalize(cameraPosition-vWP);vec3 S=rotY(N,uTime*uSpin);float warp=fbm(S*2.0+vec3(1.3,4.7,2.2));float rid=rdg(S*3.4+warp*.85);float ice=fbm(S*4.2-warp*.9);float ndl=dot(N,L);float dif=max(ndl,.0);float soft=smoothstep(-.22,.52,ndl);vec3 alb=mix(vec3(.020,.045,.11),vec3(.24,.40,.58),smoothstep(.24,.84,rid*.7+ice*.3));alb=mix(alb,vec3(.38,.56,.74),smoothstep(.60,.92,rid)*.35);vec3 col=alb*(.014+.84*dif);vec3 H=normalize(LW+V);float spec=pow(max(dot(WN,H),.0),26.)*smoothstep(.08,.55,dot(WN,LW))*(.4+.6*rid);col+=vec3(.45,.66,.86)*spec*.36;col+=vec3(.006,.010,.028)*(.5+.5*N.y);float fres=pow(clamp(1.-dot(WN,V),.0,1.),3.2);col+=mix(vec3(.06,.10,.26),vec3(.34,.60,.74),soft)*fres*.48;float pole=smoothstep(.56,.88,abs(N.y));float rib=.5+.5*sin(atan(S.z,S.x+1e-6)*4.+S.y*9.+uTime*1.15+.5*sin(uTime*.72)+warp*2.8);float curtain=pow(max(rib,.0),2.6)*smoothstep(.28,.82,fbm(S*2.6+vec3(.0,uTime*.72,.0)));float night=1.-smoothstep(-.18,.12,ndl);float amt=pole*curtain*night;vec3 aur=mix(vec3(.20,.82,.54),vec3(.30,.46,.95),.5+.5*sin(uTime*.72+S.z*3.));col+=min(aur*amt*.75,vec3(0.55));${OUT}`;

const CINDER_FRAG = /* glsl */ `${VARY}${UL}uniform float uTime;uniform float uSpin;${TONE_MAP_CHUNK}${NOISE3}${ROT_Y}void main(){vec3 N=normalize(vN);vec3 L=normalize(uLight);vec3 WN=normalize(vWN);vec3 V=normalize(cameraPosition-vWP);vec3 S=rotY(N,uTime*uSpin);float ndl=dot(N,L);float dif=max(ndl,.0);vec3 q=S*3.8+vec3(.4,1.9,2.7);float warp=fbm(q*1.3);float ridge=rdg(q+warp*1.1);float basalt=fbm(q*3.1+ridge*1.5);vec3 obs=mix(vec3(.016,.014,.024),vec3(.085,.070,.075),ridge*.65+basalt*.35);vec3 col=obs*(.03+.95*dif);float vein=rdg(S*6.+warp*2.2);float fissure=smoothstep(.64,.88,vein)*smoothstep(.38,.76,basalt*.6+vein*.4);vec3 lava=mix(vec3(.95,.58,.24),vec3(.92,.34,.48),smoothstep(.3,.78,fbm(S*4.2+3.)));float night=1.-smoothstep(-.1,.45,ndl);float breath=.78+.22*sin(uTime*1.5+warp*4.5);vec3 emit=min(lava*fissure*(.38+.58*night+.20*dif)*breath,vec3(0.96));col+=emit;float fres=pow(clamp(1.-dot(WN,V),.0,1.),3.4);col+=mix(vec3(.12,.06,.08),vec3(.88,.54,.28),smoothstep(-.3,.35,ndl))*fres*.68;col=min(col,vec3(0.96));${OUT}`;

const NYX_FRAG = /* glsl */ `${VARY}${UL}uniform float uTime;uniform float uSpin;${TONE_MAP_CHUNK}${NOISE3}${ROT_Y}void main(){vec3 N=normalize(vN);vec3 L=normalize(uLight);vec3 WN=normalize(vWN);vec3 V=normalize(cameraPosition-vWP);vec3 S=rotY(N,uTime*uSpin);float ndl=dot(N,L);float dif=max(ndl,.0);float frost=fbm(S*4.2+vec3(2.1,.7,5.3));float ridge=rdg(S*5.8);vec3 alb=mix(vec3(.007,.008,.017),vec3(.075,.082,.14),smoothstep(.42,.86,ridge)*.75+frost*.25);vec3 col=alb*(.02+.86*dif);col+=vec3(.005,.006,.018)*(.4+.6*N.y);float fres=pow(clamp(1.-dot(WN,V),.0,1.),3.4);vec3 rim=mix(vec3(.24,.30,.72),vec3(.86,.60,.36),smoothstep(-.18,.35,ndl));col+=rim*fres*(.16+.82*smoothstep(-.22,.32,ndl));float night=1.-smoothstep(-.22,.32,ndl);float pole=smoothstep(.45,.82,abs(N.y));float shimmer=.5+.5*sin(uTime*1.3+S.y*11.+frost*6.2831853);col+=vec3(.34,.46,.88)*fres*night*pole*shimmer*.14;${OUT}`;

const MOON_FRAG = /* glsl */ `${VARY}${UL}uniform vec3 uColA;uniform vec3 uColB;uniform vec3 uParentPos;uniform float uParentR;${TONE_MAP_CHUNK}${NOISE3}void main(){vec3 N=normalize(vN);vec3 WN=normalize(vWN);vec3 L=normalize(uLight);float ndl=dot(WN,L);float dif=max(ndl,.0);vec3 rel=vWP-uParentPos;float tca=-dot(rel,L);float d=sqrt(max(dot(rel,rel)-tca*tca,.0));float ecl=tca>.0?1.-smoothstep(uParentR*.92,uParentR*1.06,d):.0;float crater=rdg(N*5.+vec3(1.7));float fine=fbm(N*13.-vec3(2.));float mare=smoothstep(.3,.68,fbm(N*3.+7.));vec3 alb=mix(uColA,uColB,smoothstep(.22,.75,crater*.7+fine*.5));alb*=.70+.36*(1.-mare);vec3 col=alb*(.02+.78*dif*(1.-ecl));col+=vec3(.006,.008,.020)*(.5+.5*WN.y)*(1.-.6*ecl);vec3 V=normalize(cameraPosition-vWP);col+=uColB*(pow(clamp(1.-dot(WN,V),.0,1.),3.2)*.14*smoothstep(-.2,.4,ndl)*(1.-ecl));${OUT}`;

const RING_FRAG = /* glsl */ `varying vec3 vP;${UL}uniform vec2 uRing;uniform float uPlanetR;uniform vec3 uColA;uniform vec3 uColB;${TONE_MAP_CHUNK}${RING_FN}void main(){float r=length(vP.xz);float x=(r-uRing.x)/(uRing.y-uRing.x);float dens=ringDens(x);if(dens<.004)discard;vec3 L=normalize(uLight);float tca= -dot(vP,L);float d=sqrt(max(dot(vP,vP)-tca*tca,.0));float sh=tca>.0?1.-smoothstep(uPlanetR*.94,uPlanetR*1.04,d):.0;float grain=.72+.28*sin(x*190.+sin(x*67.)*2.);float phase=.76+.24*max(dot(normalize(vP),L),.0);vec3 col=mix(uColA,uColB,smoothstep(.25,.95,x))*grain*phase*(1.-.94*sh);float alpha=clamp(dens*uVisibility*uFade*.94,.0,1.);gl_FragColor=vec4(applyLowTierOutput(col),alpha);}`;

const SHARD_VERT = /* glsl */ `attribute vec4 aOrbit;attribute vec4 aMeta;uniform float uTime;varying vec3 vP;varying vec3 vN;varying float vTint;void main(){float ang=aOrbit.y+uTime*aOrbit.z;float r=aOrbit.x;vec3 c=vec3(cos(ang)*r,aOrbit.w,sin(ang)*r);float t=uTime*aMeta.y+aMeta.z*6.2831853;float ct=cos(t),st=sin(t);float c2=cos(t*.7+aMeta.z*11.),s2=sin(t*.7+aMeta.z*11.);vec3 p=position*aMeta.x;p=vec3(p.x*ct+p.z*st,p.y,-p.x*st+p.z*ct);p=vec3(p.x,p.y*c2-p.z*s2,p.y*s2+p.z*c2);vec3 n=normal;n=vec3(n.x*ct+n.z*st,n.y,-n.x*st+n.z*ct);n=vec3(n.x,n.y*c2-n.z*s2,n.y*s2+n.z*c2);vP=c+p;vN=normalize(n);vTint=aMeta.w;gl_Position=projectionMatrix*modelViewMatrix*vec4(vP,1.);}`;

const SHARD_FRAG = /* glsl */ `varying vec3 vP;varying vec3 vN;varying float vTint;uniform vec3 uLight;uniform float uPlanetR;uniform float uFade;${TONE_MAP_CHUNK}void main(){vec3 N=normalize(vN);vec3 L=normalize(uLight);float ndl=dot(N,L);float dif=max(ndl,.0);float tca=-dot(vP,L);float d=sqrt(max(dot(vP,vP)-tca*tca,.0));float sh=tca>.0?1.-smoothstep(uPlanetR*.94,uPlanetR*1.04,d):.0;vec3 icy=vec3(.46,.58,.88);vec3 amber=vec3(.86,.62,.36);vec3 alb=mix(icy,amber,vTint);vec3 col=alb*(.04+.92*dif);col*=1.-.90*sh;gl_FragColor=vec4(applyLowTierOutput(col*uFade),1.);}`;

const MOON_WAKE_VERT = /* glsl */ `
attribute vec4 aOrbit;
attribute vec4 aMeta;
uniform float uTime;
uniform float uPixelRatio;
varying vec3 vP;
varying vec3 vWP;
varying float vTint;
varying float vAlpha;
void main(){
  float r=position.x;
  float yOff=position.y;
  float incl=position.z;
  float ang;
  float wakeFade=1.;
  if(aOrbit.w>.001){
    // Moon dust wake: streams backward along 80-110 deg behind moon with Keplerian differential shear
    float lag=mod(aOrbit.z+uTime*aMeta.w,aOrbit.w);
    float u=lag/aOrbit.w;
    ang=aOrbit.x+uTime*aOrbit.y-lag;
    wakeFade=smoothstep(.02,.12,u)*pow(max(1.-u,.0),1.85);
  }else{
    // Sparse ambient orbital plane dust orbiting at pure Keplerian omega ~ r^(-1.5)
    ang=aOrbit.x+uTime*aOrbit.z;
  }
  float ca=cos(ang),sa=sin(ang);
  float lx=r*ca;
  float lz=r*sa;
  float ci=cos(incl),si=sin(incl);
  vec3 p=vec3(lx,yOff*ci-lz*si,yOff*si+lz*ci);
  vP=p;
  vec4 wp=modelMatrix*vec4(p,1.);
  vWP=wp.xyz;
  vTint=aMeta.y;
  vAlpha=aMeta.z*wakeFade;
  vec4 mv=viewMatrix*wp;
  gl_Position=projectionMatrix*mv;
  float distScale=clamp(72./max(-mv.z,12.),.72,1.38);
  gl_PointSize=aMeta.x*uPixelRatio*distScale;
}`;

const MOON_WAKE_FRAG = /* glsl */ `
varying vec3 vP;
varying vec3 vWP;
varying float vTint;
varying float vAlpha;
uniform vec3 uLight;
uniform float uPlanetR;
uniform float uVisibility;
uniform float uFade;
${TONE_MAP_CHUNK}
void main(){
  vec2 c=gl_PointCoord-.5;
  float r2=dot(c,c);
  if(r2>.25)discard;
  float disc=exp(-r2*14.5)*smoothstep(.25,.05,r2);
  // Ray-sphere shadow from host planet + combined key & galactic-core (0,0,0) illumination
  vec3 L=normalize(uLight);
  float tca=-dot(vP,L);
  float d=sqrt(max(dot(vP,vP)-tca*tca,.0));
  float sh=tca>.0?1.-smoothstep(uPlanetR*.94,uPlanetR*1.05,d):.0;
  vec3 dirP=normalize(vP);
  vec3 coreL=normalize(-vWP);
  float keyPhase=.64+.36*max(dot(dirP,L),.0);
  float corePhase=.74+.26*max(dot(dirP,coreL),.0);
  float lit=keyPhase*corePhase*(1.-.92*sh);
  // Mix icy nebula dust (#b0c0ff) with warm golden regolith (#ffd093), linear cap <= 0.22 (below 0.30 bloom)
  vec3 icy=vec3(.434,.527,1.);
  vec3 warm=vec3(1.,.631,.292);
  vec3 col=mix(icy,warm,vTint)*disc*vAlpha*lit*uVisibility*uFade;
  col=min(col,vec3(.22));
  if(dot(col,vec3(1.))<=.0005)discard;
  gl_FragColor=vec4(applyLowTierAdditive(col),1.);
}`;

const SEGS: Record<Quality, { w: number; h: number; ring: number }> = {
  high: { w: 48, h: 32, ring: 128 },
  medium: { w: 36, h: 24, ring: 96 },
  low: { w: 24, h: 16, ring: 64 },
};

const col3 = (r: number, g: number, b: number) => new THREE.Color(r, g, b);
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));
const smooth = (t: number) => t * t * (3 - 2 * t);
const tone = () => ({ uApplyToneMap: { value: 0 }, uExposure: { value: 0.95 } });
const SIN_06 = Math.sin(0.6);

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

function icoGeo() {
  const t = (1 + Math.sqrt(5)) / 2;
  const k = 1 / Math.hypot(1, t);
  const a = k;
  const b = t * k;
  const verts = [
    -a, b, 0, a, b, 0, -a, -b, 0, a, -b, 0,
    0, -a, b, 0, a, b, 0, -a, -b, 0, a, -b,
    b, 0, -a, b, 0, a, -b, 0, -a, -b, 0, a,
  ];
  const idx = [
    0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11,
    1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8,
    3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9,
    4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1,
  ];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(verts), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function createPlanetSystem(preset: PlanetPreset, quality: Quality): PlanetSystem {
  const group = new THREE.Group();
  group.name = 'planetSystem';
  const disposables: { dispose(): void }[] = [];
  const mats: THREE.ShaderMaterial[] = [];
  const updaters: ((c: PlanetUpdateContext) => void)[] = [];
  const bodies: {
    g: THREE.Group;
    base: [number, number, number];
    amp: [number, number, number];
    omega: number;
  }[] = [];
  const instanced: THREE.InstancedMesh[] = [];
  const anchors: Partial<Record<PlanetAnchorId, { g: THREE.Group; state: PlanetBodyState; getVis: () => number }>> = {};
  let haloVis = 1;
  if (preset === 'none') {
    return {
      group,
      getBodyState: () => null,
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

  const makeBody = (
    base: [number, number, number],
    amp: [number, number, number],
    omega: number,
    tilt: [number, number, number],
  ) => {
    const g = new THREE.Group();
    g.position.set(base[0], base[1], base[2]);
    const e = new THREE.Euler(tilt[0], tilt[1], tilt[2]);
    g.rotation.copy(e);
    group.add(g);
    bodies.push({ g, base, amp, omega });
    return { g, invQ: new THREE.Quaternion().setFromEuler(e).invert() };
  };

  const addOrbitingMoon = (
    parent: THREE.Object3D,
    parentPos: THREE.Vector3,
    parentR: number,
    R: number,
    orbitR: number,
    inclination: number,
    angle: number,
    speed: number,
    light: THREE.Vector3,
    colA: [number, number, number],
    colB: [number, number, number],
  ) => {
    const tilt = new THREE.Group();
    tilt.rotation.x = inclination;
    parent.add(tilt);
    const pivot = new THREE.Group();
    tilt.add(pivot);
    const m = addSphere(pivot, R, MOON_FRAG, {
      uLight: { value: light },
      uColA: { value: col3(...colA) },
      uColB: { value: col3(...colB) },
      uParentPos: { value: parentPos },
      uParentR: { value: parentR },
    });
    m.mesh.position.set(orbitR, 0, 0);
    updaters.push((c) => {
      pivot.rotation.y = -(angle + (c.reducedMotion ? 0 : c.time * speed));
    });
    return { mesh: m.mesh, mat: m.mat };
  };

  interface MoonWakeSpec {
    orbitR: number;
    inclination: number;
    angle: number;
    speed: number;
    count: number;
    warmBias?: number;
  }

  /** Single-draw-call GPU Keplerian dust wake for all moons around a host planet (0 particles on low tier). */
  const addMoonDustWake = (
    parent: THREE.Object3D,
    planetR: number,
    light: THREE.Vector3,
    specs: MoonWakeSpec[],
    seedBase: number,
  ) => {
    if (quality === 'low') return undefined;
    let total = 0;
    for (const s of specs) total += s.count;
    if (total <= 0) return undefined;

    const pos = new Float32Array(total * 3);
    const orbit = new Float32Array(total * 4);
    const meta = new Float32Array(total * 4);
    let seed = seedBase >>> 0;
    const rand = () => {
      seed = (seed + 0x6d2b79f5) >>> 0;
      let t = seed;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const triRand = () => rand() + rand() - 1; // triangular [-1, 1] peaked at 0

    let idx = 0;
    for (const s of specs) {
      const wakeCount = Math.round(s.count * 0.68);
      const warmBias = s.warmBias ?? 0.45;
      const wakeSpan = (85 + rand() * 25) * (Math.PI / 180); // 85–110 deg behind moon
      for (let i = 0; i < s.count; i++) {
        const isWake = i < wakeCount;
        const p3 = idx * 3;
        const p4 = idx * 4;
        const uLag = isWake ? Math.pow(rand(), 1.45) : rand();
        const radSpread = (0.06 + 0.03 * uLag) * planetR;
        const r = Math.max(planetR * 1.25, s.orbitR + triRand() * radSpread);
        const yOff = triRand() * 0.025 * planetR;
        pos[p3] = r;
        pos[p3 + 1] = yOff;
        pos[p3 + 2] = s.inclination;

        const keplerOmega = s.speed * Math.pow(s.orbitR / r, 1.5);
        if (isWake) {
          orbit[p4] = s.angle;
          orbit[p4 + 1] = s.speed;
          orbit[p4 + 2] = uLag * wakeSpan;
          orbit[p4 + 3] = wakeSpan;
        } else {
          orbit[p4] = rand() * Math.PI * 2;
          orbit[p4 + 1] = 0;
          orbit[p4 + 2] = keplerOmega;
          orbit[p4 + 3] = 0;
        }

        // Size: mostly 1.2–2.2 px fine dust, ~7% rare 2.6–3.2 px sparkles
        const sparkle = rand() < 0.07;
        const sizePx = sparkle ? 2.6 + rand() * 0.6 : 1.2 + Math.pow(rand(), 1.8) * 1.0;
        const tint = Math.max(0, Math.min(1, warmBias + (rand() - 0.5) * 0.65));
        const bright = isWake
          ? (sparkle ? 0.34 : 0.14 + rand() * 0.14)
          : (sparkle ? 0.14 : 0.045 + rand() * 0.055);
        const shear = 0.035 + Math.abs(keplerOmega - s.speed) * 1.4;
        meta[p4] = sizePx;
        meta[p4 + 1] = tint;
        meta[p4 + 2] = bright;
        meta[p4 + 3] = shear;
        idx++;
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aOrbit', new THREE.BufferAttribute(orbit, 4));
    geo.setAttribute('aMeta', new THREE.BufferAttribute(meta, 4));
    disposables.push(geo);

    const mat = addMat(MOON_WAKE_VERT, MOON_WAKE_FRAG, {
      transparent: true,
      depthTest: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: 1 },
        uLight: { value: light },
        uPlanetR: { value: planetR },
        uVisibility: { value: 1 },
        uFade: { value: 1 },
        ...tone(),
      },
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    pts.renderOrder = 5.25;
    parent.add(pts);
    return mat;
  };

  const addShardBelt = (parent: THREE.Object3D, R: number, light: THREE.Vector3, count: number) => {
    if (count <= 0) return;
    const geo = icoGeo();
    const orbit = new Float32Array(count * 4);
    const meta = new Float32Array(count * 4);
    const fr = (i: number, s: number) => {
      const x = Math.sin(i * 127.1 + s * 311.7) * 43758.5453;
      return x - Math.floor(x);
    };
    for (let i = 0; i < count; i++) {
      const u = fr(i, 1.1) * 0.73;
      const rD = u < 0.32 ? 1.42 + u : 1.81 + (u - 0.32);
      orbit[i * 4] = rD * R;
      orbit[i * 4 + 1] = fr(i, 2.2) * Math.PI * 2;
      orbit[i * 4 + 2] = 0.52 - 0.24 * ((rD - 1.42) / 0.8);
      orbit[i * 4 + 3] = (fr(i, 3.3) * 2 - 1) * 0.12 * R;
      meta[i * 4] = 0.045 + fr(i, 4.4) * 0.07;
      meta[i * 4 + 1] = 0.5 + fr(i, 5.5) * 1.1;
      meta[i * 4 + 2] = fr(i, 6.6);
      meta[i * 4 + 3] = fr(i, 7.7) < 0.35 ? 1 : 0;
    }
    geo.setAttribute('aOrbit', new THREE.InstancedBufferAttribute(orbit, 4));
    geo.setAttribute('aMeta', new THREE.InstancedBufferAttribute(meta, 4));
    disposables.push(geo);
    const mat = addMat(SHARD_VERT, SHARD_FRAG, {
      transparent: false,
      depthTest: true,
      depthWrite: true,
      uniforms: {
        uLight: { value: light },
        uPlanetR: { value: R },
        uFade: { value: 1 },
        uTime: { value: 0 },
        ...tone(),
      },
    });
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    mesh.frustumCulled = false;
    mesh.renderOrder = 0.55;
    const ident = new THREE.Matrix4();
    for (let i = 0; i < count; i++) mesh.setMatrixAt(i, ident);
    mesh.instanceMatrix.needsUpdate = true;
    parent.add(mesh);
    instanced.push(mesh);
  };

  /* ------------------------------------------------------------ bodies */

  if (preset === 'home') {
    // Aurelia — hero ringed gas giant (3/4 directional key light).
    {
      const R = 3.55;
      const tilt: [number, number, number] = [-0.05, 0, 0.314];
      const { g, invQ } = makeBody([21.77, 40.65, 33.88], [2.2, 2.2, 2.4], 0.16, tilt);
      anchors.aurelia = { g, state: { radius: R, visibility: 1 }, getVis: () => 1 };
      const lightW = v3(-0.6324, -0.3093, 0.7102).normalize();
      const light = lightW.clone().applyQuaternion(invQ);
      const rin = 1.34 * R;
      const rout = 2.18 * R;
      const parentPos = v3();
      addSphere(g, R, GIANT_FRAG, {
        uLight: { value: light },
        uTime: { value: 0 },
        uSpin: { value: 0.22 },
        uJet: { value: 0.14 },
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
      addOrbitingMoon(g, parentPos, R, 0.44, 2.38 * R, 0.06, 0.42, 0.44, lightW, [0.10, 0.12, 0.17], [0.56, 0.57, 0.64]);
      const aureliaWakes: MoonWakeSpec[] = [
        { orbitR: 2.38 * R, inclination: 0.06, angle: 0.42, speed: 0.44, count: quality === 'high' ? 560 : 390, warmBias: 0.35 },
      ];
      if (quality !== 'low') {
        addOrbitingMoon(g, parentPos, R, 0.56, 2.95 * R, 0.24, 2.45, 0.25, lightW, [0.16, 0.12, 0.08], [0.68, 0.60, 0.46]);
        aureliaWakes.push({ orbitR: 2.95 * R, inclination: 0.24, angle: 2.45, speed: 0.25, count: quality === 'high' ? 490 : 330, warmBias: 0.62 });
      }
      if (quality === 'high') {
        addOrbitingMoon(g, parentPos, R, 0.34, 3.48 * R, -0.18, 4.85, 0.185, lightW, [0.10, 0.14, 0.24], [0.54, 0.64, 0.82]);
        aureliaWakes.push({ orbitR: 3.48 * R, inclination: -0.18, angle: 4.85, speed: 0.185, count: 330, warmBias: 0.22 });
      }
      addMoonDustWake(g, R, light, aureliaWakes, 0xA01E11);
      addShardBelt(g, R, light, quality === 'high' ? 200 : quality === 'medium' ? 80 : 0);
      updaters.push(() => g.getWorldPosition(parentPos));
    }

    // Vesper — fractured ice crust + polar aurora curtains (core-lit).
    {
      const R = 2.2;
      const { g, invQ } = makeBody([9.9, 41.3, 14.53], [2.0, 1.8, 2.0], 0.17, [0.22, 0, -0.24]);
      anchors.vesper = { g, state: { radius: R, visibility: 1 }, getVis: () => 1 };
      const coreDir = g.position.clone().multiplyScalar(-1).normalize();
      const local = coreDir.clone().applyQuaternion(invQ);
      const lightW = coreDir.clone();
      const parentPos = v3();
      addSphere(g, R, VESPER_FRAG, {
        uLight: { value: local },
        uLightW: { value: lightW },
        uTime: { value: 0 },
        uSpin: { value: 0.16 },
      });
      addAtmo(g, R, lightW, 0.22, [0.32, 0.72, 0.62], [0.12, 0.18, 0.44]);
      if (quality !== 'low') {
        addOrbitingMoon(g, parentPos, R, 0.30, 2.25 * R, 0.14, 2.30, 0.36, lightW, [0.08, 0.12, 0.20], [0.52, 0.62, 0.72]);
        addMoonDustWake(g, R, local, [
          { orbitR: 2.25 * R, inclination: 0.14, angle: 2.30, speed: 0.36, count: quality === 'high' ? 300 : 160, warmBias: 0.18 },
        ], 0x5E59E2);
      }
      updaters.push(() => {
        coreDir.copy(g.position).multiplyScalar(-1).normalize();
        lightW.copy(coreDir);
        local.copy(coreDir).applyQuaternion(invQ);
        g.getWorldPosition(parentPos);
      });
    }

    // Cinder — obsidian basalt + natural crystalline/geothermal lava veins.
    {
      const R = 1.6;
      const { g, invQ } = makeBody([26.42, 8.86, 2.61], [1.1, 1.1, 1.2], 0.19, [0.15, 0, 0.28]);
      anchors.cinder = { g, state: { radius: R, visibility: 1 }, getVis: () => 1 };
      const lightW = v3(-0.7031, -0.4311, 0.5655).normalize();
      const light = lightW.clone().applyQuaternion(invQ);
      const parentPos = v3();
      addSphere(g, R, CINDER_FRAG, { uLight: { value: light }, uTime: { value: 0 }, uSpin: { value: 0.20 } });
      addAtmo(g, R, lightW, 0.24, [0.85, 0.52, 0.30], [0.16, 0.08, 0.10]);
      if (quality === 'high') {
        addOrbitingMoon(g, parentPos, R, 0.24, 2.15 * R, 0.28, 1.10, 0.46, lightW, [0.10, 0.08, 0.06], [0.56, 0.44, 0.30]);
        addMoonDustWake(g, R, light, [
          { orbitR: 2.15 * R, inclination: 0.28, angle: 1.10, speed: 0.46, count: 240, warmBias: 0.76 },
        ], 0xC10DE2);
      }
      updaters.push(() => g.getWorldPosition(parentPos));
    }

    // Nyx — proximity-revealed obsidian/frost world with warm-periwinkle rim.
    {
      const R = 1.35;
      const { g, invQ } = makeBody([4.42, 2.68, -3.14], [0.7, 0.6, 0.7], 0.20, [-0.18, 0, 0.14]);
      const coreDir = g.position.clone().multiplyScalar(-1).normalize();
      const local = coreDir.clone().applyQuaternion(invQ);
      const lightW = coreDir.clone();
      const sph = addSphere(g, R, NYX_FRAG, { uLight: { value: local }, uTime: { value: 0 }, uSpin: { value: 0.18 } });
      const atmo = addAtmo(g, R, lightW, 0.26, [0.70, 0.54, 0.92], [0.10, 0.12, 0.30]);
      updaters.push(() => {
        coreDir.copy(g.position).multiplyScalar(-1).normalize();
        lightW.copy(coreDir);
        local.copy(coreDir).applyQuaternion(invQ);
      });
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
    const { g, invQ } = makeBody([48.27, 9.85, -37.85], [3.8, 2.6, 3.2], 0.14, [-0.08, 0.25, 0.30]);
    anchors.halo_uni = { g, state: { radius: R, visibility: 1 }, getVis: () => haloVis };
    const lightW = v3(-0.6956, -0.3654, 0.6186).normalize();
    const light = lightW.clone().applyQuaternion(invQ);
    const rin = 1.42 * R;
    const rout = 2.28 * R;
    const parentPos = v3();
    const sph = addSphere(g, R, GIANT_FRAG, {
      uLight: { value: light },
      uTime: { value: 0 },
      uSpin: { value: 0.14 },
      uJet: { value: 0.0 },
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
    const haloMoon = quality !== 'low'
      ? addOrbitingMoon(g, parentPos, R, 0.52, 2.65 * R, 0.18, 0.90, 0.32, lightW, [0.10, 0.12, 0.20], [0.52, 0.50, 0.74])
      : undefined;
    const haloWakeMat = addMoonDustWake(g, R, light, [
      { orbitR: 2.65 * R, inclination: 0.18, angle: 0.90, speed: 0.32, count: quality === 'high' ? 520 : 280, warmBias: 0.24 },
    ], 0x4A1001);
    updaters.push((c) => {
      const vis = 1 + (0.15 - 1) * smooth(clamp01(c.focusAmt));
      haloVis = vis;
      g.visible = vis > 0.005;
      if (!g.visible) return;
      sph.mat.uniforms.uVisibility.value = vis;
      ring.mat.uniforms.uVisibility.value = vis;
      atmo.mat.uniforms.uVisibility.value = vis;
      if (haloWakeMat) haloWakeMat.uniforms.uVisibility.value = vis;
      const fade = vis < 0.98;
      if (sph.mat.transparent !== fade) {
        sph.mat.transparent = fade;
        sph.mat.depthWrite = !fade;
      }
      sph.mesh.renderOrder = fade ? 5.1 : 0.5;
      if (haloMoon) {
        haloMoon.mat.uniforms.uVisibility.value = vis;
        if (haloMoon.mat.transparent !== fade) {
          haloMoon.mat.transparent = fade;
          haloMoon.mat.depthWrite = !fade;
        }
        haloMoon.mesh.renderOrder = fade ? 5.12 : 0.52;
      }
    });
    updaters.push(() => g.getWorldPosition(parentPos));
  }

  return {
    group,
    getBodyState(id, outPos) {
      const entry = anchors[id];
      if (!entry) return null;
      outPos.copy(entry.g.position);
      entry.state.visibility = entry.getVis();
      return entry.state;
    },
    update(ctx) {
      const t = ctx.reducedMotion ? 0 : ctx.time;
      for (const b of bodies) {
        const th = t * b.omega;
        b.g.position.set(
          b.base[0] + b.amp[0] * (Math.cos(th) - 1),
          b.base[1] + b.amp[1] * Math.sin(th),
          b.base[2] + b.amp[2] * (Math.sin(th + 0.6) - SIN_06),
        );
      }
      for (const u of updaters) u(ctx);
      for (const m of mats) {
        if (m.uniforms.uApplyToneMap) m.uniforms.uApplyToneMap.value = ctx.applyToneMap;
        if (m.uniforms.uExposure) m.uniforms.uExposure.value = ctx.exposure;
        if (m.uniforms.uFade) m.uniforms.uFade.value = ctx.fade;
        if (m.uniforms.uTime) m.uniforms.uTime.value = t;
        if (m.uniforms.uPixelRatio) m.uniforms.uPixelRatio.value = ctx.pixelRatio;
      }
    },
    dispose() {
      group.removeFromParent();
      for (const mesh of instanced) {
        mesh.removeFromParent();
        mesh.dispose();
      }
      instanced.length = 0;
      group.clear();
      for (const d of disposables) d.dispose();
      disposables.length = 0;
      mats.length = 0;
      updaters.length = 0;
      bodies.length = 0;
    },
  };
}
