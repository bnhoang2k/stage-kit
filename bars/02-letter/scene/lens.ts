// The lens of `?look=real`: one set of passes over what a side has drawn, inside that side's own render, for every place of the take.
// Depth of field with the focus on the letter, motion blur from the camera's and the letter's own moves, light shafts through the shadow
// map, contact darkening, halation, and a little softness and colour fringing toward the frame's edges. Bloom, tone, grain and vignette
// are the stage's finishing pass, not this.
//
// It keeps nothing from earlier frames: the shutter's blur is worked out from where the camera and the letter are half a shutter before and
// after this moment (both are functions of the take's clock), so a frame is the same picture forward, backward or sought.
//
// Use: draw a place into `a` (and the place behind its opening into `b`), then `draw(target, shot)`.
// What the lens does at a moment is LENS below: aperture, focus and shutter as smooth curves of the take's time. Every number is by eye.
import type * as T from "three";
import type { StageContext, Target } from "../../../src/index.js";
import { curve } from "./route.js";
import { LAMP_GLSL } from "./night.js";

/**
 * The lens over the take: [t, aperture, focus, shutter, contact].
 * `aperture`: the blur disc's radius for a point infinitely far, as a share of the frame's height (0: everything sharp).
 * `focus`: the focus distance as a share of the distance to the letter (1: on the letter; more: behind it).
 * `shutter`: how long it is open, seconds. A quarter turn of film's or less (1/96): at a half turn the culvert's bricks and the brook's banks
 * were streaks.
 * `contact`: the contact darkening's reach, in units (a metre is 0.21 in the town, 2.3 in the rooms and on the coast).
 */
export const LENS: number[][] = [
  [0, 0.009, 1, 1 / 100, 0.16],
  [2.4, 0.009, 1, 1 / 100, 0.16],
  [4.2, 0.0075, 1.05, 1 / 100, 0.16],
  [5.4, 0.0027, 1.15, 1 / 120, 0.14],
  [7.4, 0.0027, 1.1, 1 / 120, 0.12],
  [8.6, 0.0045, 1, 1 / 150, 0.12],
  [9.8, 0.0027, 1.05, 1 / 120, 0.12],
  [12.6, 0.003, 1, 1 / 150, 0.1],
  [13.8, 0.0065, 1, 1 / 180, 0.06],
  [15.6, 0.0055, 1, 1 / 150, 0.06],
  [16.6, 0.0035, 1, 1 / 150, 0.08],
  [17.8, 0.0045, 1, 1 / 150, 0.06],
  [20, 0.0042, 1.02, 1 / 120, 0.06],
  [22.4, 0.006, 1, 1 / 100, 0.06],
  [24.6, 0.0055, 1.05, 1 / 100, 0.08],
  [26, 0.0055, 1.05, 1 / 100, 0.2],
  [30, 0.0045, 1.1, 1 / 120, 0.3],
  [31.8, 0.004, 1.1, 1 / 200, 0.3],
  [34, 0.005, 1.05, 1 / 180, 0.3],
  [36.6, 0.0075, 1, 1 / 100, 0.2],
  [39.5, 0.0085, 1, 1 / 100, 0.16],
  [43, 0.009, 1, 1 / 100, 0.16],
  [46, 0.009, 1, 1 / 100, 0.16],
];
/**
 * The lens's own grade, for the places whose surfaces carry none (the coast, the doorstep): [t, exposure, contrast, saturation, split].
 * `split`: how far the shade goes to blue and the light to amber. The rooms and the towns stand at no change: 1, 1, 1, 0.
 */
