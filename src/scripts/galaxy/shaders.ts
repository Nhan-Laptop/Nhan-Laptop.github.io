/* GLSL for the galaxy. All colour work happens in linear HDR; composer OutputPass tone-maps,
 * unless the low tier renders direct (no composer) where TONE_MAP_CHUNK maps per shader. */

export const TONE_MAP_CHUNK = /* glsl */ `
uniform float uApplyToneMap;
uniform float uExposure;
vec3 applyLowTierOutput(vec3 col) {
  if (uApplyToneMap < 0.5) return col;
  vec3 x = max(col * uExposure * 0.6, vec3(0.0));
  vec3 mapped = clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
  return pow(mapped, vec3(1.0 / 2.2));
}
vec3 applyLowTierAdditive(vec3 col) {
  if (uApplyToneMap < 0.5) return col;
  vec3 x = max(col * uExposure * 0.85, vec3(0.0));
  vec3 mapped = x / (1.0 + x * 0.65);
  return pow(clamp(mapped, 0.0, 1.0), vec3(0.78));
}`;

/* Shared full-quad UV vertex shader (interpolated by reference, so bundled once). */
const UV_VERT = /* glsl */ `varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
export const FAR_GALAXY_VERT = UV_VERT;
export const OBLIQUE_NEBULA_VERT = UV_VERT;
export const FIELD_VERT = UV_VERT;
export const SHOOTING_STAR_VERT = UV_VERT;

const PV = /* glsl */ `varying vec3 vColor;varying float vAlpha;`;
const PVS = `${PV}varying float vSeed;`;
const ADD_END = /* glsl */ `
  gl_FragColor = vec4(applyLowTierAdditive(col), 1.0);
}`;

/* Shared 2D value-noise / ridged helpers (interpolated by reference, so bundled once). */
const NOISE2 = /* glsl */ `float h2(vec2 p){p=fract(p*vec2(127.1,311.7));p+=dot(p,p+34.5);return fract(p.x*p.y);}float n2(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),u.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),u.x),u.y);}float fbm2(vec2 p){float v=.0,a=.5;mat2 m=mat2(1.6,1.2,-1.2,1.6);for(int i=0;i<4;i++){v+=a*n2(p);p=m*p;a*=.5;}return v;}float rid2(vec2 p){float v=.0,a=.5;for(int i=0;i<4;i++){float n=1.-abs(n2(p)*2.-1.);v+=a*n*n;p=p*2.07+vec2(1.7,3.1);a*=.5;}return v;}`;

/* Shared logarithmic spiral arm bands. */
const ARM_FN = /* glsl */ `float arm(float r,float th,float base,float w){float s=base+log(max(r,uR0*.6)/uR0)/uB;float d=mod(th-s+3.14159265,6.2831853)-3.14159265;float x=d*r;return exp(-x*x/(w*w));}float arms(float r,float th,float w){return arm(r,th,.0,w)+arm(r,th,3.14159265,w)+.5*arm(r,th,1.5707963,w*.8)+.5*arm(r,th,4.712389,w*.8);}`;

/* Shared star point-sprite vertex shader (STAR_VERT / HERO_STAR_VERT). */
const starVert = (minPx: string, nearA: string, nearB: string, tw: string, ta: string, tb: string) => /* glsl */ `attribute float aSize;attribute float aBright;attribute float aSeed;uniform float uScale;uniform float uPixelRatio;uniform float uMaxSize;uniform float uTime;uniform float uFade;uniform float uTwinkle;uniform float uNear;${PVS}void main(){vec4 mv=modelViewMatrix*vec4(position,1.);float dist=max(-mv.z,.001);float px=aSize*uScale/dist;float alpha=aBright;float minPx=${minPx}*uPixelRatio;if(px<minPx){alpha*=px/minPx;px=minPx;}px=min(px,uMaxSize*uPixelRatio);alpha*=smoothstep(uNear*${nearA},uNear*${nearB},dist);alpha*=1.-uTwinkle*${tw}*(.5+.5*sin(uTime*(${ta}+aSeed*${tb})+aSeed*50.));vColor=color;vAlpha=alpha*uFade;vSeed=aSeed;gl_Position=projectionMatrix*mv;gl_PointSize=px;}`;

export const STAR_VERT = starVert('1.35', '.12', '1.', '.22', '1.2', '2.');

export const HERO_STAR_VERT = starVert('2.2', '.5', '2.5', '.18', '.7', '1.3');

export const STAR_FRAG = /* glsl */ `${PV}${TONE_MAP_CHUNK}void main(){vec2 p=gl_PointCoord*2.-1.;float r2=dot(p,p);if(r2>1.)discard;float core=exp(-r2*14.);float halo=exp(-r2*3.5)*.16;vec3 col=vColor*((core+halo)*vAlpha);${ADD_END}`;

export const NEBULA_FRAG = /* glsl */ `${PVS}${TONE_MAP_CHUNK}void main(){vec2 p=gl_PointCoord*2.-1.;float r2=dot(p,p);if(r2>1.)discard;float a=vSeed*6.2831853;float c=cos(a),s=sin(a);vec2 q=mat2(c,-s,s,c)*p;float soft=exp(-r2*3.2)*(1.-r2);vec2 o1=q-vec2(.28,.14);vec2 o2=q+vec2(.22,.17);vec2 o3=q-vec2(-.12,.30);float l1=exp(-dot(o1,o1)*5.5);float l2=exp(-dot(o2,o2)*8.5);float l3=exp(-dot(o3,o3)*11.)*.5;float w=soft*.62+(l1+l2+l3)*.32;vec3 col=min(vColor*w*vAlpha,vec3(0.30));${ADD_END}`;

export const DUST_FRAG = /* glsl */ `${PV}${TONE_MAP_CHUNK}void main(){vec2 p=gl_PointCoord*2.-1.;float r2=dot(p,p);if(r2>1.)discard;float a=exp(-r2*2.6)*(1.-r2);gl_FragColor=vec4(applyLowTierOutput(vColor),a*vAlpha);}`;

/** Dust uses its own vertex shader: no sub-pixel trick, larger clamp, fades when near. */
export const DUST_VERT = /* glsl */ `attribute float aSize;attribute float aBright;attribute float aSeed;uniform float uScale;uniform float uPixelRatio;uniform float uMaxSize;uniform float uFade;${PV}void main(){vec4 mv=modelViewMatrix*vec4(position,1.);float dist=max(-mv.z,.001);float px=aSize*uScale/dist;float alpha=aBright*smoothstep(2.5,14.,dist);if(px<2.*uPixelRatio){alpha*=px/(2.*uPixelRatio);px=2.*uPixelRatio;}px=min(px,uMaxSize*uPixelRatio);vColor=color;vAlpha=alpha*uFade;gl_Position=projectionMatrix*mv;gl_PointSize=px;}`;

/** Unresolved starlight + dust lanes painted on a few stacked disk planes. */
export const GLOW_VERT = /* glsl */ `varying vec2 vPos;void main(){vPos=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;

export const GLOW_FRAG = /* glsl */ `varying vec2 vPos;uniform float uIntensity;uniform float uB;uniform float uR0;${TONE_MAP_CHUNK}${NOISE2}${ARM_FN}void main(){vec2 p=vPos;float r=length(p);float th=atan(p.y,p.x+1e-6);float sw=th-log(max(r,1.)/uR0)/uB;vec2 q=vec2(cos(sw),sin(sw))*r;float n=fbm2(q*.16+3.1);float fine=fbm2(q*.55-7.);float w=1.7+.08*r;float a=arms(r,th+(n-.5)*.28,w)*smoothstep(uR0*.75,uR0*1.4,r);float disk=exp(-r/13.);float bar=exp(-(p.x*p.x)/28.-(p.y*p.y)/3.4);float bulge=exp(-r*r/8.5);vec3 armCol=mix(vec3(.26,.16,.58),vec3(.42,.54,1.),smoothstep(.24,.82,fine));vec3 diskCol=vec3(.92,.72,.52);vec3 coreCol=vec3(.96,.68,.40);vec3 col=diskCol*disk*(.12+.20*n)+armCol*a*disk*(.52+1.65*fine)*1.22+coreCol*(bar*.36+bulge*.62);float dw=fbm2(q*.14+2.3)-.5;float lane=arms(r+1.0+.03*r+dw*3.2,th+dw*.30,w*.48)*smoothstep(uR0*.8,uR0*1.7,r);lane*=smoothstep(.26,.82,rid2(q*.36+1.7));float side=p.x>=.0?1.:-1.;float bd=(p.y-side*(1.25+abs(p.x)*.05))/.55;float barLane=.48*exp(-bd*bd)*smoothstep(.8,2.4,abs(p.x))*exp(-p.x*p.x/70.);float dust=clamp(lane*.95+barLane*.85+(fine-.5)*.22,.0,1.);col*=1.-dust*.80;float edge=1.-smoothstep(38.,60.,r);col*=uIntensity*edge;${ADD_END}`;

/** Dark absorption dust planes: domain-warped patchy ridged filaments inside the arms + bar lanes. */
export const ABSORPTION_DUST_FRAG = /* glsl */ `varying vec2 vPos;uniform float uOpacity;uniform float uB;uniform float uR0;${TONE_MAP_CHUNK}${NOISE2}${ARM_FN}void main(){vec2 p=vPos;float r=length(p);float th=atan(p.y,p.x+1e-6);float sw=th-log(max(r,uR0*.6)/uR0)/uB;vec2 q=vec2(cos(sw),sin(sw))*r;float w=1.6+.07*r;float dw=fbm2(q*.14+2.3)-.5;float lanes=arms(r+.95+.03*r+dw*3.8,th+dw*.34,w*.56)*smoothstep(uR0*.75,uR0*1.5,r);float wisps=smoothstep(.28,.84,rid2(q*.42+1.7))*smoothstep(.22,.72,fbm2(q*.24-4.1));float side=p.x>=.0?1.:-1.;float bd=(p.y-side*(1.25+abs(p.x)*.05))/.52;float bar=.58*exp(-bd*bd)*smoothstep(.8,2.4,abs(p.x))*exp(-p.x*p.x/64.);float dens=clamp((lanes*1.55+bar*.95)*wisps,.0,.80);dens*=1.-smoothstep(22.,42.,r);if(dens<.004)discard;vec3 col=vec3(.003,.002,.009)*(.6+1.4*rid2(q*.7+3.));gl_FragColor=vec4(applyLowTierOutput(col),dens*uOpacity);}`;

/** One-off bake of a static field (bake.ts), and the cheap materials that sample the result. */
export const BAKE_VERT = /* glsl */ `varying vec2 vPos;varying vec2 vUv;uniform float uHalf;void main(){vUv=uv;vPos=position.xy*uHalf;gl_Position=vec4(position.xy,0.,1.);}`;
export const GLOW_BAKED_FRAG = /* glsl */ `varying vec2 vUv;uniform sampler2D uField;uniform float uIntensity;${TONE_MAP_CHUNK}void main(){vec3 col=texture2D(uField,vUv).rgb*uIntensity;${ADD_END}`;
export const OBLIQUE_BAKED_FRAG = /* glsl */ `varying vec2 vUv;uniform sampler2D uField;uniform float uIntensity;${TONE_MAP_CHUNK}void main(){vec3 col=min(texture2D(uField,vUv).rgb*uIntensity,vec3(0.09));${ADD_END}`;
export const ABSORPTION_BAKED_FRAG = /* glsl */ `varying vec2 vUv;uniform sampler2D uField;uniform float uOpacity;${TONE_MAP_CHUNK}void main(){vec4 f=texture2D(uField,vUv);if(f.a<.004)discard;gl_FragColor=vec4(applyLowTierOutput(f.rgb),f.a*uOpacity);}`;

/** A camera-facing glow for the bulge — the brightest, most bloomed part of the image. */
export const CORE_VERT = /* glsl */ `varying vec2 vUv;void main(){vUv=uv*2.-1.;vec4 mv=modelViewMatrix*vec4(.0,.0,.0,1.);vec2 scale=vec2(length(modelMatrix[0].xyz),length(modelMatrix[1].xyz));mv.xy+=position.xy*scale;gl_Position=projectionMatrix*mv;}`;

export const CORE_FRAG = /* glsl */ `varying vec2 vUv;uniform float uIntensity;uniform float uTime;${TONE_MAP_CHUNK}${NOISE2}void main(){float r=length(vUv);float edge=1.-smoothstep(.76,1.,r);if(edge<=.0)discard;float ang=atan(vUv.y,vUv.x+1e-6);float twist=ang-2.5*log(max(r,.04))+uTime*.22;vec2 q=vec2(cos(twist),sin(twist))*r;float n=fbm2(q*3.4+uTime*.03);float fil=rid2(q*4.8+vec2(n*1.9,n*1.3));float spiral=.5+.5*sin(ang*2.+5.6*log(max(r,.04))-uTime*.42+n*2.8);float threads=pow(max(spiral,.0),2.4);float glow=exp(-r*r*16.)*.82+exp(-r*7.2)*.11;vec3 gold=vec3(1.,.70,.34);vec3 violet=vec3(.34,.22,.78);vec3 col=mix(violet,gold,clamp(.22+.68*fil*threads+.42*(1.-r),.0,1.));col*=glow*(.45+.88*fil*threads)*(1.+.28*n);float dark=smoothstep(.48,.88,.5+.5*sin(ang*3.-4.8*log(max(r,.04))+uTime*.28))*(1.-smoothstep(.07,.52,r));col*=1.-dark*.72;col=min(col*uIntensity*edge,vec3(0.92));${ADD_END}`;

/** Background galaxies: tiny inclined discs on random planes. */
export const FAR_GALAXY_FRAG = /* glsl */ `varying vec2 vUv;uniform vec3 uColor;${TONE_MAP_CHUNK}void main(){vec2 p=vUv*2.-1.;float r=length(p);float a=exp(-r*r*6.)*.9+exp(-r*r*60.)*1.2;float al=a*(1.-smoothstep(.85,1.,r))*.6;vec3 col=uColor*al;${ADD_END}`;

/** Hero stars: 4-point optical diffraction spikes + airy core, per-sprite rotated. */
export const HERO_STAR_FRAG = /* glsl */ `${PVS}${TONE_MAP_CHUNK}void main(){vec2 p=gl_PointCoord*2.-1.;float r2=dot(p,p);if(r2>1.)discard;float a=vSeed*6.2831853;float c=cos(a),s=sin(a);vec2 q=mat2(c,-s,s,c)*p;float airy=exp(-r2*11.)*1.1+exp(-r2*2.)*.16;float fade=1.-smoothstep(.72,1.,sqrt(r2));float sx=exp(-abs(q.x)*3.4)*exp(-q.y*q.y*210.);float sy=exp(-abs(q.y)*3.4)*exp(-q.x*q.x*210.);float spikes=(sx+sy)*fade;vec3 col=vColor*(airy+spikes*.62)*vAlpha;${ADD_END}`;

/** Tilted deep-indigo / royal-violet volumetric nebula sheets, low HDR (<= 0.09 linear). */
export const OBLIQUE_NEBULA_FRAG = /* glsl */ `varying vec2 vUv;uniform float uIntensity;uniform float uSeed;${TONE_MAP_CHUNK}${NOISE2}void main(){vec2 p=vUv*2.-1.;float edge=1.-smoothstep(.35,.98,length(p));if(edge<=.001)discard;float a=uSeed*6.2831853;float c=cos(a),s=sin(a);vec2 q=mat2(c,-s,s,c)*p;float warp=fbm2(q*1.55+vec2(3.1,7.7));float billow=fbm2(q*2.15+warp*1.5+vec2(9.2,1.3));float fine=fbm2(q*4.4-billow*1.1+vec2(2.2,5.1));float dens=smoothstep(.25,.78,billow)*(.55+.45*fine);vec3 indigo=vec3(.011,.007,.051);vec3 violet=vec3(.048,.025,.194);vec3 mint=vec3(.09,.42,.31);vec3 col=mix(indigo,violet,smoothstep(.28,.78,billow*.8+fine*.3));float ion=smoothstep(.62,.92,fine*billow)*.08;col=mix(col,mint,ion);col*=dens*edge*uIntensity;
#ifndef BAKE
col=min(col,vec3(0.09));
#endif
${ADD_END}`;

/** Foreground camera-wrapped parallax motes. */
export const MOTE_VERT = /* glsl */ `attribute float aSize;attribute float aBright;attribute float aSeed;uniform float uScale;uniform float uPixelRatio;uniform float uMaxSize;uniform float uTime;uniform float uFade;uniform vec3 uCamPos;uniform float uBoxSize;${PV}void main(){float halfBox=.5*uBoxSize;vec3 driftPos=position+vec3(uTime*1.35,uTime*.42,-uTime*.92);vec3 off=mod(driftPos-uCamPos+halfBox,uBoxSize)-halfBox;vec3 wp=uCamPos+off;vec4 mv=viewMatrix*vec4(wp,1.);float dist=max(-mv.z,.001);float px=aSize*uScale/dist;float alpha=aBright;float minPx=1.4*uPixelRatio;if(px<minPx){alpha*=px/minPx;px=minPx;}px=min(px,uMaxSize*uPixelRatio);alpha*=smoothstep(1.2,6.5,dist);float edge=max(abs(off.x),max(abs(off.y),abs(off.z)));alpha*=1.-smoothstep(halfBox*.82,halfBox,edge);alpha*=.72+.28*sin(uTime*(.6+aSeed*1.4)+aSeed*40.);vColor=color;vAlpha=alpha*uFade;gl_Position=projectionMatrix*mv;gl_PointSize=px;}`;

export const MOTE_FRAG = /* glsl */ `${PV}${TONE_MAP_CHUNK}void main(){vec2 p=gl_PointCoord*2.-1.;float r2=dot(p,p);if(r2>1.)discard;float a=exp(-r2*3.6)*(1.-r2);vec3 col=vColor*a*vAlpha;${ADD_END}`;

/** Rare shooting star: tapered streak, warm pearl-gold head fading to a pale periwinkle tail. */
export const SHOOTING_STAR_FRAG = /* glsl */ `varying vec2 vUv;uniform float uProgress;uniform float uOpacity;${TONE_MAP_CHUNK}void main(){vec2 p=vUv;float hp=.28+.64*clamp(uProgress,.0,1.);float tail=smoothstep(.0,hp*.85,p.x)*(1.-smoothstep(hp-.04,hp+.06,p.x));float taper=mix(.06,.34,clamp(p.x/hp,.0,1.));float y=p.y-.5;float y1=y/taper;float y2=y/.42;float line=exp(-y1*y1*3.5);float glow=exp(-y2*y2*3.)*.22;vec2 hv=vec2((p.x-hp)*3.,y*4.6);float head=exp(-dot(hv,hv)*6.);vec3 tailC=vec3(.60,.70,1.);vec3 headC=vec3(1.,.86,.64);vec3 col=mix(tailC,headC,clamp(p.x/hp,.0,1.))*(line+glow)*tail;col+=headC*head*1.4;col*=uOpacity*(.82+.18*sin(uProgress*6.2831853));${ADD_END}`;

/** Periodic distant comet: icy-pearl/gold coma + long curving wispy cyan-periwinkle ion tail. */
export const COMET_VERT = UV_VERT;

export const COMET_FRAG = /* glsl */ `varying vec2 vUv;uniform float uProgress;uniform float uOpacity;uniform float uTime;${TONE_MAP_CHUNK}${NOISE2}void main(){vec2 p=vUv;float hp=.14+.72*clamp(uProgress,.0,1.);float hy=.5+.06*sin(hp*4.+.4);float behind=hp-p.x;float ty=.5+.06*sin(p.x*4.+.4)+.03*sin(p.x*16.-uTime*.9);vec2 hd=vec2((p.x-hp)*18.,(p.y-hy)*4.6);float head=exp(-dot(hd,hd)*2.8);float width=mix(.032,.15,clamp(behind/.48,.0,1.));float dy=(p.y-ty)/width;float line=exp(-dy*dy*2.6);float tail=smoothstep(.0,.015,behind)*(1.-smoothstep(.05,.46,behind));float wisp=.58+.62*fbm2(vec2(p.x*18.-uTime*.4,p.y*7.+3.1));float edge=smoothstep(.0,.12,p.x)*(1.-smoothstep(.88,1.,p.x))*smoothstep(.0,.18,p.y)*(1.-smoothstep(.82,1.,p.y));vec3 headC=mix(vec3(.76,.94,1.),vec3(1.,.88,.66),clamp(1.-length(hd)*.8,.0,1.));vec3 tailC=mix(vec3(.30,.88,.64),vec3(.42,.56,1.),clamp(behind*2.4,.0,1.));vec3 col=tailC*tail*line*wisp*.26+headC*head*.72;col=min(col*edge*uOpacity,vec3(0.42));${ADD_END}`;
