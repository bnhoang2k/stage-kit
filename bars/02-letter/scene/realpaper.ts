// The letter under `?look=real` (paper.ts makePaper with `real`): the same sheet and the same three folds, but bent, creased and thin.
// paper.ts moves a handful of corners; here every face between them is a fine mesh, so a sheet can curl, a wing can bow and a hull can
// belly out. The two faces stand a paper's thickness apart with the cut edge drawn between them. Its shader gives it the marks of its
// folds, ink that stays readable, light that comes through from a lamp behind it, and damp that climbs from the water. Every number is
// by eye. A pure function of the fold it is given: no clock, no state.
import type * as T from "three";
import type { Fold, Paper } from "./paper.js";
import type { PictureSet, Skin } from "./surfaces.js";

type P3 = [number, number, number];
type Op = { move: number[]; axis: [number, number]; angle: number; from: number; to: number };
export type SheetForm = { flat: P3[]; polys: number[][]; ops?: Op[]; goal?: P3[] };
type FormName = Fold["form"];

const LEN = 1.294;
const H = LEN / 2;
const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (a: number, b: number, x: number): number => {
  const u = clamp01((x - a) / (b - a));
  return u * u * (3 - 2 * u);
};
const ease = (t: number, a: number, b: number): number => {
  const x = clamp01((t - a) / (b - a));
  return x * x * x * (x * (x * 6 - 15) + 10);
};

/** The sheet's thickness (the sheet is 1 wide). A real sheet is about 0.0005; this is as thin as still shows an edge. */
const THICK = 0.0014;
/** The boat's own shape, on paper.ts boatForm's points: bow, stern, the keel's two ends, then for each side the gunwale's middle and, at
 * bow and stern, the inner fold's foot and the peak. A broad shallow hull with raised ends round one closed peak. */
export const REAL_BOAT = { beam: 0.29, rail: 0.2, tip: [0.36, 0.7], keel: 0.33, peak: 0.5, foot: [0.09, 0.27], belly: 0.016 } as const;
/** How far the sheet between the rail and the peak falls in, and down, where it is most (four times its share there). */
const HOLLOW = [0.4, 0.34] as const;
/** How deep the keel sits under the water, in the sheet's own units: a little over a third of the hull's depth. */
export const REAL_DRAUGHT = 0.078;

/** Half the space between the boat's two sides at its middle: closed, or the light behind it shows as a white seam. */
const GAP = 0.0004;
export function realBoatGoal(): P3[] {
  const B = REAL_BOAT;
  const out: P3[] = [[0, B.tip[0], -B.tip[1]], [0, B.tip[0], B.tip[1]], [0, 0, -B.keel], [0, 0, B.keel]];
  for (const s of [1, -1]) out.push([s * B.beam, B.rail, 0], [s * GAP, B.foot[0], -B.foot[1]], [s * GAP, B.peak, -0.012], [s * GAP, B.foot[0], B.foot[1]], [s * GAP, B.peak, 0.012]);
  return out;
}

type Fine = {
  f: SheetForm;
  coarse: Float32Array;
  /** One entry for each place on the sheet: its three corners and their shares. */
  at: Int32Array;
  w: Float32Array;
  flat: Float32Array;
  pos: Float32Array;
  nu: Float32Array;
  /** The drawn vertices (each face its own, so a crease stays a crease): which place each one is, and the triangles. */
  of: Int32Array;
  idx: Uint32Array;
  crease: Uint8Array;
  rim: Int32Array;
  front: T.BufferAttribute;
  back: T.BufferAttribute;
  normal: T.BufferAttribute;
  edge: T.BufferAttribute;
  edgeN: T.BufferAttribute;
  node: T.Group;
  geos: T.BufferGeometry[];
};

