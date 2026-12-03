// Surfaces made in code, for the places after the desk. Built in three.js code first.
// Lifted from a throwaway three.js code desk (it read as more real than a Blender desk). Each surface is worked out in world space, per pixel, from the
// point and the face's normal, so a model needs no texture coordinates. Fine detail fades to its average once a pixel covers it, so
// a far roof does not shimmer. Every number is by eye. Only surfaces.ts names these; a page asks it for a surface by name.
import type * as T from "three";

const NOISE = /* glsl */ `
float h1(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float ns(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
return mix(mix(mix(h1(i),h1(i+vec3(1,0,0)),f.x),mix(h1(i+vec3(0,1,0)),h1(i+vec3(1,1,0)),f.x),f.y),mix(mix(h1(i+vec3(0,0,1)),h1(i+vec3(1,0,1)),f.x),mix(h1(i+vec3(0,1,1)),h1(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*ns(p);p=p*2.03+7.1;a*=.5;}return s;}
// A line of width w (in cells) at each whole number, softened by the pixel's size aa (in cells): 1 on the line.
float joint(float f,float w,float aa){float d=min(f,1.-f);return 1.-smoothstep(w-aa,w+aa,d);}
`;

// Each returns colour, height (world units) and roughness. p: the point; n: the face's normal; id: the piece's origin; px: a pixel's size.
const KINDS: Record<string, string> = {
  // Slate courses run level, so they follow any roof's eaves. Each slate's lower edge stands proud of the one below.
  slate: /* glsl */ `
void surf(vec3 p,vec3 n,vec3 id,float px,out vec3 col,out float h,out float r){
  float H=.05,W=.07;vec3 t=normalize(cross(vec3(0,1,0),n)+vec3(1e-4,0,0));
  float y=p.y/H,row=floor(y),fy=fract(y),u=dot(p,t)/W+.5*mod(row,2.)+h1(vec3(row,id.xz))*7.;float col0=floor(u),fu=fract(u);
  float k=1.-smoothstep(.25,.7,px/H);
  float g=h1(vec3(row,col0,id.x));float s=fbm(p*vec3(60.,60.,60.));
  float edge=joint(fy,.02,px/H)*k,side=joint(fu,.03,px/W)*k;
  float tone=mix(.5,.42+.22*g+.2*(s-.5),k)-.5*edge-.4*side+.1*(fbm(id*3.+p*.6)-.5);
  col=mix(vec3(.06,.065,.08),vec3(.24,.25,.29),clamp(tone,0.,1.));
  h=k*(.0035*(1.-fy)*smoothstep(0.,max(3.*px/H,.14),fy)-.003*side+.0006*s);r=mix(.62,.5+.18*g,k)+.2*edge;}`,
  // Walls: some houses brick in running bond, the rest lime render in a pale colour of their own.
  wall: /* glsl */ `
void surf(vec3 p,vec3 n,vec3 id,float px,out vec3 col,out float h,out float r){
  float pick=h1(id*1.37);
#ifdef BRICK
  pick=0.;
#endif
vec3 t=normalize(cross(vec3(0,1,0),n)+vec3(1e-4,0,0));float d=fbm(p*1.3+id);float grime=smoothstep(.3,.9,fbm(vec3(dot(p,t)*3.,p.y*.7,id.z)));
  if(pick<.45){float H=.016,W=.044;float y=p.y/H,row=floor(y),u=dot(p,t)/W+.5*mod(row,2.);float k=1.-smoothstep(.25,.7,px/H);
    float b=h1(vec3(row,floor(u),id.z));float m=max(joint(fract(y),.08,px/H),joint(fract(u),.04,px/W))*k;
    vec3 brick=mix(vec3(.36,.15,.1),vec3(.55,.27,.17),b*.7+.3*h1(id))*(.85+.3*(d-.5));
    col=mix(mix(vec3(.42,.21,.14),brick,k),vec3(.55,.52,.47),m);h=-.002*m;r=.9;}
  else{vec3 c=vec3(.74,.69,.6);c=mix(c,vec3(.74,.78,.76),step(.7,pick));c=mix(c,vec3(.86,.72,.62),step(.85,pick));
    col=c*(.9+.15*(d-.5))*(1.-.25*grime);h=.004*d+.0008*ns(p*200.);r=.93;}}`,
  // Painted timber: window frames, fascias.
  paint: /* glsl */ `
void surf(vec3 p,vec3 n,vec3 id,float px,out vec3 col,out float h,out float r){
  float d=fbm(p*vec3(80.,8.,80.));vec3 c=mix(vec3(.86,.84,.78),vec3(.2,.27,.24),step(.6,h1(id*2.1)));
  col=c*(.9+.15*(d-.5));h=.0004*d;r=.45+.2*d;}`,
  // Setts: stone blocks in courses across the lane (along x), each domed a little, worn smooth.
  cobble: /* glsl */ `
void surf(vec3 p,vec3 n,vec3 id,float px,out vec3 col,out float h,out float r){
  float W=.075,H=.05;float y=p.z/H,row=floor(y),fy=fract(y),u=p.x/W+.5*mod(row,2.)+h1(vec3(row,4.,1.))*.3;float fu=fract(u);
  float k=1.-smoothstep(.25,.7,px/H);float g=h1(vec3(floor(u),row,3.));float s=fbm(p*90.);
  float jt=max(joint(fy,.09,px/H),joint(fu,.07,px/W))*k;vec2 d=vec2(fu-.5,fy-.5);
  float tone=mix(.5,.36+.3*g+.18*(s-.5),k)-.4*jt+.12*(fbm(p*2.)-.5);
  col=mix(vec3(.1,.1,.11),vec3(.44,.42,.39),clamp(tone,0.,1.));h=k*(.004*(1.-2.*dot(d,d))*(1.-jt)+.0005*s);r=mix(.75,.6+.25*g,k)+.2*jt;}`,
  // Dressed stone in courses: walls, kerbs, the culvert's arch. Level faces take their courses from x and z.
  stone: /* glsl */ `
void surf(vec3 p,vec3 n,vec3 id,float px,out vec3 col,out float h,out float r){
  vec3 t=normalize(cross(vec3(0,1,0),n)+vec3(1e-4,0,0));bool lvl=abs(n.y)>.7;
  float H=.085,W=.19;float v=(lvl?p.z:p.y)/H,row=floor(v),u=(lvl?p.x:dot(p,t))/W+.37*mod(row,3.);
  float k=1.-smoothstep(.25,.7,px/H);float g=h1(vec3(floor(u),row,5.));float s=fbm(p*50.);float lich=smoothstep(.55,.8,fbm(p*6.+id));
  float jt=max(joint(fract(v),.05,px/H),joint(fract(u),.025,px/W))*k;
  vec3 c=mix(vec3(.36,.34,.3),vec3(.52,.49,.43),g)*(.85+.3*(s-.5));c=mix(c,vec3(.3,.33,.22),.5*lich);
  col=mix(mix(vec3(.42,.4,.36),c,k),vec3(.2,.19,.17),jt);h=k*(.003*s-.003*jt);r=.9;}`,
  // A concrete pipe seen from inside. Light reaches in only near its two ends (uA, uB); its floor carries a film of water.
  pipe: /* glsl */ `
void surf(vec3 p,vec3 n,vec3 id,float px,out vec3 col,out float h,out float r){
  float lit=clamp(exp(-length(p-uA)*2.2)+exp(-length(p-uB)*1.7)+.015,0.,1.);
  float s=fbm(p*30.);float ring=joint(fract(length(p-uA)/.35),.03,px/.35);float floor_=smoothstep(.3,.7,n.y);
  float stain=smoothstep(.4,.8,fbm(vec3(p.x*40.,p.y*4.,p.z*40.)));
  col=vec3(.42,.41,.38)*(.8+.3*(s-.5))*(1.-.35*stain)*(1.-.5*ring);col=mix(col,vec3(.12,.14,.12),floor_*.8);col*=lit;
  h=.001*s-.002*ring+.002*floor_*fbm(vec3(p.xz*12.-uFlow*uTime,uTime));r=mix(1.,mix(.85,.12,floor_),lit);}`,
  // Moving water: two layers of ripples carried along uFlow, and rings where rain drops land (uRain).
  water: /* glsl */ `
void surf(vec3 p,vec3 n,vec3 id,float px,out vec3 col,out float h,out float r){
  vec2 q=p.xz;vec2 f=uFlow*uTime;float k=1.-smoothstep(.2,.8,px/.04);
  float w=fbm(vec3((q-f)*vec2(7.,4.),uTime*.5))*.6+fbm(vec3((q-f*1.25)*20.,uTime*.9))*.4;
  float ring=0.;vec2 g=q/.11;vec2 c0=floor(g);
  for(int a=-1;a<2;a++)for(int b=-1;b<2;b++){vec2 c=c0+vec2(float(a),float(b));float tt=fract(uTime*1.1+h1(vec3(c,7.)));
    vec2 o=c+vec2(h1(vec3(c,1.)),h1(vec3(c,2.)));float d=length(g-o)-tt*.8;ring+=exp(-d*d/.004)*(1.-tt);}
  col=vec3(.03,.04,.04);h=k*(.004*w+.0015*ring*uRain);r=.06;}`,
  // Grass on the banks, sand where the ground runs low toward the sea (darker where the water reaches).
  meadow: /* glsl */ `
void surf(vec3 p,vec3 n,vec3 id,float px,out vec3 col,out float h,out float r){
  float g=fbm(p*1.7),f=fbm(p*35.),k=1.-smoothstep(.02,.12,px);float blade=ns(p*vec3(160.,12.,160.));
  vec3 grass=mix(vec3(.13,.22,.06),vec3(.3,.38,.12),g)*(.85+.3*(f-.5))*(1.-.3*k*blade);
  float wetS=smoothstep(-10.5,-10.66,p.y);vec3 sand=mix(vec3(.6,.53,.4),vec3(.72,.64,.49),f)*(1.-.45*wetS);
  float s=smoothstep(-10.3,-10.48,p.y+.12*(g-.5));
  col=mix(grass,sand,s);h=mix(.005*k*blade+.003*f,.0015*f,s);r=mix(.95,mix(.92,.3,wetS),s);}`,
  bark: /* glsl */ `
void surf(vec3 p,vec3 n,vec3 id,float px,out vec3 col,out float h,out float r){
  float f=fbm(vec3(p.x*30.,p.y*3.,p.z*30.));col=vec3(.2,.15,.11)*(.7+.5*f);h=.01*f;r=.9;}`,
  // Leaves: clumps lit unevenly, with dark gaps between them.
  leaves: /* glsl */ `
void surf(vec3 p,vec3 n,vec3 id,float px,out vec3 col,out float h,out float r){
  float c=fbm(p*2.2+id),f=fbm(p*14.+id);float gap=smoothstep(.42,.3,f);
  col=mix(vec3(.1,.2,.05),vec3(.32,.44,.12),c)*(1.-.7*gap)*mix(1.,.8,h1(id*5.));h=.03*f;r=.8;}`,
  // Floorboards along z, each its own tone, with dark joints and grain.
  boards: /* glsl */ `
void surf(vec3 p,vec3 n,vec3 id,float px,out vec3 col,out float h,out float r){
  float W=.3;float u=p.x/W,b=floor(u);float L=3.+2.*h1(vec3(b,1.,1.));float v=(p.z+h1(vec3(b,2.,2.))*L)/L;
  float k=1.-smoothstep(.2,.6,px/W);float jt=max(joint(fract(u),.02,px/W),joint(fract(v),.004,px/L))*k;
  float grain=fbm(vec3(p.x*60.,p.z*3.,b));float tone=h1(vec3(b,floor(v),3.));
  col=mix(vec3(.2,.11,.06),vec3(.42,.26,.14),.4*tone+.6*grain)*(1.-.75*jt);h=.0008*grain-.0015*jt;r=.55+.2*grain;}`,
  // Limewash on an inside wall.
  limewash: /* glsl */ `
void surf(vec3 p,vec3 n,vec3 id,float px,out vec3 col,out float h,out float r){
  float f=fbm(p*3.),g=fbm(p*40.);col=vec3(.78,.72,.62)*(.92+.12*(f-.5));h=.002*g;r=.95;}`,
  // The sea: the waves move the vertices (WAVES); this adds fine ripples on top.
  sea: /* glsl */ `
void surf(vec3 p,vec3 n,vec3 id,float px,out vec3 col,out float h,out float r){
  float k=1.-smoothstep(.05,.3,px);float w=fbm(vec3(p.xz*3.-uTime*vec2(.1,.4),uTime*.5));
  col=vec3(.02,.05,.06);h=k*.006*w;r=.12;}`,
  // Oak, lifted from the throwaway code desk (its WOOD material), in metres (2.316 units a metre). GRAIN_Y / GRAIN_Z turn the grain.
  oak: /* glsl */ `
void surf(vec3 p,vec3 n,vec3 id,float px,out vec3 col,out float h,out float r){
  vec3 q=p/2.316;
#if defined(GRAIN_Y)
  vec3 a=q.yxz;
#elif defined(GRAIN_Z)
  vec3 a=q.zyx;
#else
  vec3 a=q;
#endif
  float bd=floor(a.z/.15+20.);float s=h1(vec3(bd,3.,7.));a.x+=s*9.;vec3 w=a*vec3(1.6,9.,9.);
  vec2 c=vec2(a.y+.045+s*.04,fract(a.z/.15+20.)*.15-.075+(s-.5)*.06);
  float rr=length(c)*(1.+.5*(fbm(w)-.5))+.012*fbm(a*vec3(5.,30.,30.));
  float g=fract(rr*105.);float late=smoothstep(.25,.9,g)*(1.-smoothstep(.93,1.,g));float fib=ns(a*vec3(22.,650.,650.));
  float k=1.-smoothstep(.004,.02,px);float t=.68-.36*late*k+.2*(fib-.5)*k+.24*(s-.5)+.25*(fbm(a*vec3(1.,6.,6.))-.5);
  col=mix(vec3(.068,.021,.0065),vec3(.43,.188,.05),clamp(t,0.,1.));h=-.0004*late*k;r=.4+.18*fbm(q*7.);}`,
  // Chimney pots: fired clay.
  clay: /* glsl */ `
void surf(vec3 p,vec3 n,vec3 id,float px,out vec3 col,out float h,out float r){
  float d=fbm(p*40.);col=vec3(.5,.24,.14)*(.8+.4*(d-.5))*(1.-.4*smoothstep(.5,.9,fbm(p*9.)));h=.001*d;r=.8;}`,
};

