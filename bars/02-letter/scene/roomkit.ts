// What the two rooms of `?look=real` are furnished with (take.ts makeRoom, room2.ts): worn wood, cloth, and the small things people
// leave on a desk. All of it is geometry and shaders made here; nothing loads. Sizes are metres, as life; a room scales a whole group.
// Every number is by eye. Nothing here moves.
import type * as T from "three";

type V = [number, number, number];
/** Units a metre in both rooms (the letter's 0.2159 m is 0.5 units). */
export const ROOM_UPM = 2.316;

const NOISE = /* glsl */ `
float rkH(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float rkN(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(rkH(i),rkH(i+vec2(1.,0.)),f.x),mix(rkH(i+vec2(0.,1.)),rkH(i+vec2(1.,1.)),f.x),f.y);}
float rkF(vec2 p){return .5*rkN(p)+.25*rkN(p*2.03+7.1)+.125*rkN(p*4.1+3.7)+.125*rkN(p*8.3+1.9);}
`;
/** A lit material whose surface is worked out from its place in metres: `body` sets `col` (linear), `rg` and `ht` (metres) from `p`, the
 * world point over `upm` less `at`, and `n`, the world normal. */
export function madeOf(THREE: typeof T, key: string, body: string, o: { upm?: number; at?: V; side?: T.Side; decl?: string; uniforms?: Record<string, { value: unknown }>; thru?: number } = {}): T.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, side: o.side ?? THREE.FrontSide });
  m.name = "Room:" + key;
  const place = { value: new THREE.Vector4(...(o.at ?? [0, 0, 0]), 1 / (o.upm ?? ROOM_UPM)) };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uRkAt: place }, o.uniforms);
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vRkP;varying vec3 vRkN;")
      .replace("#include <fog_vertex>", "{vec4 rkw=vec4(transformed,1.);vec3 rkn=objectNormal;\n#ifdef USE_INSTANCING\nrkw=instanceMatrix*rkw;rkn=mat3(instanceMatrix)*rkn;\n#endif\nvRkP=(modelMatrix*rkw).xyz;vRkN=mat3(modelMatrix)*rkn;}\n#include <fog_vertex>");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vRkP;varying vec3 vRkN;uniform vec4 uRkAt;float rkRg=1.;float rkHt=0.;\n" + NOISE + (o.decl ?? ""))
      .replace("#include <map_fragment>", `{vec3 p=(vRkP-uRkAt.xyz)*uRkAt.w;vec3 n=normalize(vRkN);float px=max(length(fwidth(p)),1e-6);vec3 col=vec3(.5);float rg=.8,ht=0.;\n${body}\ndiffuseColor.rgb*=col;float far=smoothstep(.0025,.012,px);rkRg=mix(rg,max(rg,.7),far);rkHt=ht/uRkAt.w*(1.-far);}`)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor=clamp(rkRg,.06,1.);")
      .replace(
        "#include <normal_fragment_maps>",
        `{vec3 sp=-vViewPosition;vec3 dx=dFdx(sp),dy=dFdy(sp);float spx=length(dx)+length(dy);vec2 dh=clamp(vec2(dFdx(rkHt),dFdy(rkHt)),vec2(-.35*spx),vec2(.35*spx));
vec3 r1=cross(dy,normal),r2=cross(normal,dx);float det=dot(dx,r1);vec3 g=sign(det)*(dh.x*r1+dh.y*r2);vec3 bn=abs(det)*normal-g;normal=dot(bn,bn)>0.?normalize(bn):normal;}`,
      );
    if (o.thru)
      // Thin cloth: some of each light behind it comes through.
      s.fragmentShader = s.fragmentShader.replace(
        "#include <lights_fragment_end>",
        `#include <lights_fragment_end>
{vec3 tl=vec3(0.);IncidentLight il;
#if NUM_SPOT_LIGHTS>0
for(int i=0;i<NUM_SPOT_LIGHTS;i++){getSpotLightInfo(spotLights[i],geometryPosition,il);tl+=il.color*max(-dot(geometryNormal,il.direction),0.);}
#endif
reflectedLight.directDiffuse+=tl*${o.thru.toFixed(3)}*BRDF_Lambert(material.diffuseColor);}`,
      );
  };
  m.customProgramCacheKey = () => "bar02|room|" + key + (o.thru ?? "");
  return m;
}

