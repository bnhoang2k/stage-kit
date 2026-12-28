// The storm `?look=real` flies through: from the first drops over the roofs to the culvert. How hard it rains at a time, the sky
// and air it brings, the water it leaves on roofs and setts, the drops that splash there and what runs off the eave. Everything is a function
// of the take's clock and the place. Every number is by eye.
import type * as T from "three";
import { LANDING, LANDING_AT, STREET_LEVEL } from "./houses.js";
import type { LookUniforms } from "./look.js";
import { ease } from "./paper.js";
import { LANE_X, WATER_Y } from "./route.js";

type V = [number, number, number];
/** The cloud comes over (0 clear, 1 all grey), and the rain a little after it. */
export const stormAt = (t: number): number => 0.42 + 0.58 * ease(t, 8.8, 11.4);
export const rainAt = (t: number): number => ease(t, 10.2, 11.2);

export const STORM = {
  /** The grey light: from high up, weak, no edge to its shadow. */
  key: { to: [-0.35, 0.9, 0.25] as V, color: 0xb9c9e2, i: 1.5 },
  fill: 0.62,
  haze: { even: 0.021, ground: 0.07, fall: 1.1, col: [0.088, 0.108, 0.134] as V, sun: [0.13, 0.15, 0.175] as V },
  grade: { pivot: 0.12, contrast: 1.28, sat: 1.1, gain: 1.35 },
  mute: [0.85, 0.72] as [number, number],
  cool: [0.93, 0.98, 1.07] as V,
  /** How many windows' lamps are up, and the street lamps' light. */
  lit: 1,
  /** The share of the kit lane's baked light that is left. */
  baked: 0.42,
  street: [0.62, 0.3, 0.105] as V,
  air: [0.05, 0.024, 0.0085] as V,
  lamps: 1.5,
  /** The rain: drops, strength, streak length (units), fall speed, brightness over the haze. */
  rain: { n: 3000, alpha: 1, len: 0.17, speed: 4.6, lift: 6 },
  /** What the wet mirrors: the sky low down and overhead. */
  low: [0.2, 0.235, 0.285] as V,
  high: [0.07, 0.085, 0.11] as V,
} as const;

const v3 = (a: readonly number[]): string => `vec3(${a.map((q) => q.toFixed(4)).join(",")})`;

