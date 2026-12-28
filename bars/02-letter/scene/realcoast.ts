// The coast's sky and water under `?look=real` (coast.ts, kitcoast.ts). With no such look nothing here runs.
//
// The sky: the day's colours as before, with a broken sheet of cloud that the sun lights from its own side, and long bars low down.
// One GLSL function draws it (SKY_GLSL), and the water reads the same function along its mirrored rays, so the cloud over the horizon
// and the cloud in the water are one cloud.
//
// The water: one surface from the culvert's outlet to the horizon. The take had two, a brook that faded out over a sea, and the join
// showed as a hard step. Here one ring-shaped mesh follows the camera (fine under it, coarse far off) and one shader works out the
// height, the ripples, the depth over the bed and the light. Ripples come in lengths from a wrist to a hand; one that is smaller than a
// pixel stops tilting the picture and widens the glare instead, so the water is smooth far off and never shimmers. Things that stand
// at the water (the boat, the banks, the cottage) come from a mirror pass (coastlook.ts brookMirror) whose picture is clear where only
// sky is, so the sky in the water is always worked out and never runs out at the picture's edge.
// Every number is by eye. The water is a pure function of the take's clock and the camera.
import type * as T from "three";
import { BROOK, LEVEL_GLSL, REAL_FOOT, brookSwell, realAfloat } from "./water.js";
import { LANE_X, OUTLET, PIPE_R, SEA_Y, lateLetter } from "./route.js";
import type { CoastLight } from "./coast.js";
import type { BrookMirrorU } from "./coastlook.js";

type V = [number, number, number];
const f = (v: number): string => (Number.isInteger(v) ? v.toFixed(1) : v.toFixed(5));

/** The real look's day: the sun is already on the sea's side as the boat comes out, so the arch and the boat are lit; then a gold evening ahead over
 * the sea, and a rose and blue dusk at the door. */
export const REAL_DAY: readonly CoastLight[] = [
  { zen: 0x4a6f9c, hor: 0xd8c39a, glow: 0x9a5c26, sun: [-0.5, 0.25, -0.75], sunCol: 0xffc684, sunI: 4.6, sky: 0xa9bfdc, ground: 0x3a3a28, hemiI: 1.0, fog: 0xc9b896, near: 22, far: 230, lamps: 0 },
  { zen: 0x2a4a72, hor: 0xb47a4c, glow: 0xe86c22, sun: [-0.28, 0.085, -1], sunCol: 0xffb170, sunI: 2.9, sky: 0xb0a6b0, ground: 0x3a2c22, hemiI: 0.7, fog: 0x9c7458, near: 26, far: 230, lamps: 0.6 },
  { zen: 0x16233f, hor: 0x8a5560, glow: 0x8a3a1c, sun: [-0.3, -0.035, -1], sunCol: 0xffa070, sunI: 0.1, sky: 0x66789e, ground: 0x1c1a1e, hemiI: 0.8, fog: 0x4a4258, near: 24, far: 190, lamps: 2.4 },
];

/** How much livelier the real look's water is than HEIGHT_GLSL and WATER_GLSL alone: the swell, the ripples, the wake. */
const LIVELY = { swell: 1.5, ripple: 1.9, lee: 1.15, wake: 2.2, reach: 0.4 } as const;
/** The water's shader with that in it. */
const lively = (g: string): string =>
  g
    .replace("\nreturn h;}", `\ng*=${LIVELY.swell};{vec2 d=(q-uSurge.xy)*vec2(.28,1.);float e=uSurge.z*exp(-dot(d,d)/uSurge.w);h=h*${LIVELY.swell}+e;g-=2.*d*vec2(.28,1.)/uSurge.w*e;}return h;}`)
    .replace("float rcSwell(", "uniform vec4 uSurge;\nfloat rcSwell(")
    .replace("float l=1.05,amp=.03;", `float l=1.05,amp=${(0.03 * LIVELY.ripple).toFixed(4)};`)
    .replace("float wind=mix(.32,1.,rough)", `float wind=mix(${LIVELY.lee},1.,rough)`)
    .replace("(.16*e*sn*", `(${(0.16 * LIVELY.wake).toFixed(3)}*e*sn*`)
    .replace("float sn=sin((bh+.5*cc)*24.);", "float sn=sin((bh+.5*cc)*13.)*(1.-smoothstep(.01,.04,pf));")
    .replace("float w=.03+.06*bh;", "float w=.05+.09*bh;")
    .replace("*exp(-bh*.8);float sn", `*exp(-bh*${LIVELY.reach});float sn`)
    .replace("G+=uRb.w*.05*smoothstep(1.1,2.3,m)", "G+=uRb.w*.05*(.4+.9*rcN(q*9.+uT))*smoothstep(1.1,2.3,m)");