/** The sea's swells, [amplitude, wavelength, direction x, direction z, phase]: the vertex shader and seaHeight() share them. Units, by eye. */
export const WAVES: [number, number, number, number, number][] = [
  [0.1, 11, 0.12, 1, 0],
  [0.05, 6.2, -0.45, 1, 1.7],
  [0.028, 3.6, 0.6, 1, 4.1],
  [0.014, 3.1, -0.9, 0.45, 2.3],
];
const G = 22.7; // gravity in coast units (2.316 units a metre), for deep-water wave speed
const waveTerms = WAVES.map(([a, l, dx, dz, ph]) => {
  const d = Math.hypot(dx, dz);
  const k = (2 * Math.PI) / l;
  return { a, k, dx: dx / d, dz: dz / d, w: Math.sqrt(G * k), ph };
});
/** The sea's height above its rest level at (x, z) and time t. */
export function seaHeight(x: number, z: number, t: number): number {
  let h = 0;
  for (const q of waveTerms) h += q.a * Math.sin((q.dx * x + q.dz * z) * q.k - q.w * t + q.ph);
  return h;
}
const f = (v: number): string => v.toFixed(5);
const WAVE_GLSL = `float seaH(vec2 q,float t,out vec2 g){float h=0.,s;g=vec2(0.);
${waveTerms.map((q) => `s=dot(vec2(${f(q.dx)},${f(q.dz)}),q)*${f(q.k)}-${f(q.w)}*t+${f(q.ph)};h+=${f(q.a)}*sin(s);g+=${f(q.a * q.k)}*cos(s)*vec2(${f(q.dx)},${f(q.dz)});`).join("\n")}
return h;}`;