export type WoodSpec = {
  /** Which way the grain runs, and which way its boards lie side by side. */
  grain: "x" | "y" | "z";
  /** A board's width (m); 0: one piece. */
  board: number;
  dark: V;
  light: V;
  /** How worn: scuffs, scratches, pale handled places (0 to 1). */
  wear: number;
  /** A worn edge: the line n.p = d (m), rubbed pale and round for about `w`. */
  edge?: { n: V; d: number; w: number };
  /** Board ends every so many metres (a floor). */
  length?: number;
  gloss?: number;
};
/** Worn wood: quiet grain on separate boards, joints with dirt in them, pores, and the marks of use. `spots`: rings and stains on it
 * (x, z, radius, strength in metres of its own frame). */
export function wood(THREE: typeof T, key: string, w: WoodSpec, at: V = [0, 0, 0], spots: readonly [number, number, number, number][] = []): T.MeshStandardMaterial {
  const v = (a: V): string => `vec3(${a.map((q) => q.toFixed(4)).join(",")})`;
  const pick = w.grain === "x" ? "p.x,abs(n.y)>.6?p.z:p.y,abs(n.y)>.6?p.y:p.z" : w.grain === "z" ? "p.z,abs(n.y)>.6?p.x:p.y,abs(n.y)>.6?p.y:p.x" : "p.y,abs(n.x)>.6?p.z:p.x,0.";
  return madeOf(
    THREE,
    "wood:" + key,
    `vec3 a=vec3(${pick});float B=${(w.board || 10).toFixed(4)};float bv=a.y/B+.37;float bd=floor(bv);float bf=fract(bv);float s=rkH(vec2(bd,3.7)),s2=rkH(vec2(bd,9.1));
float g=a.x+s*7.3;float endJ=0.;
${w.length ? `float Ln=${w.length.toFixed(3)}*(.75+.5*s2);float lv=a.x/Ln+s*3.1;float lb=floor(lv);s=rkH(vec2(bd,lb+3.7));s2=rkH(vec2(bd,lb+9.1));g+=lb*3.3;endJ=1.-smoothstep(.0008,.0016+px,abs(fract(lv)-.5-.5*sign(fract(lv)-.5))*Ln);` : ""}
float b=(bf-.5)*B;
// The rings a plank is sawn across: long slow arches, faint. Then streaks and pores that run with the grain.
float bend=(rkF(vec2(g*1.3,s*31.))-.5)*.05+(rkF(vec2(g*4.,b*9.+s2*17.))-.5)*.012;float rr=abs(b+bend+(s2-.5)*B*.8);
float rk=1.-smoothstep(.0012,.006,px);float ring=smoothstep(.15,.85,fract(rr*(95.+60.*s)+.4*rkN(vec2(g*2.,rr*60.))));
float st=rkF(vec2(g*2.6,b*70.+s*50.)),st2=rkN(vec2(g*9.,b*420.+s*90.));float pk=1.-smoothstep(.0006,.003,px);
float pore=smoothstep(.72,.95,rkN(vec2(g*55.,b*1500.)))*pk;
float t=.5+.36*(s-.5)+.52*(st-.5)+.16*(ring-.5)*rk+.16*(st2-.5)*rk-.2*pore+.3*(rkF(vec2(g*.7,s*9.))-.5);
col=mix(${v(w.dark)},${v(w.light)},clamp(t,0.,1.));rg=${(w.gloss ?? 0.5).toFixed(3)}+.16*(st-.5)+.1*pore;
float jd=B*(.5-abs(bf-.5));float jt=${w.board ? "1.-smoothstep(.0007,.0017+px,jd)" : "0."};jt=max(jt,endJ);float jk=clamp(.0024/max(px,.0024),0.,1.);
col*=1.-.72*jt*jk;col*=1.-.16*${w.board ? "(1.-smoothstep(0.,.008,jd))" : "0."};ht=-.0007*jt+.00006*st2*rk-.0001*pore;
float W=${w.wear.toFixed(3)};vec2 wp=vec2(a.x,a.y);float rub=smoothstep(.45,.75,rkF(wp*vec2(3.1,5.3)+2.7));col=mix(col,col*1.22+vec3(.012,.008,.004),.7*W*rub);rg+=.1*W*(rkF(wp*11.)-.5);
// Scratches: a few straight thin lines, each its own way.
for(int i=0;i<3;i++){float fi=float(i);float an=.5+fi*1.9;vec2 c=vec2(cos(an),sin(an));vec2 r=vec2(dot(wp,c),dot(wp,vec2(-c.y,c.x)));vec2 cell=floor(r/vec2(.17,.09));float h=rkH(cell+fi*17.);
  vec2 q=fract(r/vec2(.17,.09));float ln=(1.-smoothstep(.0003,.0006+px*.7,abs(q.y-.2-.6*rkH(cell+5.))*.09))*smoothstep(.08,.3,q.x)*(1.-smoothstep(.55,.9,q.x))*step(.62,h);
  col=mix(col,col*1.5+.015,.4*W*ln*clamp(.0006/max(px,.0006),0.,1.));}
${spots
  .map(
    ([x, z, r, k]) =>
      `{vec2 d=vec2(p.x-(${x.toFixed(4)}),p.z-(${z.toFixed(4)}));float l=length(d);float ar=smoothstep(.25,.6,rkN(vec2(atan(d.y,d.x)*1.4,${(r * 100).toFixed(2)})));float q=exp(-pow((l-${r.toFixed(4)})/.0021,2.))*ar+.18*(1.-smoothstep(${(r * 0.9).toFixed(4)},${r.toFixed(4)},l));col*=1.-${k.toFixed(3)}*q;}`,
  )
  .join("\n")}
${w.edge ? `{float e=abs(dot(p,${v(w.edge.n)})-(${w.edge.d.toFixed(4)}));float k=(1.-smoothstep(0.,${w.edge.w.toFixed(4)}*(.5+rkF(vec2(a.x*13.,4.))),e));col=mix(col,col*1.45+vec3(.03,.018,.008),.75*k);rg=mix(rg,.42,k);
  float chip=smoothstep(.86,.92,rkN(vec2(a.x*70.,2.)))*(1.-smoothstep(0.,.004,e));col*=1.-.3*chip;}` : ""}`,
    { at },
  );
}