export const GRADE: number[][] = [
  [23.6, 1, 1, 1, 0],
  [25.4, 1.05, 1.13, 1.1, 0.6],
  [27.5, 1.12, 1.16, 1.12, 0.7],
  [29.5, 1.08, 1.22, 1.1, 1],
  [32, 1.0, 1.25, 1.1, 1],
  [34.6, 1.3, 1.15, 1.08, 0.9],
  [36.2, 2.1, 1.1, 1.05, 0.7],
  [37.8, 2.3, 1.1, 1.05, 0.6],
  [39.8, 1, 1, 1, 0],
];
/** The grade at t: straight from key to key, eased, so it never overshoots and is exactly nothing outside its keys. */
export function gradeAt(t: number): [number, number, number, number] {
  const n = GRADE.length;
  if (t <= GRADE[0]![0]! || t >= GRADE[n - 1]![0]!) return [1, 1, 1, 0];
  let i = 0;
  while (t > GRADE[i + 1]![0]!) i++;
  const [a, b] = [GRADE[i]!, GRADE[i + 1]!];
  const x = (t - a[0]!) / (b[0]! - a[0]!);
  const k = x * x * (3 - 2 * x);
  return [1, 2, 3, 4].map((j) => a[j]! + (b[j]! - a[j]!) * k) as [number, number, number, number];
}
export type LensAt = { aperture: number; focus: number; shutter: number; contact: number };
export function lensAt(t: number): LensAt {
  const c = curve(LENS, t);
  return { aperture: Math.max(c[0]!, 0), focus: Math.max(c[1]!, 0.05), shutter: Math.max(c[2]!, 0), contact: Math.max(c[3]!, 0.001) };
}

/** The light that shafts through a place's air: its shadow map, and how thick the air is. */
export type Air = {
  light: T.DirectionalLight;
  /** The scattered light's colour and strength, per unit of air. */
  col: readonly [number, number, number];
  /** How much of it is low down: the ground's height, and how fast it thins with height (units). */
  ground: number;
  fall: number;
  /** How far along the ray it is gathered, units. */
  far: number;
  /** How strongly it scatters forward (0 even, toward 1 only near the light). */
  g: number;
  /** The street lamps' light in the air (night.ts lampMap), when the place has them. */
  lamps?: { map: T.Texture; rect: T.Vector4; y: number; col: readonly [number, number, number] };
};

/** What one draw of the lens needs. */
export type Shot = {
  t: number;
  camera: T.PerspectiveCamera;
  letter: T.Group;
  /** How `a` and `b` join: `a` alone; `b` through `a`'s openings (`over`: `a` is premultiplied, as the room is); or night and dawn either side of a line. */
  join: "one" | "through" | "over" | "wipe";
  /** The camera's near and far for `b`, when they differ. */
  behind?: T.PerspectiveCamera;
  line?: T.Vector4;
  /** `wipe`: how far the dawn has come over the sheet, 0 (all night) to 1 (all dawn), so its first and last frames meet the shots beside them. */
  meet?: number;
  /** How bright `b` is shown (an eye used to the dark sees daylight through an opening as white). */
  open?: number;
  air?: Air;
  /** How much of the contact darkening is used (0 to 1). */
  contactK?: number;
};

const VERT = "varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }";

// Joins the places: colour, and the distance along the camera's axis in alpha.
const JOIN = /* glsl */ `
varying vec2 vUv;uniform sampler2D uA;uniform sampler2D uB;uniform highp sampler2D uDA;uniform highp sampler2D uDB;
uniform vec4 uNF;uniform int uMode;uniform vec4 uLine;uniform float uOpen;uniform float uMeet;
float lin(float d,vec2 nf){return nf.x*nf.y/(nf.y-d*(nf.y-nf.x));}
void main(){ivec2 p=ivec2(gl_FragCoord.xy);vec4 a=texelFetch(uA,p,0);float za=lin(texelFetch(uDA,p,0).r,uNF.xy);
  if(uMode==0){gl_FragColor=vec4(a.rgb*uOpen,za);return;}
  vec4 b=texelFetch(uB,p,0);float zb=lin(texelFetch(uDB,p,0).r,uNF.zw);b.rgb*=uOpen;
  if(uMode==3){vec2 d=uLine.xy-uLine.zw,q=vUv-uLine.zw;float s=d.x*q.y-d.y*q.x;vec4 c=s>0.?vec4(b.rgb,zb):vec4(a.rgb,za);
    // The sheet itself is one sheet: where both pictures show it (the same depth, a hand from the lens), dawn and night meet in a slow
    // gradient across its fold, not at a cut.
    float one=(1.-smoothstep(.002,.006,abs(za-zb)))*(1.-smoothstep(1.1,1.4,za));float g=smoothstep(-.34,.34,s/max(length(d),1e-4)+uMeet);
    gl_FragColor=mix(c,vec4(mix(a.rgb,b.rgb,g),c.a),one);return;}
  float k=uMode==1?a.a:1.;gl_FragColor=vec4(a.rgb*k+b.rgb*(1.-a.a),a.a>.5?za:zb);}`;