/** How far the sheet stands off its flat faces at (x, z), along the face's own normal. */
function curl(form: FormName, x: number, z: number, k: number, bend: Required<NonNullable<Fold["bend"]>>): number {
  const ax = Math.abs(x);
  const r = Math.min((x * x) / 0.25 + (z * z) / (H * H), 2) / 2;
  // Lying flat: the corners lift, one more than the others, and the sheet is never quite level.
  const lying = (1 - 0.86 * bend.limp) * 0.042 * r * r * (1 + 0.5 * Math.sin(x * 3.1 + z * 2.3 + 0.8)) + 0.005 * Math.sin(x * 7 + 1) * Math.sin(z * 5.2 + 0.4) + 0.004;
  const u = x * Math.cos(bend.turn) + z * Math.sin(bend.turn);
  const loose = bend.cup * (u * u * 4 - 0.45) + bend.wave * Math.sin(u * 5.2 + bend.turn * 3);
  if (form === "plane") {
    let X = ax;
    let Z = z + H;
    let s = 1;
    if (Z < X) {
      [X, Z] = [Z, X];
      s = -1;
    }
    s *= smooth(0, 0.07, Math.abs(X - Z));
    const wing = Math.max((X - 0.13) / 0.37, 0);
    const bow = s * (0.014 * wing * wing - 0.008 * Math.sin(Math.PI * Math.min(wing, 1)) + 0.006 * wing * Math.sin(Z * 9));
    return (lying + loose) * (1 - ease(k, 0, 0.4)) + bow * ease(k, 0.5, 1);
  }
  if (form === "boat") return (lying + loose) * (1 - ease(k, 0, 0.7)) + 0.0025 * Math.sin(x * 21 + z * 9) * Math.sin(z * 17) * ease(k, 0.4, 1);
  // The half fold: the sheet stays a little sprung along its crease.
  return (lying + loose) * (1 - 0.8 * ease(k, 0.2, 1)) + ease(k, 0.3, 1) * (0.004 * Math.sin(Math.min(Math.abs(z) / H, 1) * Math.PI) + 0.022 * (x + 0.5) * (x + 0.5) * Math.min(Math.abs(z) / H, 1) ** 2);
}

/** Where the folds have marked the sheet, as a picture on its own texture coordinates: red the plane's, green the boat's, blue the
 * letter's first fold in three and the last one in half. Each line wanders and wears unevenly. */
function creasePicture(THREE: typeof T, forms: Record<FormName, SheetForm>): T.DataTexture {
  const w = 512;
  const h = 660;
  const px = new Uint8Array(w * h * 4);
  const hash = (i: number, k: number): number => {
    const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
    return v - Math.floor(v);
  };
  const noise = (v: number, k: number): number => {
    const i = Math.floor(v);
    const f = v - i;
    return hash(i, k) + (hash(i + 1, k) - hash(i, k)) * f * f * (3 - 2 * f);
  };
  const line = (a: readonly [number, number], b: readonly [number, number], ch: number, seed: number, deep: number): void => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 1e-3) return;
    const nx = -(b[1] - a[1]) / L;
    const nz = (b[0] - a[0]) / L;
    const n = Math.ceil(L * w * 1.6);
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      const off = 0.0018 * (noise(u * L * 24, seed) - 0.5);
      const worn = deep * (0.45 + 0.75 * noise(u * L * 38, seed + 3));
      const x = ((a[0] + (b[0] - a[0]) * u + nx * off + 0.5) * w) | 0;
      const y = ((0.5 - (a[1] + (b[1] - a[1]) * u + nz * off) / LEN) * h) | 0;
      for (let dy = -4; dy <= 4; dy++)
        for (let dx = -4; dx <= 4; dx++) {
          const X = x + dx;
          const Y = y + dy;
          if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
          const g = Math.round(255 * worn * Math.exp(-(dx * dx + dy * dy) / 3.6));
          const o = (Y * w + X) * 4 + ch;
          if (g > px[o]!) px[o] = g;
        }
    }
  };
  let seed = 1;
  for (const [name, ch] of [["plane", 0], ["boat", 1]] as const) {
    const f = forms[name];
    for (const p of f.polys)
      for (let i = 0; i < p.length; i++) {
        const a = f.flat[p[i]!]!;
        const b = f.flat[p[(i + 1) % p.length]!]!;
        const rim = (Math.abs(a[0]) > 0.499 && Math.abs(b[0] - a[0]) < 1e-3) || (Math.abs(a[2]) > H - 1e-3 && Math.abs(b[2] - a[2]) < 1e-3);
        if (!rim) line([a[0], a[2]], [b[0], b[2]], ch, seed++ * 7, name === "plane" ? 0.8 : 0.65);
      }
  }
  line([-0.5, 0.02], [0.5, 0.02], 2, 501, 0.9);
  line([-0.5, -LEN / 6 - 0.03], [0.5, -LEN / 6 - 0.025], 2, 511, 0.55);
  line([-0.5, LEN / 6 + 0.02], [0.5, LEN / 6 + 0.028], 2, 521, 0.5);
  const t = new THREE.DataTexture(px, w, h, THREE.RGBAFormat);
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

/** The sheet's own light and marks, on both faces. `wet`: the water's level (world y), on, how high the damp climbs (units), damp all
 * over. `thru`: how much of a light behind the sheet comes through it. `ink`: how much the writing is strengthened. */