/** Woven cloth of one colour with a little unevenness; `thru`: light that comes through it. `ribs` a coarser weave (m). */
export function cloth(THREE: typeof T, key: string, c: V, o: { ribs?: number; thru?: number; side?: T.Side; stripe?: V } = {}): T.MeshStandardMaterial {
  const r = o.ribs ?? 0.0011;
  return madeOf(
    THREE,
    "cloth:" + key,
    `float u=abs(n.y)>.6?p.x:(p.x+p.z),v=abs(n.y)>.6?p.z:p.y;float k=1.-smoothstep(${(r * 0.25).toFixed(6)},${(r * 0.8).toFixed(6)},px);
float th=.5+.5*sin(u*${((2 * Math.PI) / r).toFixed(1)})*sin(v*${((2 * Math.PI) / r).toFixed(1)});float slub=rkF(vec2(u*160.,v*14.))*.5+rkF(vec2(u*14.,v*160.))*.5;
col=vec3(${c.map((q) => q.toFixed(4)).join(",")})*(.82+.3*slub)*mix(1.,.8+.35*th,k);col*=.9+.2*rkF(vec2(u,v)*7.);
${o.stripe ? `{float s=smoothstep(.0,.0015,abs(fract(u*14.)-.5)/14.-.006);col=mix(vec3(${o.stripe.map((q) => q.toFixed(4)).join(",")}),col,s);}` : ""}rg=.95;ht=.0002*th*k+.0002*slub;`,
    { ...(o.thru ? { thru: o.thru } : {}), side: o.side ?? THREE.DoubleSide },
  );
}