/** GLSL for look.ts realSurface. uLkWet: [how wet, the clock, -, -]. */
export const WET_DECL = /* glsl */ `
float wtH(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec3 wtD(vec2 x){vec2 i=floor(x),f=fract(x);vec2 u=f*f*(3.-2.*f),du=6.*f*(1.-f);float a=wtH(i),b=wtH(i+vec2(1.,0.)),c=wtH(i+vec2(0.,1.)),d=wtH(i+vec2(1.,1.));
  return vec3(a+(b-a)*u.x+(c-a)*u.y+(a-b-c+d)*u.x*u.y,du*(vec2(b-a,c-a)+(a-b-c+d)*u.yx));}
// Rings where drops land on standing water: their slope.
vec2 wtRings(vec2 q,float cell,float rate,float s){vec2 g=q/cell,c0=floor(g);vec2 G=vec2(0.);
  for(int a=0;a<2;a++)for(int b=0;b<2;b++){vec2 c=c0+vec2(float(a),float(b))-step(fract(g),vec2(.5));float h=wtH(c+s);float tt=fract(uLkWet.y*rate*(.7+.6*h)+h*7.);
    vec2 v=g-c-.3-.4*vec2(wtH(c+s+1.7),wtH(c+s+4.1));float r=max(length(v),1e-3),d=r-tt*.6;G+=exp(-d*d/.004)*(1.-tt)*(1.-tt)*d*-30.*v/r;}
  return G;}
vec3 wtSky(vec3 R){float e=max(R.y,0.);vec3 c=mix(${v3(STORM.low)},${v3(STORM.high)},pow(e,.55));
  // The cloud is thin in places: the wet shines there.
  float b=wtD(R.xz/(e+.3)*1.15+vec2(3.3,1.7)).x*.7+wtD(R.xz/(e+.3)*2.7+5.).x*.3;return c*(.34+.95*smoothstep(.45,.9,b));}
`;
/** Before the lights: the film of water on what faces up; the stone under it darkens. */
export const WET_BEGIN = /* glsl */ `
float wtF=0.,wtUp=0.;vec3 wtN=vec3(0.,1.,0.);
if(uLkOn>.5&&uLkWet.x>0.){vec3 wn=normalize((vec4(normal,0.)*viewMatrix).xyz);vec3 gn=normalize(cross(dFdx(vLkW),dFdy(vLkW)));if(dot(gn,cameraPosition-vLkW)<0.)gn=-gn;
  wtUp=smoothstep(.3,.6,gn.y);float px=length(fwidth(vLkW));float sl=length(gn.xz);
  material.diffuseColor*=mix(1.,.72,uLkWet.x);
  if(wtUp>0.){vec2 g2=vec2(0.);float film;
    if(sl>.2){
      // A slope: it runs down in threads that wander, with small waves going down them.
      vec2 dn=gn.xz/sl,ac=vec2(-dn.y,dn.x);float u=dot(vLkW.xz,ac),v=-vLkW.y/sl;
      vec3 a=wtD(vec2(u*17.+1.2*wtD(vec2(u*5.,v*3.)).x,v*1.6-uLkWet.y*1.1));vec3 b=wtD(vec2(u*46.,v*17.-uLkWet.y*8.));
      float fd=1.-smoothstep(.002,.013,px);float thr=smoothstep(.45,.8,a.x);
      vec2 s=vec2(a.y*.07+b.y*.05*thr,b.z*.10*thr)*fd;g2=ac*s.x+dn*s.y;film=.55+.45*thr;
    }else{
      // Level ground: pools in the low places, a thin film between, rings on both.
      float lo=wtD(vLkW.xz*1.7).x*.6+wtD(vLkW.xz*4.3+7.).x*.4;film=.4+.6*smoothstep(.4,.62,lo);float fd=1.-smoothstep(.002,.012,px);
      g2=fd*(.10*wtRings(vLkW.xz,.07,2.2,0.)+.06*wtRings(vLkW.xz+3.,.04,3.1,9.)+.03*wtD(vLkW.xz*30.+uLkWet.y*2.).yz);
    }
    wtF=wtUp*film*uLkWet.x;wtN=normalize(mix(wn,gn,max((sl>.2?.78:.3+.5*film),.92*smoothstep(.003,.011,px)))+vec3(g2.x,0.,g2.y));
    material.diffuseColor*=mix(1.,mix(.5,.3,step(vLkW.y,-8.)),wtF);material.roughness=mix(material.roughness,.22,wtF);}}
`;
/** After the lights: the sky and the lamps in the film. */
export const WET_END = /* glsl */ `
if(wtF>0.){vec3 V=normalize(cameraPosition-vLkW);vec3 R=reflect(-V,wtN);float nv=max(dot(wtN,V),0.);float F=.025+.975*pow(1.-nv,4.5)*mix(1.,.5,smoothstep(.2,.4,length(wtN.xz))*step(-7.,vLkW.y));
  // Down in a street the walls hide the low sky.
  float deepIn=1.-smoothstep(-8.6,-5.5,vLkW.y);float open=mix(1.,.6*smoothstep(.45,.95,abs(R.y)),deepIn*.93);
  R.y=abs(R.y);vec3 c=wtSky(R)*open;
  vec2 rh=normalize(R.xz+1e-5);
  if(uLkLmC.x>0.){vec4 lm=texture2D(uLkLm,(vLkW.xz-uLkLmR.xy)*uLkLmR.zw);vec3 to=vec3(lm.x,uLkLmC.w+lmY(vLkW.xz+lm.xy)-vLkW.y,lm.y);float d2=dot(to,to);vec3 L=to/sqrt(d2+1e-4);
    float ca=dot(rh,normalize(L.xz+1e-5));c+=uLkLmC.rgb*lm.z*(16.*exp(-(1.-ca)/.02-pow(R.y-L.y,2.)/.05)/(.5+d2)+.5*lm.w);}
  for(int i=0;i<3;i++){vec3 d=uLkLamp[i].xyz-vLkW;float l=length(d);d/=l;c+=uLkLampC*uLkLampK*3.*exp(-(1.-dot(rh,normalize(d.xz+1e-5)))/.012-pow(R.y-d.y,2.)/.05)/(.3+l*l);}
  reflectedLight.indirectSpecular+=c*F*wtF*1.6;}
`;