const NOISE = /* glsl */ `
float rcH(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float rcN(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(rcH(i),rcH(i+vec2(1.,0.)),f.x),mix(rcH(i+vec2(0.,1.)),rcH(i+vec2(1.,1.)),f.x),f.y);}
`;
/** The sky along d. `soft` 0 to 1: how blurred the cloud is (rough water). Uniforms: the dome's own (coast.ts sky), the haze, the sun. */
const SKY_GLSL = /* glsl */ `
float rcCloud(vec2 q,int n){float a=.5,s=0.;mat2 r=mat2(.8,.6,-.6,.8);for(int i=0;i<n;i++){s+=a*rcN(q);q=r*q*2.03+17.1;a*=.5;}return s/(1.-pow(.5,float(n)));}
vec3 rcSky(vec3 d,float soft,float sunOn,int oct){
  float e=d.y,up=max(e,0.);
  float s=max(dot(d,uD),0.);vec2 az=normalize(d.xz+1e-5),sz=normalize(uD.xz+1e-5);float side=.5+.5*dot(az,sz);
  // A low sun warms its own side only: away from it the horizon goes to a cool mauve and the blue comes further down.
  float ev=1.-smoothstep(.12,.32,uD.y);float cool=ev*(1.-pow(side,16.));vec3 uh=mix(uH,mix(uZ*2.1,uH,.2),.9*cool);vec3 hh=mix(uHz,uh,.8*cool);
  vec3 c=mix(uh,uZ,1.-exp(-up*mix(4.6,9.,ev)));
  float hz=exp(-up*11.);c=mix(c,hh,.4*hz);
  // The glow lies along the horizon under the sun, wider than it is high.
  c+=uG*(pow(s,9.)*.3+pow(s,48.)*.7)*smoothstep(-.2,.05,e+.1);
  c+=uG*.3*pow(side,5.)*exp(-up*7.5);
  // The cloud sheet: a plane overhead, so its pieces crowd together toward the horizon; and long bars low down.
  float k=1./(up+.13);vec2 q=d.xz*k;q=vec2(q.x*.62+uCl.x,q.y*1.05+uCl.y);
  float w=rcCloud(q*.8+3.1,3);float n=rcCloud(q*1.55+vec2(w*1.3,w*.5),oct);
  float big=smoothstep(.3,.68,rcCloud(q*.3+9.7,2));
  float cut=mix(.54,.38,big);float den=smoothstep(cut,cut+.26+.2*soft,n);
  vec2 ls=sz*.34;float n2=rcCloud((q+ls)*1.55+vec2(w*1.3,w*.5),max(oct-2,2));float lit=clamp(.5+(n-n2)*2.8,0.,1.);
  float bar=rcCloud(vec2(atan(d.x,-d.z)*3.2+uCl.x*.4,up*26.),4);float low=smoothstep(.5,.72,bar)*smoothstep(.015,.05,up)*(1.-smoothstep(.12,.24,up));
  float sunny=.35+.65*pow(side,2.);
  vec3 shade=mix(uZ,uH,.3)*.62+uHz*.05;vec3 gold=uSC*.034*(1.-.5*cool)+uG*1.2*sunny*(1.-.45*cool)+uh*.55;
  float sun=smoothstep(-.05,.12,uD.y);
  vec3 cc=mix(shade,gold,mix(.2,1.,lit)*mix(.75,1.,sunny));cc*=mix(.82,1.08,1.-den*.5);
  // Lit from below once the sun is at the horizon: the thin edges burn.
  cc+=uG*(1.-den)*den*3.2*pow(side,3.)*(1.-.6*sun);
  c=mix(c,cc,den*uCl.z*smoothstep(.02,.16,up));
  c=mix(c,mix(shade*.95,gold,.3+.4*pow(side,6.)),low*.55*uCl.z);
  float mie=mix(.012,.0045,ev)*pow(s,8.)+mix(.026,.016,ev)*pow(s,64.);c+=uSC*uSunK*mie*(.35+.65*hz)*(1.-.35*den);
  c=mix(c,hh,1.-smoothstep(-.03,.004,e));
  if(sunOn>0.){float th=acos(clamp(dot(d,uD),-1.,1.))/.0145;float disc=1.-smoothstep(.86,1.14,th);float limb=1.-.4*(1.-sqrt(max(1.-min(th*th,1.),0.)));
    float o=max(th-1.,0.);float halo=.16*exp(-o/.7)+.03*exp(-o/5.);c+=sunOn*uSC*uSunK*(disc*limb+halo*(1.-disc))*smoothstep(-.012,.004,e)*(1.-.7*max(den*uCl.z*smoothstep(.02,.16,up),low*.5));}
  return c;}
`;
type SkyU = { uZ: { value: unknown }; uH: { value: unknown }; uG: { value: unknown }; uD: { value: unknown }; uHz: { value: unknown }; uSC: { value: T.Color }; uSunK: { value: number }; uCl: { value: T.Vector4 } };
const SKY_DECL = "uniform vec3 uZ;uniform vec3 uH;uniform vec3 uG;uniform vec3 uD;uniform vec3 uHz;uniform vec3 uSC;uniform float uSunK;uniform vec4 uCl;";