/** Lime plaster on a room's walls, darker where the walls meet and toward the floor and ceiling (`box`: the room, units), where a lamp's bounced
 * light dies: what a baked light would hold. */
export function wall(THREE: typeof T, key: string, c: V, box: { min: V; max: V }, corner = 0.55): T.MeshStandardMaterial {
  const mn = box.min.map((q) => (q / ROOM_UPM).toFixed(4));
  const mx = box.max.map((q) => (q / ROOM_UPM).toFixed(4));
  return madeOf(
    THREE,
    "wall:" + key,
    `vec2 q=abs(n.x)>.6?p.zy:abs(n.y)>.6?p.xz:p.xy;float tr=rkF(q*vec2(2.2,3.1));float fine=rkF(q*41.);float brush=rkF(q*vec2(9.,30.)+tr*2.);
col=vec3(${c.map((x) => x.toFixed(4)).join(",")})*(.86+.2*tr)*(.95+.1*brush);
// Hairline cracks and a few filled places.
float cr=abs(rkF(q*1.7+4.3)-.5);col*=1.-.22*(1.-smoothstep(0.,.004+px*.6,cr))*smoothstep(.52,.6,rkN(q*1.1+9.));
vec3 d0=p-vec3(${mn.join(",")}),d1=vec3(${mx.join(",")})-p;float ax=min(d0.x,d1.x),ay=min(d0.y,d1.y*1.3),az=min(d0.z,d1.z);
if(abs(n.x)>.6)ax=9.;if(abs(n.y)>.6)ay=9.;if(abs(n.z)>.6)az=9.;
float oc=(1.-${corner.toFixed(3)}*exp(-ax*2.6))*(1.-${corner.toFixed(3)}*exp(-ay*2.6))*(1.-${corner.toFixed(3)}*exp(-az*2.6));col*=oc;
rg=.93;ht=.0007*brush+.00035*fine+.0016*tr;`,
  );
}

/** A flat-woven rug: bands and stepped diamonds in worn madder, indigo and undyed wool. Its own frame: x across, z along. */
export function rugMaterial(THREE: typeof T, size: readonly [number, number], at: V): T.MeshStandardMaterial {
  return madeOf(
    THREE,
    "rug",
    `vec2 S=vec2(${(size[0] / 2).toFixed(4)},${(size[1] / 2).toFixed(4)});vec2 q=p.xz;q+=(vec2(rkN(q*7.),rkN(q*7.+31.))-.5)*.012;vec2 e=S-abs(q);float ed=min(e.x,e.y);
vec3 mad=vec3(.2,.045,.03),ind=vec3(.035,.05,.085),wool=vec3(.42,.34,.235),och=vec3(.3,.17,.05);
vec2 st=floor(q/.018)*.018;vec2 cell=vec2(.3,.36);vec2 c=abs(fract(st/cell+.5)-.5)*cell;float dm=c.x*1.2+c.y;
col=mad;col=mix(col,ind,step(dm,.135));col=mix(col,wool,step(dm,.105)*step(.085,dm));col=mix(col,och,step(dm,.05));
if(ed<.17){float b=fract((abs(e.x-e.y)>0.?(e.x<e.y?st.y:st.x):0.)/.09);col=ind;col=mix(col,wool,step(.05,ed)*step(ed,.12)*step(abs(b-.5),.5*smoothstep(.05,.12,ed)));if(ed<.022)col=mad*.7;}
float wv=rkN(vec2(q.x*900.,q.y*260.));float pk=1.-smoothstep(.0006,.003,px);float ab=rkF(q*vec2(5.,60.));col*=.78+.4*ab;col*=mix(1.,.75+.5*wv,pk);
float worn=smoothstep(.42,.72,rkF(q*2.3+5.));col=mix(col,dot(col,vec3(.33))*vec3(1.25,1.1,.9)+.02,.4*worn);
rg=1.;ht=.0011*wv*pk+.0012*sin(q.y*700.)*pk+.0015*rkF(q*9.);`,
    { at },
  );
}