/** The bulbs strung over the lane's end (lifeplan.ts festoon): [height, z], and the lane's half they span, [from x, to x]. */
const BULBS = { at: [[-7.98, -33.62], [-7.72, -32.2], [-7.55, -30.85], [-7.5, -29.4]], x: [-4.1, -1.65], col: [1, 0.56, 0.2] as V, k: 30 };
/**
 * GLSL for the lane's water (look.ts): what a ring tilted toward the bulbs shows of them. The mirror picture is smeared along the view, which
 * wipes so small a light out of a ring seen from above; so the reflected ray itself is followed up to each string.
 */
export const BULB_GLINT = /* glsl */ `vec3 bulbGlint(vec3 p,vec3 R,vec3 v){if(R.y<.05)return vec3(0.);float g=0.;
${BULBS.at.map(([y, z]) => `  {float t=(${y!.toFixed(2)}-p.y)/R.y;vec2 h=p.xz+R.xz*t;float d=h.y-(${z!.toFixed(2)});float b=.5+.5*cos(h.x*42.);g+=(exp(-d*d/.007)*(.3+.7*b*b)+.035*exp(-d*d/.1))*smoothstep(${BULBS.x[0]!.toFixed(2)},${(BULBS.x[0]! + 0.2).toFixed(2)},h.x)*smoothstep(${BULBS.x[1]!.toFixed(2)},${(BULBS.x[1]! - 0.2).toFixed(2)},h.x);}`).join("\n")}
  return ${v3(BULBS.col)}*g*${BULBS.k.toFixed(1)}*mix(.12,1.,smoothstep(.3,.75,v.y));}
`;