export type RealSky = { update(camera: T.Object3D, disc: T.Mesh, time: number): void; u: SkyU; mesh: T.Mesh };
/** Puts the real sky on the code's dome, sharing its colours (the day's, set by coast.ts at()). `haze`: the coast's fog colour. */
export function realSky(THREE: typeof T, dome: T.Mesh, haze: T.Color): RealSky {
  const old = (dome.material as T.ShaderMaterial).uniforms;
  const u = { uZ: old["uZ"]!, uH: old["uH"]!, uG: old["uG"]!, uD: old["uD"]!, uHz: { value: haze }, uSC: { value: new THREE.Color() }, uSunK: { value: 0 }, uCl: { value: new THREE.Vector4(0, 0, 0.9, 0) } };
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: u,
    vertexShader: "varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }",
    fragmentShader: SKY_DECL + "varying vec3 vW;" + NOISE + SKY_GLSL + "void main(){ vec3 c=rcSky(normalize(vW-cameraPosition),0.,1.,6); gl_FragColor = vec4(c, 1.0); }",
  });
  m.name = "RealSky";
  dome.material = m;
  return {
    u,
    mesh: dome,
    update(camera, disc, time) {
      dome.position.copy(camera.position);
      u.uSC.value.copy((disc.material as T.MeshBasicMaterial).color);
      const y = (u.uD.value as T.Vector3).y;
      u.uSunK.value = disc.visible ? Math.min(Math.max((y + 0.06) / 0.05, 0), 1) : 0;
      u.uCl.value.set(1.7 + time * 0.006, 0.4 - time * 0.011, 0.9, 0);
      disc.visible = false;
    },
  };
}

/** The real sea's swells, as coded.ts WAVES but a third as high: the letter and the camera are that much smaller. */
export const REAL_WAVES: readonly [number, number, number, number, number][] = [
  [0.026, 8.5, 0.12, 1, 0],
  [0.014, 4.7, -0.45, 1, 1.7],
  [0.008, 2.3, 0.6, 1, 4.1],
  [0.0045, 1.35, -0.9, 0.45, 2.3],
];
const terms = REAL_WAVES.map(([a, l, dx, dz, ph]) => {
  const d = Math.hypot(dx, dz);
  const k = (2 * Math.PI) / l;
  return { a, k, l, dx: dx / d, dz: dz / d, w: Math.sqrt(22.7 * k), ph };
});
export function realSeaHeight(x: number, z: number, t: number): number {
  let h = 0;
  for (const q of terms) h += q.a * Math.sin((q.dx * x + q.dz * z) * q.k - q.w * t + q.ph);
  return h * LIVELY.swell;
}
/** The letter on the real swell: as coast.ts onSwell, with these waves; it tips with the water under its own length. */
export function onRealSwell(p: T.Vector3, q: T.Quaternion, time: number, k: number, THREE: typeof T): number {
  if (k <= 0) return 0;
  const h = realSeaHeight(p.x, p.z, time);
  const e = 0.12;
  const dx = (realSeaHeight(p.x + e, p.z, time) - realSeaHeight(p.x - e, p.z, time)) / (2 * e);
  const dz = (realSeaHeight(p.x, p.z + e, time) - realSeaHeight(p.x, p.z - e, time)) / (2 * e);
  p.y += h * k;
  q.premultiply(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-dx * k, 1, -dz * k).normalize()));
  return h * k;
}