// The camera's rays, and a still pattern that breaks up banding.
const RAY = /* glsl */ `
varying vec2 vUv;uniform sampler2D uS;uniform vec3 uC;uniform vec3 uF;uniform vec3 uR;uniform vec3 uU;uniform vec2 uPx;
vec3 ray(vec2 uv){return uF+(uv.x*2.-1.)*uR+(uv.y*2.-1.)*uU;}
float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
`;

// The letter keeps an eighth of its own blur: more doubled its writing.
// Half size: how far each point moves across the frame while the shutter is open (xy, in uv), its distance (z), and its blur disc (w: pixels
// of the half-size picture; less than 0 in front of the focus).
const MOVE = /* glsl */ `${RAY}
uniform mat4 uP0;uniform mat4 uP1;uniform mat4 uLi;uniform mat4 uL0;uniform mat4 uL1;uniform vec3 uLa;uniform vec3 uLb;uniform vec4 uDof;
void main(){ivec2 p=ivec2(gl_FragCoord.xy)*2;
  // The nearest of the four: what is behind an edge then holds none of its colour.
  float z=min(min(texelFetch(uS,p,0).a,texelFetch(uS,p+ivec2(1,1),0).a),min(texelFetch(uS,p+ivec2(1,0),0).a,texelFetch(uS,p+ivec2(0,1),0).a));
  vec3 w=uC+ray(vUv)*z;vec3 l=(uLi*vec4(w,1.)).xyz;vec3 w0=w,w1=w;float own=1.;
  if(all(greaterThan(l,uLa))&&all(lessThan(l,uLb))){w0=(uL0*vec4(l,1.)).xyz;w1=(uL1*vec4(l,1.)).xyz;own=.12;}
  vec4 a=uP0*vec4(w0,1.),b=uP1*vec4(w1,1.);vec2 v=a.w>1e-4&&b.w>1e-4?.5*(b.xy/b.w-a.xy/a.w):vec2(0.);
  float asp=uPx.y/uPx.x;vec2 vh=v*vec2(asp,1.);float m=length(vh);v*=own*min(1.,.02/max(m,1e-6));
  float c=uDof.x*(1.-uDof.y/max(z,1e-3));gl_FragColor=vec4(v,z,clamp(c,-uDof.z,uDof.z)/(2.*uPx.y));}`;

// Half size: the picture, blurred along its own motion. A point in front smears by its own motion only, so a still letter keeps its edge
// against a town that streams past.
const SMEAR = /* glsl */ `${RAY}
uniform sampler2D uM;
void main(){vec4 m=texture2D(uM,vUv);vec3 c=texture2D(uS,vUv).rgb;vec2 px=m.xy/(uPx*2.);float n=length(px);
  if(n<.7){gl_FragColor=vec4(c,m.w);return;}
  vec3 s=c;float ws=1.;float j=ign(gl_FragCoord.xy)-.5;
  for(int i=0;i<14;i++){float k=(float(i)+.5+.8*j)/14.-.5;vec2 uv=vUv+m.xy*k;if(uv.x<0.||uv.y<0.||uv.x>1.||uv.y>1.)continue;
    vec4 q=texture2D(uM,uv);float d=abs(k)*n;float own=length(q.xy/(uPx*2.))*.5;
    float w=q.z>m.z*.97?1.:clamp(own-d+1.,0.,1.);s+=min(texture2D(uS,uv).rgb,vec3(60.))*w;ws+=w;}
  gl_FragColor=vec4(s/ws,m.w);}`;

// One sixteenth: the largest blur disc in front of the focus near each place (what may spill over its neighbours).
const SPILL = /* glsl */ `
varying vec2 vUv;uniform sampler2D uS;uniform vec2 uPx;
void main(){float m=0.;for(int j=0;j<4;j++)for(int i=0;i<4;i++)m=max(m,-texture2D(uS,vUv+(vec2(float(i),float(j))-1.5)*uPx*2.).a);gl_FragColor=vec4(m);}`;