export type Coded = { kind: keyof typeof KINDS & string; wet?: number; brick?: boolean; tint?: number; grain?: "y" | "z"; scale?: number };
/** Every code material carries these: the scene's clock, which way its water runs, how hard it rains, two points (the pipe's ends). */
export type CodeUniforms = { uTime: { value: number }; uFlow: { value: T.Vector2 }; uRain: { value: number }; uA: { value: T.Vector3 }; uB: { value: T.Vector3 }; uWet: { value: number }; uS: { value: number } };

// vIP (the piece's origin) is passed flat: blended between vertices it wobbled in its last digits, and a piece whose origin sat on a
// whole step of the id grid (the cottage door, x 5.0) flipped id from pixel to pixel, so its colour came out as a grid of dots.
/** A lit material whose colour, bumps and roughness come from `kind`. `wet` (0 to 1) darkens it and makes it shine. */
export function codeMaterial(THREE: typeof T, c: Coded): T.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: c.tint ?? 0xffffff, roughness: 1, metalness: 0 });
  if (c.brick) m.defines = { BRICK: "" };
  if (c.grain) m.defines = { ["GRAIN_" + c.grain.toUpperCase()]: "" };
  const u: CodeUniforms = { uTime: { value: 0 }, uFlow: { value: new THREE.Vector2() }, uRain: { value: 0 }, uA: { value: new THREE.Vector3() }, uB: { value: new THREE.Vector3() }, uWet: { value: c.wet ?? 0 }, uS: { value: c.scale ?? 1 } };
  m.userData["u"] = u;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWP;varying vec3 vWN;flat varying vec3 vIP;uniform float uTime;\n" + (c.kind === "sea" ? WAVE_GLSL : ""))
      .replace(
        "#include <beginnormal_vertex>",
        c.kind === "sea"
          ? "vec2 sg;vec3 sw=(modelMatrix*vec4(position,1.)).xyz;float sh0=seaH(sw.xz,uTime,sg);vec3 objectNormal=normalize(vec3(-sg.x,1.,-sg.y));\n#ifdef USE_TANGENT\nvec3 objectTangent=vec3(tangent.xyz);\n#endif"
          : "#include <beginnormal_vertex>",
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
${c.kind === "sea" ? "transformed.y+=sh0;" : ""}
#ifdef USE_INSTANCING
mat4 cw=modelMatrix*instanceMatrix;
#else
mat4 cw=modelMatrix;
#endif
vWP=(cw*vec4(transformed,1.)).xyz;vWN=normalize(mat3(cw)*objectNormal);vIP=(cw*vec4(0,0,0,1)).xyz;`,
      );
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWP;varying vec3 vWN;flat varying vec3 vIP;uniform float uTime;uniform vec2 uFlow;uniform float uRain;uniform vec3 uA;uniform vec3 uB;uniform float uWet;uniform float uS;\n" + NOISE + KINDS[c.kind])
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
vec3 sc;float sh,sr;float spx=max(length(fwidth(vWP)),1e-5);surf(vWP*uS,normalize(vWN),floor(vIP*8.)/8.,spx*uS,sc,sh,sr);sh/=uS;
diffuseColor.rgb*=sc*(1.-.45*uWet);`,
      )
      .replace("#include <roughnessmap_fragment>", `float roughnessFactor=clamp(mix(sr,.16,uWet),.05,1.);`)
      .replace(
        "#include <normal_fragment_maps>",
        `{vec3 sp=-vViewPosition;vec3 dx=dFdx(sp),dy=dFdy(sp);vec2 dh=clamp(vec2(dFdx(sh),dFdy(sh)),vec2(-.5*spx),vec2(.5*spx));
vec3 r1=cross(dy,normal),r2=cross(normal,dx);float det=dot(dx,r1);vec3 g=sign(det)*(dh.x*r1+dh.y*r2);normal=normalize(abs(det)*normal-g);}`,
      );
  };
  // Wetness and pattern scale are uniforms, so every surface of one kind shares one program.
  m.customProgramCacheKey = () => "code-" + c.kind + (c.brick ? "-brick" : "") + (c.grain ?? "");
  m.name = c.kind;
  return m;
}