/** How far up the culvert this water runs (units past the outlet), and where the lane's own water has given way to it (fadePipeWater). */
const IN_PIPE = { to: 4.4, fade: [0.7, 3.3] as const };
/** Lets the lane's water go toward the culvert's outlet, so the coast's one water shows there from inside to out with no line between:
 * the town's picture keeps its share in alpha (take.ts layer). */
export function fadePipeWater(THREE: typeof T, m: T.Material): void {
  const base = m.onBeforeCompile;
  const key = m.customProgramCacheKey();
  m.blending = THREE.NoBlending;
  m.onBeforeCompile = (s, r) => {
    base.call(m, s, r);
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying float vRfZ;").replace("#include <fog_vertex>", "vRfZ=(modelMatrix*vec4(transformed,1.)).z;\n#include <fog_vertex>");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vRfZ;").replace("#include <dithering_fragment>", `#include <dithering_fragment>\ngl_FragColor.a=smoothstep(${f(OUTLET[2] + IN_PIPE.fade[0])},${f(OUTLET[2] + IN_PIPE.fade[1])},vRfZ);`);
  };
  m.customProgramCacheKey = () => key + "|realfade";
  m.needsUpdate = true;
}

/** The water's height and slope at a place: the tongue out of the outlet (water.ts brookLift) and the swell where the brook takes it. */
const HEIGHT_GLSL = /* glsl */ `
${LEVEL_GLSL}
float rcSwell(vec2 q,float t,float px,out vec2 g){float h=0.,s,k;g=vec2(0.);
${terms.map((q) => `k=1.-smoothstep(.2,.5,px/${f(q.l)});s=dot(vec2(${f(q.dx)},${f(q.dz)}),q)*${f(q.k)}-${f(q.w)}*t+${f(q.ph)};h+=k*${f(q.a)}*sin(s);g+=k*${f(q.a * q.k)}*cos(s)*vec2(${f(q.dx)},${f(q.dz)});`).join("\n")}
return h;}
float rcSea(float z){return 1.-smoothstep(${f(BROOK.sea[1])},${f(BROOK.sea[0])},z);}
float rcTongue(vec2 q){float dz=${f(OUTLET[2])}-q.y;if(dz>3.)return 0.;if(dz<=0.)return aqLevel(q.y)-(${f(SEA_Y)});float w=.42+.9*smoothstep(0.,2.5,dz);float d=(q.x-(${f(LANE_X)}))/w;return (aqLevel(q.y)-(${f(SEA_Y)}))*exp(-d*d);}
`;