// ---- things ----
type Mats = { book: (c: V) => T.Material; pages: T.Material; glaze: (c: V) => T.Material; brass: T.Material; dark: T.Material; glass: T.Material; paper: T.Material; tea: T.Material; wood: T.Material };
/** The small things' own materials, made once for a room. */
export function thingMats(THREE: typeof T): Mats {
  const std = (c: V, r: number, m = 0): T.MeshStandardMaterial => {
    const o = new THREE.MeshStandardMaterial({ roughness: r, metalness: m });
    o.color.setRGB(...c);
    return o;
  };
  const seen = new Map<string, T.Material>();
  const once = (k: string, f: () => T.Material): T.Material => {
    if (!seen.has(k)) seen.set(k, f());
    return seen.get(k)!;
  };
  return {
    book: (c) => once("b" + c.join(), () => cloth(THREE, "book" + c.join(), c, { ribs: 0.0009, side: THREE.FrontSide })),
    pages: madeOf(THREE, "pages", "float l=rkN(vec2(p.y*2600.,(p.x+p.z)*3.));float k=1.-smoothstep(.0002,.0012,px);col=vec3(.56,.47,.33)*(.86+.12*rkF(vec2(p.y*400.,p.x*2.)))*mix(1.,.72+.5*l,k);rg=.9;ht=.0002*l*k;"),
    glaze: (c) => once("g" + c.join(), () => madeOf(THREE, "glaze" + c.join(), `float s=step(.985,rkH(floor(p.xy*900.+p.z*700.)));col=vec3(${c.map((x) => x.toFixed(4)).join(",")})*(.88+.16*rkF(p.xy*23.+p.z*9.))*(1.-.35*s);rg=.24+.12*rkF(p.xy*60.);`)),
    brass: std([0.42, 0.27, 0.1], 0.38, 1),
    dark: std([0.018, 0.017, 0.016], 0.35),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x0c1520, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.72 }),
    paper: madeOf(THREE, "envelope", "col=vec3(.56,.5,.4)*(.92+.1*rkF(p.xz*30.));rg=.85;ht=.0002*rkF(p.xz*300.);"),
    tea: std([0.035, 0.012, 0.004], 0.06),
    wood: wood(THREE, "thing", { grain: "x", board: 0, dark: [0.1, 0.045, 0.02], light: [0.26, 0.13, 0.06], wear: 0.6, gloss: 0.42 }),
  };
}
export type Things = {
  group: T.Group;
  add(geo: T.BufferGeometry, m: T.Material, at: V, turn?: V, cast?: boolean): T.Mesh;
  /** A closed book lying down, its spine toward -x: [width, thickness, height] m. */
  book(size: V, c: V, at: V, turn: number): void;
  mug(at: V, turn: number, c: V): void;
  bottle(at: V): void;
  pen(at: V, turn: number): void;
  envelope(at: V, turn: number, size?: readonly [number, number]): void;
  pot(at: V, c: V): void;
  frame(at: V, turn: number): void;
};
/** A place for small things: metres, on a surface at y 0. */
export function things(THREE: typeof T, scale = ROOM_UPM): Things {
  const g = new THREE.Group();
  g.scale.setScalar(scale);
  const M = thingMats(THREE);
  const put = (to: T.Object3D, geo: T.BufferGeometry, m: T.Material, at: V, turn: V = [0, 0, 0], cast = true): T.Mesh => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(...at);
    o.rotation.set(...turn);
    o.castShadow = cast;
    o.receiveShadow = true;
    to.add(o);
    return o;
  };
  const box = (x: number, y: number, z: number): T.BufferGeometry => new THREE.BoxGeometry(x, y, z);
  const lathe = (p: number[][], seg = 40): T.BufferGeometry => new THREE.LatheGeometry(p.map((q) => new THREE.Vector2(q[0], q[1])), seg);
  const sub = (at: V, turn: number): T.Group => {
    const s = new THREE.Group();
    s.position.set(...at);
    s.rotation.y = turn;
    g.add(s);
    return s;
  };
  return {
    group: g,
    add: (geo, m, at, turn, cast) => put(g, geo, m, at, turn, cast),
    book([w, h, d], c, at, turn) {
      const s = sub(at, turn);
      const m = M.book(c);
      const t = 0.0026;
      put(s, box(w, t, d), m, [0, t / 2, 0]);
      put(s, box(w, t, d), m, [0, h - t / 2, 0]);
      put(s, box(w - 0.007, h - 2 * t, d - 0.008), M.pages, [-0.002, h / 2, 0]);
      const spine = new THREE.CylinderGeometry(h / 2, h / 2, d, 14, 1, false, Math.PI, Math.PI);
      spine.rotateX(Math.PI / 2).scale(0.5, 1, 1);
      put(s, spine, m, [-w / 2 + 0.001, h / 2, 0]);
      for (const z of [-0.33, 0.33]) put(s, box(0.0012, h * 0.7, 0.002), M.brass, [-w / 2 - h * 0.25, h / 2, z * d], [0, 0, 0], false);
    },
    mug(at, turn, c) {
      const s = sub(at, turn);
      const m = M.glaze(c);
      put(s, lathe([[0, 0], [0.031, 0], [0.034, 0.003], [0.0385, 0.03], [0.0405, 0.088], [0.0398, 0.0915], [0.0378, 0.0905], [0.0365, 0.075], [0.0355, 0.012], [0, 0.008]]), m, [0, 0, 0]);
      put(s, new THREE.CircleGeometry(0.0366, 32).rotateX(-Math.PI / 2), M.tea, [0, 0.074, 0], [0, 0, 0], false);
      put(s, new THREE.TorusGeometry(0.024, 0.0048, 12, 28, Math.PI * 1.12).rotateZ(-Math.PI * 0.56).scale(1, 1.18, 1.3), m, [0.0385, 0.047, 0]);
    },
    bottle(at) {
      const s = sub(at, 0.5);
      put(s, lathe([[0, 0], [0.026, 0], [0.0275, 0.002], [0.0275, 0.03], [0.024, 0.036], [0.013, 0.04], [0.0125, 0.046], [0, 0.046]], 28), M.glass, [0, 0, 0]);
      put(s, lathe([[0, 0.002], [0.0245, 0.002], [0.0245, 0.021], [0, 0.021]], 24), M.dark, [0, 0, 0], [0, 0, 0], false);
      put(s, lathe([[0, 0], [0.015, 0], [0.015, 0.012], [0.0135, 0.0145], [0, 0.0145]], 24), M.dark, [0.046, 0, 0.026]);
    },
    pen(at, turn) {
      const s = sub(at, turn);
      const r = (p: number[][], m: T.Material): void => {
        put(s, lathe(p, 20).rotateZ(-Math.PI / 2), m, [0, 0.0062, 0]);
      };
      r([[0, -0.066], [0.0042, -0.064], [0.0058, -0.03], [0.0062, 0.026], [0.0052, 0.036], [0, 0.036]], M.dark);
      r([[0.0063, 0.02], [0.0065, 0.021], [0.0065, 0.0245], [0.0063, 0.0255]], M.brass);
      r([[0.0046, 0.036], [0.0032, 0.05], [0.0008, 0.064], [0, 0.0645]], M.brass);
    },
    envelope(at, turn, [w, d] = [0.162, 0.114]) {
      const s = sub(at, turn);
      const sh = new THREE.PlaneGeometry(w, d, 12, 8).rotateX(-Math.PI / 2);
      const p = sh.getAttribute("position");
      for (let i = 0; i < p.count; i++) p.setY(i, 0.0012 + 0.0035 * Math.pow(Math.abs(p.getX(i)) / (w / 2), 3) * (0.5 + 0.5 * Math.sign(p.getZ(i) + 0.01)));
      sh.computeVertexNormals();
      put(s, sh, M.paper, [0, 0, 0]);
      put(s, new THREE.PlaneGeometry(0.02, 0.024).rotateX(-Math.PI / 2), M.book([0.2, 0.05, 0.035]), [w / 2 - 0.017, 0.0032, -d / 2 + 0.02], [0, 0, 0], false);
      for (const [y, l] of [[0.004, 0.07], [0.014, 0.055], [0.024, 0.062]] as const) put(s, new THREE.PlaneGeometry(l, 0.0009).rotateX(-Math.PI / 2), M.dark, [0.004, 0.0022, y], [0, 0.02, 0], false);
    },
    pot(at, c) {
      const s = sub(at, 0);
      put(s, lathe([[0, 0], [0.034, 0], [0.036, 0.004], [0.037, 0.098], [0.0355, 0.1], [0.034, 0.098], [0.0335, 0.01], [0, 0.008]]), M.glaze(c), [0, 0, 0]);
      const st: [number, number, number, T.Material][] = [[0.2, 0.3, 0.165, M.wood], [-0.24, 1.7, 0.17, M.book([0.22, 0.13, 0.03])], [0.19, 3.0, 0.155, M.dark], [-0.17, 4.4, 0.18, M.wood], [0.22, 5.3, 0.15, M.brass]];
      for (const [tilt, a, l, m] of st) {
        const o = put(s, new THREE.CylinderGeometry(0.0034, 0.0034, l, 8), m, [Math.cos(a) * 0.017 + Math.cos(a) * tilt * 0.03, 0.008 + l / 2, Math.sin(a) * 0.017]);
        o.rotation.set(Math.sin(a) * tilt, 0, -Math.cos(a) * tilt);
      }
    },
    frame(at, turn) {
      const s = sub(at, turn);
      const tilt = new THREE.Group();
      tilt.rotation.x = -0.2;
      s.add(tilt);
      const [w, h, b] = [0.12, 0.16, 0.013];
      for (const [x, y, sx, sy] of [[0, b / 2, w, b], [0, h - b / 2, w, b], [-w / 2 + b / 2, h / 2, b, h - 2 * b], [w / 2 - b / 2, h / 2, b, h - 2 * b]] as const) put(tilt, box(sx, sy, 0.012), M.wood, [x, y, 0]);
      put(tilt, new THREE.PlaneGeometry(w - 2 * b, h - 2 * b), photo(THREE), [0, h / 2, 0.001]);
      put(tilt, box(w - 0.006, h - 0.006, 0.003), M.dark, [0, h / 2, -0.004]);
      put(s, box(0.03, 0.11, 0.002), M.dark, [0, 0.053, -0.045], [0.32, 0, 0]);
    },
  };
}
/** An old photograph: two people at a sea wall, in browns, behind glass. */
function photo(THREE: typeof T): T.Material {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.16 });
  m.name = "Room:photo";
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vPh;").replace("#include <fog_vertex>", "vPh=uv;\n#include <fog_vertex>");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vPh;" + NOISE).replace(
      "#include <map_fragment>",
      `{vec2 q=vPh;float v=mix(.5,.72,q.y)+.1*(rkF(q*4.)-.5);v=mix(v,.34,1.-smoothstep(.4,.42,q.y));v=mix(v,.46+.1*rkN(q*vec2(9.,40.)),1.-smoothstep(.24,.25,q.y));
for(int i=0;i<2;i++){float f=float(i);vec2 c=q-vec2(.4+.2*f,.0);float hd=length((c-vec2(0.,.62-.05*f))*vec2(1.,.72))-.062;float w=.06+.07*smoothstep(.56,.3,c.y)+.03*f*smoothstep(.3,.05,c.y);float bd=max(abs(c.x)-w,c.y-.55+.05*f);v=mix(v,.12+.1*f+.06*rkN(q*30.),1.-smoothstep(-.004,.006,bd));v=mix(v,.6,1.-smoothstep(-.004,.006,hd));}
float e=min(min(q.x,1.-q.x),min(q.y,1.-q.y)*1.3);v=mix(.8,v,smoothstep(.05,.055,e));diffuseColor.rgb=vec3(1.,.82,.6)*v*v*.7;}`,
    );
  };
  m.customProgramCacheKey = () => "bar02|room|photo";
  return m;
}