/** The drops where they strike: on the landing's slates, the setts and the gutter's water; and the water that falls from the landing's eave. */
export function stormDrops(THREE: typeof T, u: LookUniforms): { mesh: T.Mesh; at(camera: T.Camera, time: number, k: number): void } {
  const kinds = [900, 700, 260, 420]; // slates, setts, water, eave
  const n = kinds.reduce((a, b) => a + b, 0);
  const seed = new Float32Array(n * 16);
  const corner = new Float32Array(n * 8);
  const idx = new Uint32Array(n * 6);
  const h = (i: number, k: number): number => {
    const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
    return x - Math.floor(x);
  };
  let i = 0;
  kinds.forEach((count, kind) => {
    for (let c = 0; c < count; c++, i++) {
      for (let q = 0; q < 4; q++) {
        seed.set([h(i, 1), h(i, 2), h(i, 3), kind], (i * 4 + q) * 4);
        corner.set([q & 1 ? 1 : -1, q & 2 ? 1 : -1], (i * 4 + q) * 2);
      }
      idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3], i * 6);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 12), 3));
  g.setAttribute("aS", new THREE.BufferAttribute(seed, 4));
  g.setAttribute("aQ", new THREE.BufferAttribute(corner, 2));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  const own = { uD: { value: new THREE.Vector4() }, uAhead: { value: new THREE.Vector3() } };
  const [ax, ay, az] = LANDING_AT;
  const m = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { ...u, ...own },
    vertexShader: /* glsl */ `
uniform vec4 uD;uniform vec3 uAhead;uniform sampler2D uLkLm;uniform vec4 uLkLmR;uniform vec4 uLkLmC;attribute vec4 aS;attribute vec2 aQ;varying vec2 vQ;varying float vA;varying vec3 vC;
float hh(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float wr(float v,float mid,float size){return mid+mod(v*size-mid+.5*size,size)-.5*size;}
void main(){
  float kind=aS.w,life=kind>2.5?.62:.16;float ph=uD.x/life+aS.z*13.;float turn=floor(ph),f=fract(ph);
  vec2 r=vec2(hh(vec2(aS.x*91.,turn)),hh(vec2(aS.y*83.,turn+3.)));vec3 p,up=vec3(0.,1.,0.);float s=.0016,a=.55;vec2 stretch=vec2(1.);
  if(kind<.5){p.x=wr(r.x,uAhead.x,2.2);p.z=wr(r.y,uAhead.z,2.2);float e=${(LANDING.half + LANDING.over).toFixed(3)};float d=abs(p.x-${ax.toFixed(3)});
    p.y=${(ay + LANDING.rise).toFixed(3)}-d*${(LANDING.rise / LANDING.half).toFixed(4)}+${(LANDING.thick * 1.17).toFixed(4)};if(d>e||abs(p.z-(${az.toFixed(3)}))>${(LANDING.depth / 2 + LANDING.over).toFixed(3)})a=0.;}
  else if(kind<1.5){p.x=wr(r.x,uAhead.x,2.6);p.z=wr(r.y,uAhead.z,2.6);p.y=${(STREET_LEVEL + 0.004).toFixed(3)};if(abs(p.x-(${LANE_X.toFixed(3)}))<.37||cameraPosition.y>-5.)a=0.;}
  else if(kind<2.5){p.x=${LANE_X.toFixed(3)}+(r.x-.5)*.68;p.z=wr(r.y,uAhead.z,2.4);p.y=${(WATER_Y + 0.004).toFixed(3)};if(cameraPosition.y>-6.5||p.z<-33.9)a=0.;a*=.45;}
  else{
    // Off the eave: each thread of the slates' runoff lets go at its own place, again and again.
    float th=floor(aS.x*46.)/46.;p.x=${(ax - LANDING.half - LANDING.over).toFixed(3)}-.012-.03*f;p.z=${az.toFixed(3)}+(th-.5)*${(LANDING.depth + 2 * LANDING.over).toFixed(3)}+.01*(r.y-.5);
    p.y=${(ay - LANDING.over * (LANDING.rise / LANDING.half) + LANDING.thick - 0.03).toFixed(3)}-(.25*f+2.4*f*f)*life;s=.0021;stretch=vec2(1.,3.+12.*f);a=.6*(1.-f);}
  // A splash: a small crown thrown up, gone in a fifth of a second.
  if(kind<2.5){float th=6.2832*aS.y;p+=up*(.03*(1.-pow(2.*f-1.,2.))*(.4+aS.x))+vec3(cos(th),0.,sin(th))*.016*f;a*=(1.-f)*(kind<.5?.8:1.);stretch=vec2(1.,2.6-1.6*f);}
  vec4 v=viewMatrix*vec4(p,1.);float z=-v.z;if(z<.08||a<=0.){gl_Position=vec4(2.,2.,2.,1.);vA=0.;return;}
  vec4 lm=texture2D(uLkLm,(p.xz-uLkLmR.xy)*uLkLmR.zw);
  vC=${v3(STORM.low)}*.9*mix(.4,1.,smoothstep(-8.,-5.,p.y))+uLkLmC.rgb*lm.a*1.2;float w=max(s,.0009*z);
  vec3 dy=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz);v.xy+=(normalize(vec2(-dy.y,dy.x)+1e-5)*aQ.x+dy.xy*aQ.y*stretch.y)*w;
  gl_Position=projectionMatrix*v;vQ=aQ;vA=a*uD.y*min(1.,s/w)*exp(-.12*z);}`,
    fragmentShader: /* glsl */ `
varying vec2 vQ;varying float vA;varying vec3 vC;
uniform vec4 uLkGrade;uniform vec3 uLkGain;
void main(){float a=vA*pow(max(0.,1.-dot(vQ,vQ)),.8);if(a<.004)discard;vec3 c=vC*uLkGain;gl_FragColor=vec4(c,a);}`,
  });
  m.blending = THREE.CustomBlending;
  m.blendSrc = THREE.SrcAlphaFactor;
  m.blendDst = THREE.OneMinusSrcAlphaFactor;
  m.blendSrcAlpha = THREE.ZeroFactor;
  m.blendDstAlpha = THREE.OneFactor;
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  const d = new THREE.Vector3();
  return {
    mesh,
    at(camera, time, k) {
      camera.getWorldDirection(d);
      own.uAhead.value.copy(camera.position).addScaledVector(d, 1.1);
      own.uD.value.set(time, k, 0, 0);
      mesh.visible = k > 0;
    },
  };
}