const WATER_GLSL = /* glsl */ `
uniform float uT;uniform vec4 uRb;uniform vec4 uRbF;uniform vec4 uRbS;uniform vec3 uAmbW;uniform vec3 uSunW;uniform vec4 uGk;
uniform sampler2D uKbH;uniform vec4 uKbHR;uniform sampler2D uKbRefl;uniform mat4 uKbReflM;uniform vec4 uKbReflK;varying vec3 vRW;
// Value noise with its slope.
vec3 rcD(vec2 x){vec2 i=floor(x),f=fract(x);vec2 u=f*f*f*(f*(f*6.-15.)+10.),du=30.*f*f*(f*(f-2.)+1.);
  float a=rcH(i),b=rcH(i+vec2(1.,0.)),c=rcH(i+vec2(0.,1.)),d=rcH(i+vec2(1.,1.));
  return vec3(a+(b-a)*u.x+(c-a)*u.y+(a-b-c+d)*u.x*u.y,du*(vec2(b-a,c-a)+(a-b-c+d)*u.yx));}
// One length of ripple at q: two sheets that cross, so no line of crests runs on.
vec2 rcRip(vec2 q,float l,vec2 v,float st){vec2 a=vec2(q.x*st,q.y)/l-v*uT/l;mat2 r=mat2(.83,.56,-.56,.83);vec2 b=r*vec2(q.x*st,q.y)/(l*.83)+v.yx*uT*.8/l+5.3;
  vec2 ga=rcD(a).yz,gb=rcD(b).yz*r;return .5*(ga+gb)*vec2(st,1.);}
float rcBed(vec2 q){if(q.y>${f(OUTLET[2])})return -11.1;vec2 uv=(q-uKbHR.xy)*uKbHR.zw;if(uv.x<0.||uv.y<0.||uv.x>1.||uv.y>1.)return -11.4-.1*max(-85.-q.y,0.);return texture2D(uKbH,uv).r;}
float rcSun(){
#if defined(USE_SHADOWMAP)&&NUM_DIR_LIGHT_SHADOWS>0
DirectionalLightShadow ks=directionalLightShadows[0];return getShadow(directionalShadowMap[0],ks.shadowMapSize,ks.shadowIntensity,ks.shadowBias,ks.shadowRadius,vDirectionalShadowCoord[0]);
#else
return 1.;
#endif
}
// Things in the water: the mirror pass's picture at p, moved by the ripples' tilt; its alpha is 0 where only sky is.
// Where the water stands over the mirror's own level (the tongue out of the arch) the picture is read along the ray instead.
vec4 rcMirror(vec3 p,vec2 G,float sg,float keep){vec3 v=p-cameraPosition;p+=vec3(v.x,-v.y,v.z)/max(length(v),1e-3)*6.*smoothstep(.02,.07,p.y-uKbReflK.y)*step(p.z,-38.);vec4 c=uKbReflM*vec4(p,1.);vec2 uv0=c.xy/c.w;float sh=uKbReflK.x*keep;
  vec2 uv=uv0+G*vec2(1.,-1.)*sh;float s=(.0012+sg*.16)*keep;vec4 a=vec4(0.);float ws=0.;
  for(int i=-4;i<=4;i++){float k=float(i)/4.;float w=exp(-2.2*k*k);vec2 u=clamp(uv+vec2(.18*s*sin(float(i)*2.3),k*s),.001,.999);a+=texture2D(uKbRefl,u)*w;ws+=w;}
  return a/ws;}
vec3 rcWater(vec3 p){
  vec2 q=p.xz;vec3 V=cameraPosition-p;float L=length(V);V/=L;
  vec2 fx=dFdx(q),fy=dFdy(q);float px=max(length(fx),length(fy)),pn=min(length(fx),length(fy));float pf=mix(pn,px,.45);
  float sea=rcSea(q.y);float dz=max(${f(OUTLET[2])}-q.y,0.);float off=abs(q.x-(${f(LANE_X)}));
  // Inside the culvert: how far in, and how much of the outlet's light is left.
  float inP=max(q.y-(${f(OUTLET[2])}),0.);float day=mix(1.,.45,smoothstep(0.,.5,inP))*exp(-inP*.9);
  float bed=rcBed(q);float depth=max(p.y-bed,0.);
  // The wind comes over the sea; the brook lies in its banks' lee, and gusts leave darker, rougher lanes on both.
  float gust=smoothstep(.3,.75,rcN(q*vec2(.22,.5)+vec2(uT*.12,uT*.3))*.65+rcN(q*vec2(.7,1.6)-uT*.2)*.35);
  // The wind finds the water slowly past the banks: no line across it where the sea begins.
  float rough=1.-smoothstep(-86.,-63.,q.y);rough*=rough*(1.5-.5*rough);float wind=mix(.32,1.,rough)*mix(.55,1.25,gust);float mouth=smoothstep(-66.,-71.,q.y)*(1.-smoothstep(-76.,-82.,q.y));
  float foot=exp(-dz*1.1)*exp(-pow((q.x-(${f(LANE_X)}))/(.45+.4*dz),2.));
  float calm=smoothstep(0.,.1,depth);
  vec2 G=vec2(0.),sw;rcSwell(q,uT,pf,sw);G+=sw*sea;float lost=0.;
  vec2 flow=vec2(0.,-1.)*mix(mix(1.7,.75,smoothstep(0.,8.,dz)),.25,sea);
  float l=1.05,amp=.03;
  for(int i=0;i<7;i++){float a=amp*wind*(i<2?mix(.45,2.4,rough):mix(1.,3.,rough))*(1.+2.6*foot+.5*mouth)*mix(.35,1.,calm);float k=1.-smoothstep(.22,.6,pf/l);
    if(k>.002)G+=a*k*rcRip(q-flow*uT*.55,l,vec2(.18,.42)*sqrt(l)*1.1,mix(.8,1.15,sea));
    lost+=a*a*(1.-k*k)*1.1;l*=.56;amp*=.93;}
  // The boat: rings it rocks out, and a narrow wake.
  float con=0.,men=0.;
  if(uRb.w>0.){vec2 d=q-uRb.xy;float a=dot(d,uRbS.xy),c=d.x*uRbS.y-d.y*uRbS.x;float m=length(vec2(c/uRbF.x,a/uRbF.y));float r=max(length(d),1e-4);float K=uRbF.z;
    float far=exp(-max(m-1.,0.)*.55);
    G+=uRb.w*.05*smoothstep(1.1,2.3,m)*far*cos(m*7.5-uT*6.5+.6*sin(atan(d.y,d.x)*3.))*d/r*(1.-smoothstep(.2,.7,pf/(uRbF.x*.8)));
    float bh=-a/K-.1;if(bh>0.){float cc=abs(c)/K;float arm=cc-bh*.34-.1;float w=.03+.06*bh;float e=exp(-arm*arm/(w*w))*exp(-bh*.8);float sn=sin((bh+.5*cc)*24.);
      G+=uRb.w*uRbS.z*smoothstep(0.,.25,bh)*(.16*e*sn*normalize(vec2(sign(c)*uRbS.y-uRbS.x*.4,-sign(c)*uRbS.x-uRbS.y*.4))+.05*exp(-cc*cc/(.01+.04*bh))*exp(-bh*1.4)*cos(bh*30.)*uRbS.xy);}
    con=uRb.w*(1.-smoothstep(.95,1.4,m));men=uRb.w*exp(-pow((m-1.08)/.09,2.));}
  vec3 n=normalize(vec3(-G.x,1.,-G.y));float sg=sqrt(lost+.00015);
  float nv=max(dot(n,V),.0);float grz=max(V.y,.0);
  // Seen low, the facets that face the eye are the ones that show: the mirrored ray climbs with the roughness it has lost.
  vec3 R=reflect(-V,normalize(n+V*max(.02-dot(n,V),0.)));R.y=abs(R.y)+sg*1.15*(1.-smoothstep(.1,.6,grz));R=normalize(R);
  float F=.02+.98*pow(1.-max(nv,grz*.5),5.*exp(-2.69*sg))/(1.+22.7*pow(sg,1.5));
  vec3 env=rcSky(R,clamp(sg*5.,0.,1.),0.,4);
  env*=mix(vec3(1.),vec3(.5,.68,.8),rough); // seen low, the near side of each wave hides the bright one behind it
  float keep=smoothstep(0.,.05,depth);
  vec4 mir=vec4(0.);if(uKbReflK.w>.5)mir=rcMirror(p,G,sg,keep);
  env=mix(env,mir.rgb/max(mir.a,.02),clamp(mir.a,0.,1.));
  // From inside, a ray sees the day only if it leaves by the arch; else the wet wall, lit as far as the light reaches in.
  if(inP>0.){float to=inP/max(-R.z,1e-3);vec2 a=p.xy+R.xy*to-vec2(${f(LANE_X)},${f(OUTLET[1])});float w=.02+.5*sg*min(to,3.);
    float hole=(1.-smoothstep(${f(PIPE_R - 0.05)}-w,${f(PIPE_R - 0.05)}+w,length(a)))*step(R.z,-1e-3);
    float hit=max(inP-.6/max(length(R.xy),.12),0.);vec3 pw=uH*.05*exp(-hit*1.1);env=mix(pw,env,hole);}
  float sun=mix(1.,rcSun(),1.-smoothstep(20.,30.,L))*(1.-smoothstep(0.,.2,inP));
  vec3 Lt=(uAmbW+uSunW*max(uD.y,0.)*sun*.3183)*day;
  // Under the surface: silt and stones where it is shallow, then the water's own colour.
  float pb=smoothstep(.45,.62,rcN(q*5.))*.6+smoothstep(.5,.66,rcN(q*13.+3.))*.5;
  vec3 bc=mix(vec3(.17,.135,.09),vec3(.075,.07,.06),clamp(pb,0.,1.))*(.7+.6*rcN(q*31.));bc=mix(bc,vec3(.33,.28,.2)*(.85+.3*rcN(q*40.)),sea*.7);
  float path=depth*(1.+1./max(sqrt(1.-(1.-grz*grz)*.56),.3));vec3 tr=exp(-mix(vec3(3.4,3.,3.8),vec3(2.4,1.5,1.7),sea)*path);
  vec3 deep=mix(vec3(.028,.03,.02),vec3(.012,.034,.042),sea);
  // Light through the back of a small wave.
  deep*=1.+.9*sea*max(dot(G,normalize(V.xz+1e-4)),0.)*4.;
  vec3 body=(bc*tr+deep*(1.-tr))*Lt;
  vec3 col=body*(1.-F)+env*F;
  // The sun on it: the facets that face half way between the sun and the eye. Those smaller than a pixel are drawn as sparks.
  vec3 H=normalize(uD+V);float nh=max(dot(n,H),1e-3);float s2=max(sg*sg*.55,.00045)+.0004+.007*rough;float t2=(1.-nh*nh)/(nh*nh);
  float fh=.02+.98*pow(1.-max(dot(V,H),0.),5.);
  vec2 sq=q/max(pf*2.6,.012);float sp=rcH(floor(sq)+floor(uT*7.+rcH(floor(sq))*7.));float spark=mix(1.,smoothstep(.55,1.,sp)*3.4,clamp(sg*9.,0.,.85));
  float gl=exp(-t2/s2)/(3.14159*s2*nh*nh*nh*nh)*fh/(4.*max(nv,.09)*1.);
  col+=uSunW*sun*min(gl*spark*mix(.16,.42,rough)*max(uD.y+.03,0.)*uGk.x,mix(3.2,5.,sea))*smoothstep(-.03,.02,uD.y);
  // The water's edge: a dark wet film, then a thin broken line of light where it curls to the land.
  float ed=depth+.012*(rcN(q*9.+uT*.4)-.5);col*=mix(.62,1.,smoothstep(0.,.05,ed));
  col+=env*.35*exp(-pow((ed-.012)/.007,2.))*smoothstep(.35,.7,rcN(q*4.+uT*.3));
  // A little foam where the brook meets the swell over its bar, and at the outlet.
  float fm=rcN(q*vec2(9.,16.)+vec2(0.,uT*1.2))*rcN(q*vec2(23.,31.)-vec2(uT*.5,-uT*1.7));
  float bar=mouth*smoothstep(.55,.2,depth)*smoothstep(.012,.03,p.y-(${f(SEA_Y)}))+foot*.8;
  col=mix(col,vec3(.62)*Lt*1.4,.55*clamp(bar,0.,1.)*smoothstep(.32,.52,fm)*(1.-smoothstep(.1,.3,pf)));
  // Where the hull meets it: the dark line under the paper, and the water's lip lifted to it.
  col*=1.-.6*con;col+=env*.16*men*smoothstep(.3,.7,rcN(q*60.+uT));
  float far=1.-exp(-pow(L/95.,2.));col=mix(col,uHz,far*mix(.5,.3,sea));
  return col;}
`;