/** A window pane seen from outside: frame, glazing bars and glass. Lit ones glow behind a curtain; dark ones show the sky. */
export function windowMaterial(THREE: typeof T, lit: number): T.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2, metalness: 0 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vQ;flat varying vec3 vIP;varying vec3 vWP;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
#ifdef USE_INSTANCING
mat4 cw=modelMatrix*instanceMatrix;
#else
mat4 cw=modelMatrix;
#endif
vQ=uv;vIP=(cw*vec4(0,0,0,1)).xyz;vWP=(cw*vec4(transformed,1.)).xyz;`,
      );
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vQ;flat varying vec3 vIP;varying vec3 vWP;\n" + NOISE)
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
float id=h1(floor(vWP*3.)+floor(vIP*8.));float on=step(1.-${lit.toFixed(3)},id);
vec2 q=vQ;float fr=step(q.x,.09)+step(.91,q.x)+step(q.y,.07)+step(.93,q.y);float bar=1.-step(.025,abs(q.x-.5));float rail=1.-step(.02,abs(q.y-.52));
float frame=clamp(fr+bar+rail,0.,1.);
float curtain=smoothstep(.02,.0,abs(fract(q.x*7.+id*3.)-.5)-.38)*.25;
vec3 room=mix(vec3(1.,.62,.28),vec3(.9,.42,.16),q.y)*(1.-curtain)*(.6+.8*id);
vec3 glass=mix(vec3(.02,.03,.06),vec3(.07,.09,.14),q.y);
diffuseColor.rgb=mix(on>.5?vec3(0.):glass,vec3(.8,.78,.72)*.5,frame);
vec3 glowOut=(1.-frame)*on*room*2.4;`,
      )
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance+=glowOut;");
  };
  m.customProgramCacheKey = () => "window-" + lit;
  m.name = "window";
  return m;
}

/** The moon: a disc far above white, with darker seas and a dimmer rim. */
export function moonMaterial(THREE: typeof T): T.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vON;varying vec3 vVN;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvON=normal;vVN=normalize(normalMatrix*normal);");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vON;varying vec3 vVN;\n" + NOISE)
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
float sea=smoothstep(.45,.7,fbm(vON*2.2+3.));float pit=smoothstep(.72,.8,ns(vON*14.));float rim=pow(max(vVN.z,0.),.35);
diffuseColor.rgb=vec3(1.7,1.72,1.78)*(1.-.32*sea-.1*pit)*(.55+.45*rim);`,
      );
  };
  m.customProgramCacheKey = () => "moon";
  return m;
}