/** `out`: a bright opening the sheet is seen against (the culvert's end): its place, and how strong its light is. */
export type PaperU = { uPpOut: { value: T.Vector4 }; uPpOutC: { value: T.Color }; uPpWet: { value: T.Vector4 }; uPpK: { value: T.Vector4 }; uPpCr: { value: T.Vector3 }; uPpTex: { value: T.Texture } };

const SHEET_DECL = /* glsl */ `
varying vec3 vPpW;uniform vec4 uPpWet;uniform vec4 uPpK;uniform vec3 uPpCr;uniform sampler2D uPpTex;uniform vec4 uPpOut;uniform vec3 uPpOutC;uniform sampler2D uPpInk;vec3 ppBack=vec3(0.);float ppCr=0.;float ppWet=0.;float ppThin=1.;vec3 ppOwn=vec3(1.);
float ppH(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float ppN(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(ppH(i),ppH(i+vec2(1.,0.)),f.x),mix(ppH(i+vec2(0.,1.)),ppH(i+vec2(1.,1.)),f.x),f.y);}
`;

function sheetMaterial(THREE: typeof T, set: PictureSet, side: T.Side, u: PaperU, ink: T.Texture | null = null): T.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ map: set.color, normalMap: set.normal, roughnessMap: set.rough, roughness: 1, side });
  m.normalScale.setScalar(0.55);
  m.name = "RealPaper";
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u, { uPpInk: { value: ink } });
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vPpW;")
      .replace("#include <fog_vertex>", "vPpW=(modelMatrix*vec4(transformed,1.)).xyz;\n#include <fog_vertex>");
    // The light that falls on the far face comes through, unshadowed by the sheet itself: taken before each light's own shadow.
    let lights = THREE.ShaderChunk.lights_fragment_begin;
    for (const kind of ["getPointLightInfo( pointLight, geometryPosition, directLight );", "getSpotLightInfo( spotLight, geometryPosition, directLight );"]) {
      if (!lights.includes(kind)) throw new Error("bar 02: three's light chunk changed (realpaper.ts): " + kind);
      lights = lights.replace(kind, kind + "\nppBack+=directLight.color*max(-dot(geometryNormal,directLight.direction),0.);");
    }
    {
      // The sun's share only where uPpK.w lets it (the open coast): elsewhere a house may stand between.
      const kind = "getDirectionalLightInfo( directionalLight, directLight );";
      if (!lights.includes(kind)) throw new Error("bar 02: three's light chunk changed (realpaper.ts): " + kind);
      lights = lights.replace(kind, kind + "\nppBack+=uPpK.w*directLight.color*max(-dot(geometryNormal,directLight.direction),0.);");
    }
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\n" + SHEET_DECL)
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
{vec2 q=vMapUv;float l=dot(diffuseColor.rgb/max(diffuse,vec3(.004)),vec3(.2126,.7152,.0722))/.78;
  diffuseColor.rgb*=mix(1.,pow(min(l,1.),1.9),uPpK.y);
  // The sheet is not one flat white: soft clouds in the pulp, a few flecks, yellower toward its handled edges.
  float cl=ppN(q*vec2(5.,6.))*.6+ppN(q*vec2(17.,21.))*.4;float e=min(min(q.x,1.-q.x),min(q.y,1.-q.y)*1.29);
  diffuseColor.rgb*=.93+.1*cl;diffuseColor.rgb*=mix(vec3(.93,.885,.8),vec3(1.),smoothstep(0.,.1,e+.03*cl));
  diffuseColor.rgb*=1.-.1*step(.9965,ppH(floor(q*vec2(700.,900.))));
  ${ink ? "float il=dot(texture2D(uPpInk,q).rgb,vec3(.2126,.7152,.0722))/.78;diffuseColor.rgb*=mix(.7,1.,smoothstep(.2,.95,il)); // the writing on the other face, faint through the sheet" : ""}
  ppThin=1.+.9*(1.-smoothstep(.0,.07,e));
  vec3 cr=texture2D(uPpTex,q).rgb*uPpCr;ppCr=max(cr.r,max(cr.g,cr.b));
  // A worn crease: its fibres stand up pale and a little grey dirt sits in it.
  diffuseColor.rgb*=1.-.09*ppCr;diffuseColor.rgb+=.03*ppCr*ppCr*diffuse;ppOwn=diffuseColor.rgb/max(diffuse,vec3(.004));
  if(uPpWet.y>.5){float rag=ppN(q*vec2(26.,30.))*.65+ppN(q*vec2(71.,64.))*.35;float dy=vPpW.y-uPpWet.x;
    ppWet=1.-smoothstep(uPpWet.z*.25,uPpWet.z*(.6+.9*rag),dy);}
  ppWet=max(ppWet,uPpWet.w*(.35+.3*cl));diffuseColor.rgb*=mix(vec3(1.),vec3(.52,.5,.46),ppWet);}`,
      )
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor=mix(max(roughnessFactor,.72),.26,ppWet);")
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
{vec3 sp=-vViewPosition;vec3 dx=dFdx(sp),dy=dFdy(sp);float spx=max(length(dx)+length(dy),1e-6);vec2 dh=clamp(vec2(dFdx(ppCr),dFdy(ppCr))*uPpK.z,vec2(-.6*spx),vec2(.6*spx));
  vec3 r1=cross(dy,normal),r2=cross(normal,dx);float det=dot(dx,r1);vec3 g=sign(det)*(dh.x*r1+dh.y*r2);vec3 bn=abs(det)*normal-g;if(dot(bn,bn)>0.)normal=normalize(bn);}`,
      )
      .replace("#include <lights_fragment_begin>", lights)
      .replace(
        "#include <lights_fragment_end>",
        `#include <lights_fragment_end>
reflectedLight.directDiffuse+=ppBack*uPpK.x*mix(1.,1.5,ppWet)*ppThin*vec3(1.,.86,.66)*BRDF_Lambert(material.diffuseColor);
if(uPpOut.w>0.){vec3 ol=uPpOut.xyz-vPpW;float od=length(ol);vec3 on=inverseTransformDirection(normal,viewMatrix);float oc=dot(on,ol/od);
  // The culvert's end lights the far side, and comes through the paper: each fold it crosses is a layer more.
  reflectedLight.directDiffuse+=ppOwn*uPpOut.w*uPpOutC*(max(oc,0.)+(.05+.34*max(-oc,0.))*ppThin*mix(1.,.8,ppCr)*vec3(1.,.9,.74))/(1.+.5*od*od);}`,
      );
  };
  m.customProgramCacheKey = () => "bar02|realpaper" + (ink ? "|back" : "");
  return m;
}