// Half size: the blur discs, gathered over a golden-angle spiral. A sample counts where its own disc reaches this point; one behind the
// focus reaches no farther than this point's own disc, so a sharp edge does not take light from the blur behind it.
const DISC = /* glsl */ `${RAY}
uniform sampler2D uN;
void main(){vec4 c=texture2D(uS,vUv);float cc=abs(c.a);float sp=0.;
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++)sp=max(sp,texture2D(uN,vUv+vec2(float(i),float(j))*uPx*8.).r);
  float R=max(cc,sp);if(R<.6){gl_FragColor=vec4(c.rgb,0.);return;}
  vec3 s=c.rgb;float tot=1.,near=0.;float a0=ign(gl_FragCoord.xy)*6.2832;
  const int N=54;for(int i=0;i<N;i++){float r=sqrt((float(i)+.5)/float(N))*R;float a=a0+float(i)*2.39996323;
    vec4 q=texture2D(uS,vUv+r*vec2(cos(a),sin(a))*uPx);float qc=abs(q.a);if(q.a>c.a)qc=min(qc,cc*1.5);
    float m=smoothstep(r-.75,r+.75,qc);s+=mix(s/tot,q.rgb,m);tot+=1.;if(q.a<c.a-.5&&q.a<0.)near+=m;}
  gl_FragColor=vec4(s/tot,clamp(max(smoothstep(.35,1.1,cc),2.5*near/float(N)),0.,1.));}`;

// Half size: the light in the air between the lens and each point (rgb), and how closed in the point is (a: 1 open).
const AIR = /* glsl */ `${RAY}
#include <packing>
uniform highp sampler2D uSh;uniform mat4 uShM;uniform vec3 uSun;uniform vec3 uAirC;uniform vec4 uAirK;uniform float uAirOn;uniform vec4 uOcc;
uniform sampler2D uLm;uniform vec4 uLmR;uniform vec4 uLmC;
${LAMP_GLSL}
float zAt(vec2 uv){return texelFetch(uS,ivec2(clamp(uv,0.,.9999)/uPx),0).a;}
void main(){float z=zAt(vUv);vec3 rd=ray(vUv);float len=length(rd);vec3 v=rd/len;float j=ign(gl_FragCoord.xy);vec3 L=vec3(0.);
  if(uAirOn>.5){float D=min(z*len,uAirK.z);const int N=22;float ph=max(dot(v,uSun),0.);float g=uAirK.w;
    float hg=(1.-g*g)/pow(1.+g*g-2.*g*dot(v,uSun),1.5)*.25;float lit=0.;vec3 lm=vec3(0.);
    // Steps grow with distance, so near shafts keep their edges.
    float s0=0.;for(int i=0;i<N;i++){float k=(float(i)+1.)/float(N);float s1=D*k*k;float s=mix(s0,s1,j);float ds=s1-s0;s0=s1;vec3 p=uC+v*s;
      float den=exp(-max(p.y-uAirK.x,0.)/uAirK.y);
      vec4 q=uShM*vec4(p,1.);vec3 c=q.xyz/q.w;float sh=1.;
      if(c.x>0.&&c.x<1.&&c.y>0.&&c.y<1.&&c.z<1.)sh=step(c.z,unpackRGBAToDepth(texture2D(uSh,c.xy)));
      lit+=sh*den*ds;
      if(uLmC.w>-100.){vec2 u=(p.xz-uLmR.xy)*uLmR.zw;if(u.x>0.&&u.x<1.&&u.y>0.&&u.y<1.){vec4 t=texture2D(uLm,u);
        float dy=p.y-uLmC.w-lmY(p.xz);lm+=ds*t.a*exp(-abs(dy)/(dy>0.?.9:.5));}}}
    L=uAirC*lit*hg+uLmC.rgb*lm;}
  float ao=1.;
  if(uOcc.y>0.&&z<uOcc.z){vec2 h=vec2(uPx.x,0.),k=vec2(0.,uPx.y);vec3 P=uC+rd*z;
    float zl=zAt(vUv-2.*h),zr=zAt(vUv+2.*h),zd=zAt(vUv-2.*k),zu=zAt(vUv+2.*k);
    vec3 dx=abs(zl-z)<abs(zr-z)?P-(uC+ray(vUv-2.*h)*zl):uC+ray(vUv+2.*h)*zr-P;vec3 dy=abs(zd-z)<abs(zu-z)?P-(uC+ray(vUv-2.*k)*zd):uC+ray(vUv+2.*k)*zu-P;
    vec3 n=normalize(cross(dx,dy));if(dot(n,v)>0.)n=-n;float r=uOcc.x;float rp=min(r/z/(2.*length(uU)),.12);float o=0.;float asp=uPx.x/uPx.y;
    const int M=14;for(int i=0;i<M;i++){float a=j*6.2832+float(i)*2.39996323;float q=(float(i)+.5)/float(M);vec2 uv=vUv+vec2(cos(a)*asp,sin(a))*rp*q;
      vec3 d=uC+ray(uv)*zAt(uv)-P;float dd=dot(d,d);float f=max(1.-dd/(r*r),0.);o+=f*max(dot(d,n)-.0022*z,0.)/(sqrt(dd)+1e-5);}
    ao=mix(1.,pow(clamp(1.-2.1*o/float(M),0.,1.),1.4),uOcc.y*(1.-smoothstep(.45*uOcc.z,uOcc.z,z)));}
  gl_FragColor=vec4(L,ao);}`;