/** A hanging curtain, folds down its length: `w` wide, `h` high, gathered to `folds`; its top at y 0, x from 0 to w. A fixed seed. */
export function curtainGeometry(THREE: typeof T, w: number, h: number, folds: number, seed: number, deep = 0.035): T.BufferGeometry {
  const nx = folds * 12;
  const ny = 24;
  const g = new THREE.PlaneGeometry(w, h, nx, ny);
  const p = g.getAttribute("position");
  const hash = (i: number): number => {
    const v = Math.sin(i * 12.9898 + seed * 78.233) * 43758.5453;
    return v - Math.floor(v);
  };
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) / w + 0.5;
    const v = 0.5 - p.getY(i) / h;
    const c = u * folds;
    const k = Math.floor(c);
    const a = 0.6 + 0.8 * (hash(k) + (hash(k + 1) - hash(k)) * (c - k));
    const drift = 0.35 * Math.sin(v * 2.1 + hash(k) * 6) * v;
    const s = Math.sin((c + drift) * Math.PI * 2 + 0.7 * Math.sin(c * 1.9 + seed));
    p.setXYZ(i, u * w + 0.012 * Math.cos((c + drift) * Math.PI * 2), -v * h, deep * a * (0.55 + 0.6 * v) * s + 0.012 * v * Math.sin(u * 5 + seed));
  }
  g.computeVertexNormals();
  return g;
}