/** The shade under the sheet on the plane it lies over or near: dark where they touch, softer and fainter as it lifts. `p` a place on
 * the plane, `n` its normal, `to` toward the light (the shade falls the other way), `k` how strong. */
export type Ground = { p: readonly [number, number, number]; n: readonly [number, number, number]; to: readonly [number, number, number]; k: number };
const SIDES = 16;
const COS = Float64Array.from({ length: SIDES }, (_, k) => Math.cos((k * 2 * Math.PI) / SIDES));
const SIN = Float64Array.from({ length: SIDES }, (_, k) => Math.sin((k * 2 * Math.PI) / SIDES));
function groundShade(THREE: typeof T): { mesh: T.Mesh; set(g: Ground | null, pos: Float32Array, m: T.Matrix4, size: number): void; dispose(): void } {
  const u = {
    uC: { value: new THREE.Vector3() },
    uA: { value: new THREE.Vector3(1, 0, 0) },
    uB: { value: new THREE.Vector3(0, 0, 1) },
    uH: { value: new Float32Array(SIDES) },
    /** The half size drawn, the contact's width, the soft shade's width and how strong it is. */
    uS: { value: new THREE.Vector4(1, 0.01, 0.1, 0) },
    uOff: { value: new THREE.Vector3() },
  };
  const mat = new THREE.ShaderMaterial({
    // Drawn with the solid things, after the ground and before the sheet, so the sheet always covers it; alpha is left as it was.
    blending: THREE.CustomBlending,
    blendSrc: THREE.SrcAlphaFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
    depthWrite: false,
    fog: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -8,
    uniforms: u,
    vertexShader: "attribute vec2 corner;varying vec2 vQ;uniform vec3 uC,uA,uB;uniform vec4 uS;void main(){vQ=corner*uS.x;gl_Position=projectionMatrix*viewMatrix*vec4(uC+uA*vQ.x+uB*vQ.y,1.);}",
    // The sheet's outline on the plane as the lines that touch it from SIDES sides.
    fragmentShader: `varying vec2 vQ;uniform float uH[${SIDES}];uniform vec4 uS;uniform vec3 uOff;
float d(vec2 q){float m=-1e3;for(int i=0;i<${SIDES};i++){float a=float(i)*${((2 * Math.PI) / SIDES).toFixed(7)};m=max(m,dot(q,vec2(cos(a),sin(a)))-uH[i]);}return m;}
void main(){float c=1.-smoothstep(-uS.y,uS.y*1.6,d(vQ));float s=1.-smoothstep(-uS.z*.9,uS.z,d(vQ-uOff.xy));gl_FragColor=vec4(.004,.0035,.004,uS.w*(1.-(1.-.62*c*uOff.z)*(1.-.5*s)));}`,
  });
  mat.name = "RealPaperShade";
  // Its corners are not called `position`, so nothing that measures the letter counts them (the lens's own box, src/lens/focus.ts subjectBox).
  const g = new THREE.BufferGeometry();
  g.setAttribute("corner", new THREE.BufferAttribute(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), 2));
  g.setIndex([0, 1, 2, 2, 1, 3]);
  mat.side = THREE.DoubleSide;
  const mesh = new THREE.Mesh(g, mat);
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.renderOrder = 1;
  const v = new THREE.Vector3();
  const c = new THREE.Vector3();
  const n = new THREE.Vector3();
  const to = new THREE.Vector3();
  return {
    mesh,
    set(gr, pos, m, size) {
      mesh.visible = !!gr && gr.k > 0.01;
      if (!gr || !mesh.visible) return;
      n.set(...gr.n);
      const [A, B, C] = [u.uA.value, u.uB.value, u.uC.value];
      A.setFromMatrixColumn(m, 0).addScaledVector(n, -A.dot(n)).normalize();
      B.crossVectors(A, n).normalize();
      c.setFromMatrixPosition(m);
      const high = v.copy(c).sub(to.set(...gr.p)).dot(n);
      C.copy(c).addScaledVector(n, -high + size * (size < 0.5 ? 0.03 : 0.006));
      const h = u.uH.value.fill(-1e3);
      let mean = 0;
      // Every third place is enough for the outline: a fine sheet has over a thousand, and this runs on every step.
      const e = m.elements;
      let seen = 0;
      for (let i = 0; i < pos.length; i += 9) {
        const [px, py, pz] = [pos[i]!, pos[i + 1]!, pos[i + 2]!];
        const wx = e[0]! * px + e[4]! * py + e[8]! * pz + e[12]! - C.x;
        const wy = e[1]! * px + e[5]! * py + e[9]! * pz + e[13]! - C.y;
        const wz = e[2]! * px + e[6]! * py + e[10]! * pz + e[14]! - C.z;
        const x = wx * A.x + wy * A.y + wz * A.z;
        const y = wx * B.x + wy * B.y + wz * B.z;
        mean += Math.max(wx * n.x + wy * n.y + wz * n.z, 0);
        seen++;
        for (let k = 0; k < SIDES; k++) {
          const d = x * COS[k]! + y * SIN[k]!;
          if (d > h[k]!) h[k] = d;
        }
      }
      mean /= seen;
      to.set(...gr.to).normalize();
      const lean = Math.max(to.dot(n), 0.25);
      const soft = size * 0.035 + mean * 0.8;
      u.uOff.value.set((-to.dot(A) / lean) * mean, (-to.dot(B) / lean) * mean, Math.max(1 - mean / (size * 0.16), 0));
      u.uS.value.set(Math.max(...h) + soft * 1.2 + mean * 3, size * 0.012, soft, gr.k / (1 + (mean / (size * 0.5)) ** 2));
    },
    dispose() {
      g.dispose();
      mat.dispose();
    },
  };
}