// Half size: that, smoothed over the pattern's cell, across one surface only.
const CALM = /* glsl */ `${RAY}
uniform sampler2D uQ;
void main(){float z=texture2D(uS,vUv).a;vec4 s=vec4(0.);float ws=0.;
  for(int j=-2;j<=2;j++)for(int i=-2;i<=2;i++){vec2 uv=vUv+vec2(float(i),float(j))*uPx*2.;float q=texture2D(uS,uv).a;
    float w=1./(1.+60.*abs(q-z)/z);vec4 a=texture2D(uQ,uv);s+=vec4(a.rgb,a.a)*w;ws+=w;}
  gl_FragColor=s/ws;}`;

// One eighth: the brightest light, spread (across, then up): halation, light that bounced off the film's back.
const HALO = /* glsl */ `
varying vec2 vUv;uniform sampler2D uS;uniform vec2 uStep;uniform float uCut;
void main(){vec3 s=vec3(0.);float ws=0.;for(int i=-7;i<=7;i++){float k=float(i)/7.;float w=exp(-3.*k*k);vec3 c=texture2D(uS,vUv+uStep*float(i)).rgb;
  if(uCut>0.){float l=max(c.r,max(c.g,c.b));c=min(c,vec3(30.))*max(l-uCut,0.)/max(l,1e-4);}s+=c*w;ws+=w;}
  gl_FragColor=vec4(s/ws,1.);}`;

// Full size: the sharp picture where nothing blurs it, the blurred one elsewhere; the air over both; the edges' softness and fringing.
const LAST = /* glsl */ `${RAY}
uniform sampler2D uD;uniform sampler2D uM;uniform sampler2D uQ;uniform sampler2D uH;uniform vec4 uG;uniform vec4 uDof;
vec3 grade(vec3 c){c*=uG.x;float l=max(dot(c,vec3(.2126,.7152,.0722)),1e-5);float n=l*clamp(pow(l/.16,uG.y-1.),.45,1.5);c=max(mix(vec3(l),c,uG.z),0.)*n/l;
  float k=smoothstep(.03,.5,n);return c*mix(vec3(1.),mix(vec3(.8,.96,1.24),vec3(1.09,1.,.88),k),uG.w);}
void main(){vec2 e=vUv-.5;float r2=dot(e,e);vec2 fr=e*r2*.0034;
  vec4 m=texture2D(uM,vUv);vec4 q=texture2D(uQ,vUv);vec4 d=texture2D(uD,vUv);
  vec3 c=vec3(texture2D(uS,vUv+fr).r,texture2D(uS,vUv).g,texture2D(uS,vUv-fr).b);
  float edge=smoothstep(.12,.5,r2)*.9;
  if(edge>0.){vec2 o=uPx*edge;c=.4*c+.15*(texture2D(uS,vUv+o).rgb+texture2D(uS,vUv-o).rgb+texture2D(uS,vUv+vec2(o.x,-o.y)).rgb+texture2D(uS,vUv+vec2(-o.x,o.y)).rgb);}
  float mv=length(m.xy/uPx);float k=max(d.a,smoothstep(1.,2.6,mv));
  // Beside an edge the half-size pictures do not serve: they step two pixels at a time, and the near thing's light runs out into them. n is
  // the share of near things round this pixel; the far side's blur and air come from a little way off the edge.
  ivec2 ip=ivec2(gl_FragCoord.xy);float zn=m.z,zf=m.z,n=0.;vec2 un=vUv,uf=vUv;
  for(int i=0;i<8;i++){float a=float(i)*.7854;vec2 uv=vUv+vec2(cos(a),sin(a))*uPx*3.;float z=texture2D(uM,uv).z;if(z<zn){zn=z;un=uv;}if(z>zf){zf=z;uf=uv;}}
  bool rim=zn<zf*.8;
  if(rim){float mid=sqrt(zn*zf);for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++)n+=step(texelFetch(uS,ip+ivec2(i,j),0).a,mid);
    q=mix(texture2D(uQ,uf),texture2D(uQ,un),smoothstep(2.,7.,n));
    // Only what is in focus has a sharp edge to keep.
    if(abs(uDof.x*(1.-uDof.y/max(zn,1e-3)))<.75*uPx.y){d=texture2D(uD,uf);k=max(d.a,k)*(1.-smoothstep(0.,3.,n));}else rim=false;}
  vec3 b=rim?d.rgb:vec3(texture2D(uD,vUv+fr).r,d.g,texture2D(uD,vUv-fr).b);
  c=mix(c,b,k);
  // A lit lamp or a bright sky is not shaded by what is near it.
  float lum=max(c.r,max(c.g,c.b));c*=mix(q.a,1.,smoothstep(.9,2.,lum));
  c+=q.rgb+texture2D(uH,vUv).rgb*vec3(.075,.022,.007);if(uG.x!=1.||uG.w>0.)c=grade(c);
  gl_FragColor=vec4(c,1.);}`;