/** A plain wooden kitchen chair, metres, its seat's middle over the origin, facing +z. */
export function chair(THREE: typeof T, m: { x: T.Material; y: T.Material; z: T.Material }): T.Group {
  const g = new THREE.Group();
  const rod = (a: V, b: V, r0: number, r1: number, mat: T.Material): void => {
    const A = new THREE.Vector3(...a);
    const d = new THREE.Vector3(...b).sub(A);
    const o = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, d.length(), 14, 1), mat);
    o.position.copy(A).addScaledVector(d, 0.5);
    o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    o.castShadow = o.receiveShadow = true;
    g.add(o);
  };
  const seat = new THREE.Shape();
  const [hw, hd, r] = [0.205, 0.2, 0.06];
  seat.moveTo(-hw + r, -hd).lineTo(hw - r, -hd).quadraticCurveTo(hw, -hd, hw, -hd + r).lineTo(hw + 0.01, hd - r).quadraticCurveTo(hw, hd, hw - r, hd).lineTo(-hw + r, hd).quadraticCurveTo(-hw, hd, -hw - 0.01, hd - r).lineTo(-hw, -hd + r).quadraticCurveTo(-hw, -hd, -hw + r, -hd);
  const sg = new THREE.ExtrudeGeometry(seat, { depth: 0.024, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 3, curveSegments: 8 }).rotateX(Math.PI / 2);
  const so = new THREE.Mesh(sg, m.x);
  so.position.y = 0.45;
  so.castShadow = so.receiveShadow = true;
  g.add(so);
  for (const x of [-1, 1]) {
    rod([x * 0.19, 0, 0.19], [x * 0.165, 0.43, 0.15], 0.013, 0.019, m.y);
    rod([x * 0.19, 0, -0.21], [x * 0.165, 0.43, -0.155], 0.013, 0.019, m.y);
    rod([x * 0.17, 0.44, -0.17], [x * 0.19, 0.9, -0.255], 0.016, 0.012, m.y);
    rod([x * 0.18, 0.17, 0.175], [x * 0.18, 0.15, -0.19], 0.009, 0.009, m.z);
  }
  rod([-0.175, 0.24, 0.172], [0.175, 0.24, 0.172], 0.009, 0.009, m.x);
  for (const [y, h] of [[0.86, 0.07], [0.66, 0.045]] as const) {
    const s = new THREE.BoxGeometry(0.37, h, 0.014, 12, 1, 1);
    const p = s.getAttribute("position");
    for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) - 0.028 * (1 - Math.pow(p.getX(i) / 0.185, 2)));
    s.computeVertexNormals();
    const o = new THREE.Mesh(s, m.x);
    o.position.set(0, y, -0.17 - ((y - 0.44) / 0.46) * 0.085);
    o.rotation.x = -0.18;
    o.castShadow = o.receiveShadow = true;
    g.add(o);
  }
  return g;
}