/** Builds the fine sheet. `forms`: paper.ts's three folds; the boat takes its own goal here. */
export function makeRealPaper(THREE: typeof T, skin: Skin, forms: Record<FormName, SheetForm>): Paper {
  const group = new THREE.Group();
  const u: PaperU = {
    uPpOut: { value: new THREE.Vector4() },
    uPpOutC: { value: new THREE.Color(0.8, 0.93, 1) },
    uPpWet: { value: new THREE.Vector4(0, 0, 0.01, 0) },
    uPpK: { value: new THREE.Vector4(0.3, 1, 0.0007, 0) },
    uPpCr: { value: new THREE.Vector3(0, 0, 0.5) },
    uPpTex: { value: creasePicture(THREE, forms) },
  };
  const faces = [sheetMaterial(THREE, skin.front, THREE.FrontSide, u), sheetMaterial(THREE, skin.back, THREE.BackSide, u, skin.front.color)] as const;
  const cut = new THREE.MeshStandardMaterial({ color: 0xe6dcc8, roughness: 0.95, side: THREE.DoubleSide });
  cut.name = "RealPaperEdge";
  const built = {} as Record<FormName, Fine>;
  for (const name of ["plane", "boat", "half"] as const) {
    // The half fold turns the sheet's other half over than the take's does: the real letter goes under the door the other way about (take.ts
    // pose), and its fold, not its open edge, must face the camera behind it.
    const f: SheetForm = name === "boat" ? { ...forms.boat, goal: realBoatGoal() } : name === "half" ? { ...forms.half, ops: forms.half.ops!.map((o) => ({ ...o, move: [4, 5], angle: -o.angle })) } : forms.plane;
    const N = name === "half" ? 18 : 10;
    const ids = new Map<string, number>();
    const at: number[] = [];
    const w: number[] = [];
    const flat: number[] = [];
    const of: number[] = [];
    const idx: number[] = [];
    const seenBy: number[] = [];
    f.polys.forEach((q0, pi) => {
      let turn = 0;
      for (let i = 0; i < q0.length; i++) {
        const a = f.flat[q0[i]!]!;
        const b = f.flat[q0[(i + 1) % q0.length]!]!;
        turn += a[2] * b[0] - a[0] * b[2];
      }
      const p = turn >= 0 ? q0 : [...q0].reverse();
      const mine = new Map<number, number>();
      const vert = (c: readonly [number, number, number], i: number, j: number): number => {
        const s = [(N - i - j) / N, i / N, j / N] as const;
        const x = c.reduce((a, v, k) => a + f.flat[v]![0] * s[k]!, 0);
        const z = c.reduce((a, v, k) => a + f.flat[v]![2] * s[k]!, 0);
        const key = Math.round(x * 1e5) + "," + Math.round(z * 1e5);
        let id = ids.get(key);
        if (id === undefined) {
          id = flat.length / 2;
          ids.set(key, id);
          flat.push(x, z);
          at.push(...c);
          w.push(...s);
          seenBy.push(0);
        }
        let v = mine.get(id);
        if (v === undefined) {
          v = of.length;
          of.push(id);
          mine.set(id, v);
          seenBy[id]! += 1;
        }
        return v;
      };
      void pi;
      for (let t = 1; t + 1 < p.length; t++) {
        const c = [p[0]!, p[t]!, p[t + 1]!] as const;
        for (let i = 0; i < N; i++)
          for (let j = 0; j < N - i; j++) {
            idx.push(vert(c, i, j), vert(c, i + 1, j), vert(c, i, j + 1));
            if (i + j < N - 1) idx.push(vert(c, i + 1, j), vert(c, i + 1, j + 1), vert(c, i, j + 1));
          }
      }
    });
    // The sheet's cut edge: the fine edges that lie along it, as pairs of places.
    const rim: number[] = [];
    const onRim = (a: number, b: number): boolean => {
      const [xa, za, xb, zb] = [flat[a * 2]!, flat[a * 2 + 1]!, flat[b * 2]!, flat[b * 2 + 1]!];
      return (Math.abs(Math.abs(xa) - 0.5) < 1e-4 && Math.abs(xa - xb) < 1e-4) || (Math.abs(Math.abs(za) - H) < 1e-4 && Math.abs(za - zb) < 1e-4);
    };
    for (let i = 0; i < idx.length; i += 3)
      for (let e = 0; e < 3; e++) {
        const a = of[idx[i + e]!]!;
        const b = of[idx[i + ((e + 1) % 3)]!]!;
        if (onRim(a, b)) rim.push(a, b);
      }
    const nv = of.length;
    const front = new THREE.BufferAttribute(new Float32Array(nv * 3), 3);
    const back = new THREE.BufferAttribute(new Float32Array(nv * 3), 3);
    const normal = new THREE.BufferAttribute(new Float32Array(nv * 3), 3);
    const edge = new THREE.BufferAttribute(new Float32Array(rim.length * 2 * 3), 3);
    const edgeN = new THREE.BufferAttribute(new Float32Array(rim.length * 2 * 3), 3);
    const uv = new THREE.Float32BufferAttribute(of.flatMap((i) => [flat[i * 2]! + 0.5, 0.5 - flat[i * 2 + 1]! / LEN]), 2);
    const node = new THREE.Group();
    const geos: T.BufferGeometry[] = [];
    for (const [k, attr] of [front, back].entries()) {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", attr);
      g.setAttribute("normal", normal);
      g.setAttribute("uv", uv);
      g.setIndex(idx);
      const o = new THREE.Mesh(g, faces[k]!);
      o.frustumCulled = false;
      o.castShadow = o.receiveShadow = true;
      o.renderOrder = 2;
      node.add(o);
      geos.push(g);
    }
    const eg = new THREE.BufferGeometry();
    eg.setAttribute("position", edge);
    eg.setAttribute("normal", edgeN);
    const ei: number[] = [];
    for (let i = 0; i < rim.length / 2; i++) ei.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2);
    eg.setIndex(ei);
    const eo = new THREE.Mesh(eg, cut);
    eo.frustumCulled = false;
    eo.receiveShadow = true;
    eo.renderOrder = 2;
    node.add(eo);
    geos.push(eg);
    group.add(node);
    const n = flat.length / 2;
    built[name] = {
      f, coarse: new Float32Array(f.flat.length * 3), at: Int32Array.from(at), w: Float32Array.from(w), flat: Float32Array.from(flat), pos: new Float32Array(n * 3), nu: new Float32Array(n * 3),
      of: Int32Array.from(of), idx: Uint32Array.from(idx), crease: Uint8Array.from(seenBy), rim: Int32Array.from(rim), front, back, normal, edge, edgeN, node, geos,
    };
  }

  const q = new THREE.Quaternion();
  const ax = new THREE.Vector3();
  const o = new THREE.Vector3();
  const v = new THREE.Vector3();
  const none = { cup: 0, turn: 0, wave: 0, limp: 0 };
  let last = "";
  let now = built.half;
  const shade = groundShade(THREE);
  group.add(shade.mesh);
  /** Adds each triangle's normal onto its places (`by` null) or onto its drawn vertices. */
  const normals = (b: Fine, out: Float32Array, byPlace: boolean): void => {
    out.fill(0);
    const p = b.pos;
    for (let i = 0; i < b.idx.length; i += 3) {
      const [ia, ib, ic] = [b.idx[i]!, b.idx[i + 1]!, b.idx[i + 2]!];
      const [pa, pb, pc] = [b.of[ia]! * 3, b.of[ib]! * 3, b.of[ic]! * 3];
      const ux = p[pb]! - p[pa]!, uy = p[pb + 1]! - p[pa + 1]!, uz = p[pb + 2]! - p[pa + 2]!;
      const wx = p[pc]! - p[pa]!, wy = p[pc + 1]! - p[pa + 1]!, wz = p[pc + 2]! - p[pa + 2]!;
      const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
      for (const k of byPlace ? [pa, pb, pc] : [ia * 3, ib * 3, ic * 3]) {
        out[k]! += nx;
        out[k + 1]! += ny;
        out[k + 2]! += nz;
      }
    }
    for (let k = 0; k < out.length; k += 3) {
      const l = Math.hypot(out[k]!, out[k + 1]!, out[k + 2]!) || 1;
      out[k]! /= l;
      out[k + 1]! /= l;
      out[k + 2]! /= l;
    }
  };
  const set = (fold: Fold): void => {
    const k = clamp01(fold.k);
    const bend = { ...none, ...fold.bend };
    // Let go: a folded plane falls open, its body and its wings together, and lies flat.
    const open = fold.form === "plane" ? clamp01(fold.open ?? 0) : 0;
    const key = fold.form + k + "|" + bend.cup + "|" + bend.turn + "|" + bend.wave + "|" + bend.limp + "|" + open;
    if (key === last) return;
    last = key;
    for (const n of ["plane", "boat", "half"] as const) built[n].node.visible = n === fold.form;
    // The marks of the folds it has had: they stay.
    if (fold.form === "plane") u.uPpCr.value.set(ease(k, 0.1, 0.8), 0, 0.5);
    else if (fold.form === "boat") u.uPpCr.value.set(0.9, ease(k, 0.1, 0.9), 0.5);
    else u.uPpCr.value.set(0.8, 0.75, 0.5 + 0.5 * ease(k, 0.1, 0.8));
    const b = built[fold.form];
    const c = b.coarse;
    b.f.flat.forEach((p, i) => {
      const g = b.f.goal?.[i];
      if (!g) return c.set(p, i * 3);
      const e = ease(k, 0, 1);
      const up = Math.sin(Math.PI * e) * 0.25 * Math.hypot(g[0] - p[0], g[2] - p[2]);
      c.set([p[0] + (g[0] - p[0]) * e, p[1] + (g[1] - p[1]) * e + up, p[2] + (g[2] - p[2]) * e], i * 3);
    });
    for (const op of b.f.ops ?? []) {
      const e = ease(k, op.from, op.to) * (op.from === 0 ? 1 - ease(open, 0.45, 1) : 1 - open);
      if (e <= 0) continue;
      o.fromArray(c, op.axis[0] * 3);
      ax.fromArray(c, op.axis[1] * 3).sub(o).normalize();
      q.setFromAxisAngle(ax, op.angle * e);
      for (const i of op.move) v.fromArray(c, i * 3).sub(o).applyQuaternion(q).add(o).toArray(c, i * 3);
    }
    const n = b.flat.length / 2;
    const belly = fold.form === "boat" ? REAL_BOAT.belly * 4 * ease(k, 0.3, 1) : 0;
    for (let i = 0; i < n; i++) {
      const j = i * 3;
      for (let d = 0; d < 3; d++) b.pos[j + d] = c[b.at[j]! * 3 + d]! * b.w[j]! + c[b.at[j + 1]! * 3 + d]! * b.w[j + 1]! + c[b.at[j + 2]! * 3 + d]! * b.w[j + 2]!;
      if (belly > 0) {
        // The hull's faces belly out: along the rail from the tips, and from the keel up to the rail (points 4 and 9 are its middles).
        let mid = 0;
        let tip = 0;
        let keel = 0;
        let inner = 0;
        for (let d = 0; d < 3; d++) {
          const a = b.at[j + d]!;
          const s = b.w[j + d]!;
          if (a === 4 || a === 9) mid += s;
          else if (a === 0 || a === 1) tip += s;
          else if (a === 2 || a === 3) keel += s;
          else inner += s;
        }
        const x = Math.sign(b.flat[i * 2]!) || 0;
        b.pos[j]! += x * belly * mid * (0.9 * tip + 1.15 * keel);
        b.pos[j + 1]! -= belly * mid * keel * 0.55;
        // Between the rail and the peak a folded boat is open: the sheet drops into the hull and rises again to the peak. Straight across,
        // the boat was a solid block.
        b.pos[j]! -= x * HOLLOW[0] * mid * inner * (belly / (REAL_BOAT.belly * 4));
        b.pos[j + 1]! -= HOLLOW[1] * mid * inner * (belly / (REAL_BOAT.belly * 4));
      }
    }
    normals(b, b.nu, true);
    for (let i = 0; i < n; i++) {
      const h = curl(fold.form, b.flat[i * 2]!, b.flat[i * 2 + 1]!, k * (1 - ease(open, 0.3, 1)), bend);
      for (let d = 0; d < 3; d++) b.pos[i * 3 + d]! += b.nu[i * 3 + d]! * h;
    }
    const nf = b.normal.array as Float32Array;
    normals(b, nf, false);
    normals(b, b.nu, true);
    const fp = b.front.array as Float32Array;
    const bp = b.back.array as Float32Array;
    const soft = fold.form === "boat" ? 0.8 - 0.6 * ease(k, 0.4, 1) : 0.8;
    for (let i = 0; i < b.of.length; i++) {
      const p = b.of[i]! * 3;
      const j = i * 3;
      // On a crease the two faces' normals lean toward each other: a rounded fold, not a knife edge.
      if (b.crease[b.of[i]!]! > 1) {
        const mx = nf[j]! + b.nu[p]! * soft, my = nf[j + 1]! + b.nu[p + 1]! * soft, mz = nf[j + 2]! + b.nu[p + 2]! * soft;
        const l = Math.hypot(mx, my, mz);
        if (l > 0.2) {
          nf[j] = mx / l;
          nf[j + 1] = my / l;
          nf[j + 2] = mz / l;
        }
      }
      for (let d = 0; d < 3; d++) {
        fp[j + d] = b.pos[p + d]!;
        bp[j + d] = b.pos[p + d]! - b.nu[p + d]! * THICK;
      }
    }
    const ep = b.edge.array as Float32Array;
    const en = b.edgeN.array as Float32Array;
    for (let i = 0; i < b.rim.length; i++) {
      const p = b.rim[i]! * 3;
      for (let d = 0; d < 3; d++) {
        ep[i * 6 + d] = b.pos[p + d]!;
        ep[i * 6 + 3 + d] = b.pos[p + d]! - b.nu[p + d]! * THICK;
        en[i * 6 + d] = en[i * 6 + 3 + d] = b.nu[p + d]!;
      }
    }
    now = b;
    for (const a of [b.front, b.back, b.normal, b.edge, b.edgeN]) a.needsUpdate = true;
  };
  set({ form: "half", k: 0 });
  return {
    group,
    set,
    u,
    points: () => now.pos,
    shade: shade.set,
    tint: (hex) => {
      for (const m of faces) m.color.setHex(hex);
      cut.color.setHex(hex).multiply(new THREE.Color(0xe6dcc8));
    },
    dispose() {
      for (const b of Object.values(built)) for (const g of b.geos) g.dispose();
      for (const m of [...faces, cut]) m.dispose();
      shade.dispose();
      u.uPpTex.value.dispose();
    },
  };
}