export type Lens = {
  /** Where a side draws its place, and the place behind its opening. Colour with depth, `w` by `h`. */
  a(w: number, h: number): Target;
  b(w: number, h: number): Target;
  /** True when the stage's targets hold light above 1 (without them the side draws as it did, with no lens). */
  fits(target: Target): boolean;
  draw(out: Target, shot: Shot): void;
  /** Every program once, into small targets (before the take shows). */
  warm(): void;
};

/** `at`: the camera and the letter at any time of the take (take.ts pose), for the shutter. */
export function makeLens(ctx: StageContext, at: (t: number) => { camera: T.PerspectiveCamera; letter: T.Group }, end: number): Lens {
  const THREE = ctx.THREE as typeof T;
  const r = ctx.renderer;
  const v2 = (): { value: T.Vector2 } => ({ value: new THREE.Vector2() });
  const v3 = (): { value: T.Vector3 } => ({ value: new THREE.Vector3() });
  const v4 = (): { value: T.Vector4 } => ({ value: new THREE.Vector4() });
  const m4 = (): { value: T.Matrix4 } => ({ value: new THREE.Matrix4() });
  const cam = { uC: v3(), uF: v3(), uR: v3(), uU: v3() };
  const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  blank.needsUpdate = true;
  const tri = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  tri.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(tri);
  const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  type U = Record<string, { value: unknown }>;
  const pass = (frag: string, uniforms: U): T.ShaderMaterial =>
    new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms: { uS: { value: null }, uPx: v2(), ...uniforms }, depthTest: false, depthWrite: false, blending: THREE.NoBlending });
  const join = pass(JOIN, { uA: { value: null }, uB: { value: null }, uDA: { value: null }, uDB: { value: null }, uNF: v4(), uMode: { value: 0 }, uLine: v4(), uOpen: { value: 1 }, uMeet: { value: 0 } });
  const move = pass(MOVE, { ...cam, uP0: m4(), uP1: m4(), uLi: m4(), uL0: m4(), uL1: m4(), uLa: v3(), uLb: v3(), uDof: v4() });
  const smear = pass(SMEAR, { ...cam, uM: { value: null } });
  const spill = pass(SPILL, {});
  const disc = pass(DISC, { ...cam, uN: { value: null } });
  const air = pass(AIR, { ...cam, uSh: { value: blank }, uShM: m4(), uSun: v3(), uAirC: v3(), uAirK: v4(), uAirOn: { value: 0 }, uOcc: v4(), uLm: { value: blank }, uLmR: v4(), uLmC: { value: new THREE.Vector4(0, 0, 0, -1000) } });
  const calm = pass(CALM, { ...cam, uQ: { value: null } });
  const halo = pass(HALO, { uStep: v2(), uCut: { value: 0 } });
  const last = pass(LAST, { ...cam, uD: { value: null }, uM: { value: null }, uQ: { value: null }, uH: { value: null }, uG: { value: new THREE.Vector4(1, 1, 1, 0) }, uDof: move.uniforms["uDof"]! });
  const run = (m: T.ShaderMaterial, src: Target | null, out: Target): void => {
    m.uniforms["uS"]!.value = src?.texture ?? null;
    if (src) (m.uniforms["uPx"]!.value as T.Vector2).set(1 / src.width, 1 / src.height);
    tri.material = m;
    const auto = r.autoClear;
    r.autoClear = false;
    r.setRenderTarget(out);
    r.render(scene, flat);
    r.autoClear = auto;
  };

  const made = new Map<string, Target>();
  const size = (name: string, w: number, h: number, depth: boolean): Target => {
    let t = made.get(name);
    if (!t) {
      t = depth ? ctx.target(w, h) : ctx.target(w, h, { depth: false, samples: 0 });
      if (depth) {
        // The stage's own format for a depth it reads (targets.ts): the multisampled buffer's, so the resolve copies it.
        t.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedInt248Type);
        t.depthTexture.format = THREE.DepthStencilFormat;
        t.resolveStencilBuffer = false;
      }
      t.texture.minFilter = t.texture.magFilter = THREE.LinearFilter;
      t.texture.wrapS = t.texture.wrapT = THREE.ClampToEdgeWrapping;
      made.set(name, t);
    }
    if (t.width !== w || t.height !== h) t.setSize(w, h);
    return t;
  };
  const part = (n: number, k: number): number => Math.max(1, Math.ceil(n / k));
  const box = new THREE.Box3();
  const pt = new THREE.Vector3();
  const fwd = new THREE.Vector3();
  /** The letter's shape now, in its own frame. */
  const bounds = (g: T.Group): void => {
    box.makeEmpty();
    g.traverseVisible((o) => {
      const p = (o as T.Mesh).isMesh ? ((o as T.Mesh).geometry.getAttribute("position") as T.BufferAttribute | undefined) : undefined;
      if (p) for (let i = 0; i < p.count; i++) box.expandByPoint(pt.fromBufferAttribute(p, i));
    });
    if (box.isEmpty()) box.set(pt.set(1, 1, 1), pt.clone().set(-1, -1, -1));
    box.expandByScalar(0.02);
  };
  const setVec = (m: T.ShaderMaterial, k: string, x: number, y: number, z: number, w: number): void => {
    (m.uniforms[k]!.value as T.Vector4).set(x, y, z, w);
  };

  const draw = (out: Target, s: Shot): void => {
    const [w, h] = [out.width, out.height];
    const [hw, hh] = [part(w, 2), part(h, 2)];
    const A = size("a", w, h, true);
    const B = s.join === "one" ? null : size("b", w, h, true);
    const c = s.camera;
    const l = lensAt(s.t);
    // The camera.
    c.updateMatrixWorld();
    const e = c.matrixWorld.elements;
    const ty = Math.tan((c.fov * Math.PI) / 360);
    cam.uC.value.setFromMatrixPosition(c.matrixWorld);
    cam.uR.value.set(e[0]!, e[1]!, e[2]!).multiplyScalar(ty * c.aspect);
    cam.uU.value.set(e[4]!, e[5]!, e[6]!).multiplyScalar(ty);
    cam.uF.value.set(-e[8]!, -e[9]!, -e[10]!);

    const ju = join.uniforms;
    ju["uA"]!.value = A.texture;
    ju["uDA"]!.value = A.depthTexture;
    ju["uB"]!.value = B?.texture ?? blank;
    ju["uDB"]!.value = B?.depthTexture ?? blank;
    ju["uMode"]!.value = { one: 0, through: 1, over: 2, wipe: 3 }[s.join];
    ju["uOpen"]!.value = s.open ?? 1;
    if (s.line) (ju["uLine"]!.value as T.Vector4).copy(s.line);
    ju["uMeet"]!.value = 1.5 * ((s.meet ?? 0.5) - 0.5);
    const bc = s.behind ?? c;
    setVec(join, "uNF", c.near, c.far, bc.near, bc.far);
    const S = size("s", w, h, false);
    run(join, null, S);

    // The shutter: the camera and the letter half of it before, and half of it after.
    const mu = move.uniforms;
    s.letter.updateMatrixWorld(true);
    (mu["uLi"]!.value as T.Matrix4).copy(s.letter.matrixWorld).invert();
    bounds(s.letter);
    (mu["uLa"]!.value as T.Vector3).copy(box.min);
    (mu["uLb"]!.value as T.Vector3).copy(box.max);
    for (const [k, d] of [["0", -0.5], ["1", 0.5]] as const) {
      const q = at(Math.min(Math.max(s.t + d * l.shutter, 0), end));
      q.letter.updateMatrixWorld(true);
      (mu["uP" + k]!.value as T.Matrix4).copy(q.camera.matrixWorld).invert().premultiply(c.projectionMatrix);
      (mu["uL" + k]!.value as T.Matrix4).copy(q.letter.matrixWorld);
    }
    // The focus: the letter's own distance along the camera's axis.
    const zf = Math.max(pt.setFromMatrixPosition(s.letter.matrixWorld).sub(cam.uC.value).dot(fwd.copy(cam.uF.value)), 0.05) * l.focus;
    setVec(move, "uDof", l.aperture, zf, 0.02, 0);
    const M = size("m", hw, hh, false);
    run(move, S, M);
    const C = size("c", hw, hh, false);
    smear.uniforms["uM"]!.value = M.texture;
    run(smear, S, C);
    const N = size("n", part(hw, 8), part(hh, 8), false);
    run(spill, C, N);
    const D = size("d", hw, hh, false);
    disc.uniforms["uN"]!.value = N.texture;
    run(disc, C, D);
    // The air and the contact darkening.
    const au = air.uniforms;
    const shadow = s.air?.light.shadow.map?.texture ?? null;
    au["uAirOn"]!.value = s.air && shadow ? 1 : 0;
    au["uSh"]!.value = shadow ?? blank;
    setVec(air, "uLmC", 0, 0, 0, -1000);
    au["uLm"]!.value = blank;
    if (s.air) {
      const f = s.air;
      (au["uShM"]!.value as T.Matrix4).copy(f.light.shadow.matrix);
      (au["uSun"]!.value as T.Vector3).copy(f.light.position).sub(f.light.target.position).normalize();
      (au["uAirC"]!.value as T.Vector3).set(...f.col);
      setVec(air, "uAirK", f.ground, f.fall, f.far, f.g);
      if (f.lamps) {
        au["uLm"]!.value = f.lamps.map;
        (au["uLmR"]!.value as T.Vector4).copy(f.lamps.rect);
        setVec(air, "uLmC", ...f.lamps.col, f.lamps.y);
      }
    }
    setVec(air, "uOcc", l.contact, s.contactK ?? 0.8, l.contact * 90, 0);
    const Q0 = size("q0", hw, hh, false);
    run(air, S, Q0);
    au["uSh"]!.value = blank;
    const Q = size("q", hw, hh, false);
    calm.uniforms["uQ"]!.value = Q0.texture;
    run(calm, S, Q);
    const H0 = size("h0", part(w, 8), part(h, 8), false);
    const H = size("h", part(w, 8), part(h, 8), false);
    halo.uniforms["uCut"]!.value = 1.1;
    (halo.uniforms["uStep"]!.value as T.Vector2).set((0.02 * h) / w / 7, 0);
    run(halo, D, H0);
    halo.uniforms["uCut"]!.value = 0;
    (halo.uniforms["uStep"]!.value as T.Vector2).set(0, 0.02 / 7);
    run(halo, H0, H);
    last.uniforms["uD"]!.value = D.texture;
    last.uniforms["uM"]!.value = M.texture;
    last.uniforms["uQ"]!.value = Q.texture;
    last.uniforms["uH"]!.value = H.texture;
    setVec(last, "uG", ...gradeAt(s.t));
    run(last, S, out);
  };
  return {
    a: (w, h) => size("a", w, h, true),
    b: (w, h) => size("b", w, h, true),
    fits: (t) => t.texture.type === THREE.HalfFloatType,
    draw,
    warm() {
      const was = r.getRenderTarget();
      const t = ctx.target(2, 2, { depth: false, samples: 0 });
      for (const m of [join, move, smear, spill, disc, air, calm, halo, last]) run(m, null, t);
      r.setRenderTarget(was);
    },
  };
}