export type RealWater = { mesh: T.Mesh; update(camera: T.PerspectiveCamera, t: number, time: number, k: number, day: { sun: T.Color; amb: T.Color }): void };
/** The one water. `height`: the coast's height map (kitcoast.ts skyMap), its bed. `sky`: the dome's uniforms. */
export function realWater(THREE: typeof T, height: { tex: T.Texture; rect: T.Vector4 }, mirror: BrookMirrorU, sky: SkyU): RealWater {
  const across = 220;
  const rings = 170;
  const R0 = 0.02;
  const R1 = 134;
  const pos = new Float32Array((rings + 1) * across * 3);
  for (let j = 0; j <= rings; j++)
    for (let i = 0; i < across; i++) {
      const r = R0 * Math.pow(R1 / R0, j / rings);
      const a = (i / across) * Math.PI * 2;
      pos.set([Math.sin(a) * r, 0, Math.cos(a) * r], (j * across + i) * 3);
    }
  const idx: number[] = [];
  for (let j = 0; j < rings; j++)
    for (let i = 0; i < across; i++) {
      const [a, b] = [j * across + i, j * across + ((i + 1) % across)];
      idx.push(a, a + across, b, b, a + across, b + across);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setIndex(idx);
  const u = {
    uT: { value: 0 },
    uRb: { value: new THREE.Vector4() },
    uRbF: { value: new THREE.Vector4() },
    uRbS: { value: new THREE.Vector4() },
    uAmbW: { value: new THREE.Color() },
    uSunW: { value: new THREE.Color() },
    /** The crew's wave that sets the boat on the step: its place, height and width. */
    uSurge: { value: new THREE.Vector4(0, 0, 0, 1) },
    uGk: { value: new THREE.Vector4(1, 0, 0, 0) },
    uKbH: { value: height.tex },
    uKbHR: { value: height.rect },
  };
  const m = new THREE.MeshStandardMaterial({ color: 0x050708, roughness: 0.2 });
  m.name = "RealWater";
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u, mirror, sky);
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vRW;uniform float uT;" + lively(HEIGHT_GLSL))
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n{vec4 w=modelMatrix*vec4(transformed,1.);vec2 g;float r=length(position.xz)*.045;transformed.y+=rcSwell(w.xz,uT,r,g)*rcSea(w.z)+rcTongue(w.xz);vRW=(modelMatrix*vec4(transformed,1.)).xyz;}");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\n" + SKY_DECL)
      .replace("void main() {", NOISE + SKY_GLSL + lively(HEIGHT_GLSL + WATER_GLSL) + `void main() {\nif(uKbReflK.z>.5||(vRW.z>${f(OUTLET[2])}&&(vRW.z>${f(OUTLET[2] + IN_PIPE.to)}||abs(vRW.x-(${f(LANE_X)}))>${f(PIPE_R)})))discard;`)
      .replace("#include <opaque_fragment>", "outgoingLight=rcWater(vRW);\n#include <opaque_fragment>");
  };
  m.customProgramCacheKey = () => "bar02|realwater";
  const mesh = new THREE.Mesh(g, m);
  mesh.name = "realcoast:water";
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  return {
    mesh,
    update(camera, t, time, k, day) {
      mesh.position.set(camera.position.x, SEA_Y, camera.position.z);
      u.uT.value = time;
      const l = lateLetter(t, true);
      const a = lateLetter(t - 0.05).p;
      const b = lateLetter(t + 0.05).p;
      const w = realAfloat(t, l.p[0], l.p[1], l.p[2], k);
      const boat = l.fold.form === "boat" ? l.fold.k : 0;
      u.uRb.value.set(l.p[0], l.p[2], 0, l.p[2] < OUTLET[2] + 4 ? w.on : 0);
      u.uRbF.value.set((REAL_FOOT[0] + (REAL_FOOT[2] - REAL_FOOT[0]) * boat) * k, (REAL_FOOT[1] + (REAL_FOOT[3] - REAL_FOOT[1]) * boat) * k, k, 0);
      u.uRbS.value.set(Math.sin(l.r[1]), Math.cos(l.r[1]), Math.min(Math.hypot(b[0] - a[0], b[2] - a[2]) / 0.1 / 3, 1), 0);
      u.uSurge.value.set(4.9, l.p[2] - 0.1, t > 35 && t < 36.8 ? Math.max(lateLetter(Math.min(t, 35.85)).p[1] - SEA_Y, 0) * (1 - Math.max(0, Math.min((t - 35.85) / 0.8, 1))) : 0, 0.9);
      u.uAmbW.value.copy(day.amb);
      u.uSunW.value.copy(day.sun);
    },
  };
}
/** How much of the real swell the letter rides at road time t, at z. */
export const realSwellShare = (t: number, z: number): number => brookSwell(z) * realAfloat(t, 0, 0, z, 0.3).on;
export type { V };
