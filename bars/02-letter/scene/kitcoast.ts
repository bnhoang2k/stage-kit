// The kit coast (?look=kit-sun only; look.ts `kitCoast`): the coast of 25 to 36 s rebuilt through the kits, as the lane's end was
// (kitlane.ts). Its cottage, quay, brook banks and outlet head are model-kit's packs (models/coast: coast_cottage, coast_bank), its
// trees model-kit's tree grower's card copies (models/coast/trees), its stone and slate paint-kit's swatches (surfaces.ts
// KIT_COAST_SURFACES). No kit makes ground or grass (a kit gap): the height field (coast.ts ground) takes one CC0 ground scan
// (COAST_GROUND), and near the brook the page draws grass and rushes as instanced blades from a fixed seed.
// No bake: the coast's sun moves through the day in twelve seconds, so every kit surface is lit live by the coast's sun, its shadow map
// and its hemisphere light, and casts and receives shadows. The brook's water, the sea, the gap under the door, the porch lamp, the
// windows' evening glow, the day's light and the letter are the code coast's, untouched. With no such look nothing here loads or runs.
import type * as T from "three";
import { COAST_GROUND, KIT_COAST_SURFACES, kitCoastPictureNames, kitSlot, type KitCoastSurface } from "./surfaces.js";
import { mergeWorld } from "./kitlane.js";
import { BROOK_HELD, ground, type Coast } from "./coast.js";
import { seaHeight } from "./coded.js";
import { ease } from "./paper.js";
import { boatSwell, realAfloat } from "./water.js";
import { DOOR, HOUSE, LANE_X, OUTLET, SEA_Y, SILL, lateCamera } from "./route.js";
import { FOV } from "./set.js";
import { brookMirror, brookMirrorUniforms, brookUnderLook, kitSky } from "./coastlook.js";
import { bankShrubs, bankStones, bankTufts, cutBank, realCoastSurface, twigLeaves, underBank } from "./realbank.js";
import { realSeaHeight, realSky, realSwellShare, realWater } from "./realcoast.js";

/** Where the coast's packs live, under bars/02-letter. */
export const KIT_COAST_DIR = "models/coast/";
export const KIT_COAST_FILES = { cottage: "coast_cottage.glb", bank: "coast_bank.glb", trees: "trees/coast_trees.glb" } as const;
/** The coast's scale: units per metre (models/coast/SIZES.md: the door, 4.6 units, is 2.0 m). */
export const COAST_UPM = 2.3;

export type KitCoastAssets = {
  cottage: T.Object3D;
  bank: T.Object3D;
  trees: T.Object3D;
  /** The slots' picture sets by file name (surfaces/<file>). */
  sets: Map<string, T.Texture>;
  /** The ground scan: colour, normal, roughness. */
  ground: { color: T.Texture; normal: T.Texture; rough: T.Texture };
};

const at = (f: string): string => new URL("../../../../bars/02-letter/" + f, import.meta.url).href;

/** Loads the two packs, the trees (Draco: the gltf loader must carry a Draco loader) and every picture the coast's slots read. */
export async function loadKitCoast(THREE: typeof T, gltf: { loadAsync(url: string): Promise<{ scene: T.Object3D }> }): Promise<KitCoastAssets> {
  const loader = new THREE.TextureLoader();
  const pic = (f: string, colour: boolean): Promise<T.Texture> =>
    loader.loadAsync(at("surfaces/" + f)).then(
      (t) => {
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = 8;
        if (colour) t.colorSpace = THREE.SRGBColorSpace;
        return t;
      },
      () => {
        throw new Error("bar 02: the kit coast's picture did not load: " + f);
      },
    );
  const model = (f: string): Promise<T.Object3D> =>
    gltf.loadAsync(at(KIT_COAST_DIR + f)).then(
      (g) => g.scene,
      () => {
        throw new Error("bar 02: the kit coast's model did not load: " + f);
      },
    );
  const files = [...new Set(Object.values(KIT_COAST_SURFACES).flatMap(kitCoastPictureNames))];
  const G = COAST_GROUND.files;
  const [cottage, bank, trees, gc, gn, gr, ...tex] = await Promise.all([
    model(KIT_COAST_FILES.cottage),
    model(KIT_COAST_FILES.bank),
    model(KIT_COAST_FILES.trees),
    pic("scan/" + G.color, true),
    pic("scan/" + G.normal, false),
    pic("scan/" + G.rough, false),
    ...files.map((f) => pic(f, f.endsWith("_color.jpg"))),
  ]);
  const sets = new Map<string, T.Texture>();
  files.forEach((f, i) => sets.set(f, tex[i]!));
  return { cottage, bank, trees, sets, ground: { color: gc, normal: gn, rough: gr } };
}

/** One coast slot's material: its set on the model's metre UVs (or the model's own colour), lit live; nothing baked, nothing wet. */
export function coastMaterial(THREE: typeof T, slot: string, s: KitCoastSurface, own: T.MeshStandardMaterial, a: Pick<KitCoastAssets, "sets" | "ground">): T.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: own.color.clone(), roughness: own.roughness, metalness: own.metalness });
  m.name = "KitCoast" + slot;
  const use = (c: T.Texture, n: T.Texture, r: T.Texture, metres: number): void => {
    const [mc, mn, mr] = [c, n, r].map((t) => {
      const k = t.clone();
      k.repeat.setScalar(1 / metres);
      return k;
    }) as [T.Texture, T.Texture, T.Texture];
    m.map = mc;
    m.normalMap = mn;
    m.roughnessMap = mr;
    m.roughness = 1;
  };
  if (s.maker === "paint-kit" || s.maker === "grain") {
    const get = (suffix: string): T.Texture => {
      const t = a.sets.get(s.file + suffix);
      if (!t) throw new Error("bar 02: no picture " + s.file + suffix);
      return t;
    };
    use(get("_color.jpg"), get("_normal.png"), get("_rough.png"), s.metres);
    if (s.maker === "grain") m.color.setRGB(own.color.r / s.mean[0], own.color.g / s.mean[1], own.color.b / s.mean[2]);
    else m.color.setRGB(1, 1, 1);
  } else if (s.maker === "ground") {
    use(a.ground.color, a.ground.normal, a.ground.rough, COAST_GROUND.metres);
    const g = COAST_GROUND.mean;
    if (s.own) m.color.setRGB(own.color.r / g[0], own.color.g / g[1], own.color.b / g[2]);
    else m.color.setRGB(1, 1, 1);
  }
  if (WORLD_MAPPED.has(slot) && (s.maker === "paint-kit" || s.maker === "grain")) worldMapped(m, s.metres * COAST_UPM, slot);
  return m;
}

/**
 * The slots whose pictures are laid on in the world, not on the model's own texture coordinates: the
 * dressed stone of the plinth and the step, the quay's flags and the brook's stones. Their per-part unwrap stretched the picture
 * across some faces of a block (on the plinth, a fine horizontal stripe like corduroy) and gave each block its own scale. Laid on
 * from the three axes and blended by the face's direction, every face of every block takes the picture at its real size. The
 * rubble walls keep their unwrap (their stone beds must lie level along each face) and the slates theirs (courses up the slope).
 */
export const WORLD_MAPPED: ReadonlySet<string> = new Set(["Stone", "Flags", "BrookStone"]);
function worldMapped(m: T.MeshStandardMaterial, span: number, slot: string): void {
  const k = (1 / span).toFixed(6);
  const tri = (tex: string, sw: string): string =>
    `(texture2D(${tex},kcT.zy)*${sw}.x+texture2D(${tex},kcT.xz)*${sw}.y+texture2D(${tex},kcT.xy)*${sw}.z)`;
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vKcT;varying vec3 vKcTN;")
      .replace("#include <fog_vertex>", "vKcT=(modelMatrix*vec4(transformed,1.)).xyz;vKcTN=normalize(mat3(modelMatrix)*objectNormal);\n#include <fog_vertex>");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vKcT;varying vec3 vKcTN;vec3 kcT;vec3 kcTW;")
      .replace(
        "#include <map_fragment>",
        `kcT=vKcT*${k};{vec3 nw=normalize(vKcTN);kcTW=pow(abs(nw),vec3(4.));kcTW/=kcTW.x+kcTW.y+kcTW.z;}\ndiffuseColor*=${tri("map", "kcTW")};`,
      )
      .replace("#include <roughnessmap_fragment>", `float roughnessFactor=roughness*${tri("roughnessMap", "kcTW")}.g;`)
      .replace(
        "#include <normal_fragment_maps>",
        `{vec3 nw=normalize(vKcTN);vec3 tx=texture2D(normalMap,kcT.zy).xyz*2.-1.,ty=texture2D(normalMap,kcT.xz).xyz*2.-1.,tz=texture2D(normalMap,kcT.xy).xyz*2.-1.;
  vec3 nn=normalize(nw+kcTW.x*vec3(0.,tx.y,tx.x)+kcTW.y*vec3(ty.x,0.,ty.y)+kcTW.z*vec3(tz.x,tz.y,0.));normal=normalize((viewMatrix*vec4(nn,0.)).xyz);}`,
      );
  };
  m.customProgramCacheKey = () => "kitcoast|world|" + slot;
}

/** A pack's top piece for a node: the ancestor whose parent is the file's scene. */
function pieceOf(o: T.Object3D, root: T.Object3D): string {
  let p = o;
  while (p.parent && p.parent !== root) p = p.parent;
  return p.name;
}

// ---- the trees ----

/**
 * Where the trees stand (pure: a fixed seed, so every load places them the same). The code coast's trees stood 8.5 to 24.5 units off
 * the brook's middle from z -44 to -70; the kit's card copies stand in the same band, with these rules: a crown's edge stays back of the
 * waterline (no trunk in the water and no crown over the boat's path); no crown reaches the cottage or its quay (so none hides its walls
 * or its door, which faces the sea, away from every tree); no tree stands in front of the outlet's head wall; and trunks keep apart by
 * most of their two crowns. A crown's shade may fall across the brook (trees' shadows on the bank
 * and the water; the blocky shade on the boat that once kept them off is now soft, cardDepth). `pieces`: each piece's crown half width
 * and top, in units at k = 1. `near`: within NEAR of the brook's middle, where the camera passes close, so the copy keeps its shoots
 * and twigs.
 */
export const TREE_RULES = { n: 30, seed: 23, tries: 6000, z: [-69.5, -43.5], off: [6, 30], waterline: 2.6, k: [0.92, 1.08], near: 13, houseGap: 1.5 } as const;
export type TreeSpot = { piece: number; x: number; y: number; z: number; yaw: number; k: number; near: boolean };
/** The cottage and its quay in plan (coast units): the kit's measured bounds (models/coast/SIZES.md), with its eaves. */
export const HOUSE_PLAN = { x0: HOUSE.x0 - 0.2, x1: HOUSE.x1 + 0.2, z0: -82.7, z1: HOUSE.z1 + 0.5 } as const;
export type TreePiece = { half: number; top: number };
export function placeTrees(pieces: readonly TreePiece[], groundAt: (x: number, z: number) => number = ground): TreeSpot[] {
  const R = TREE_RULES;
  let seed = R.seed;
  const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const out: (TreeSpot & { h: number })[] = [];
  for (let i = 0; i < R.tries && out.length < R.n; i++) {
    const piece = Math.min(Math.floor(rnd() * pieces.length), pieces.length - 1);
    const k = R.k[0] + (R.k[1] - R.k[0]) * rnd();
    const side = rnd() < 0.5 ? -1 : 1;
    const off = R.off[0] + (R.off[1] - R.off[0]) * rnd();
    const z = R.z[0] + (R.z[1] - R.z[0]) * rnd();
    const yaw = rnd() * Math.PI * 2;
    const h = pieces[piece]!.half * k;
    const x = LANE_X + side * off;
    if (off - h < R.waterline) continue;
    const dx = Math.max(HOUSE_PLAN.x0 - x, 0, x - HOUSE_PLAN.x1);
    const dz = Math.max(HOUSE_PLAN.z0 - z, 0, z - HOUSE_PLAN.z1);
    if (Math.hypot(dx, dz) < h + R.houseGap) continue;
    if (z > OUTLET[2] - 2.5 && off < 6) continue;
    if (out.some((o) => Math.hypot(o.x - x, o.z - z) < 0.6 * (o.h + h))) continue;
    out.push({ piece, x, y: groundAt(x, z), z, yaw, k, near: off < R.near, h });
  }
  return out.map(({ h: _h, ...t }) => t);
}

/**
 * What the take's camera makes of one tree copy (pure): whether any of it is ever in frame from TREE_VIEW.from to TREE_VIEW.to (its
 * crown's bounding sphere against the camera's frustum, every TREE_VIEW.step seconds; while the brook mirrors, BROOK_HELD, its image
 * turned over in the water counts too), and how close the camera's eye comes to its trunk while it is in frame. The page's box is
 * 16 by 10 (index.html .ph), so the camera's aspect is 1.6; the frustum is taken a little wider (TREE_VIEW.aspect), with margin.
 */
export const TREE_VIEW = { from: 23.5, to: 46, step: 0.05, aspect: 1.7, near: 13 } as const;
export type TreeSight = { seen: boolean; nearest: number };
export function treeSight(s: TreeSpot, p: TreePiece): TreeSight {
  const V = TREE_VIEW;
  const tv = Math.tan((FOV / 2) * (Math.PI / 180));
  const th = tv * V.aspect;
  const cv = Math.sqrt(1 + tv * tv);
  const ch = Math.sqrt(1 + th * th);
  const r = Math.hypot(p.half * s.k, (p.top * s.k) / 2);
  const cy = s.y + (p.top * s.k) / 2;
  let seen = false;
  let nearest = Infinity;
  const n = Math.round((V.to - V.from) / V.step);
  for (let i = 0; i <= n; i++) {
    const t = V.from + i * V.step;
    const { eye, look } = lateCamera(t);
    let fx = look[0] - eye[0], fy = look[1] - eye[1], fz = look[2] - eye[2];
    const fl = Math.hypot(fx, fy, fz);
    fx /= fl; fy /= fl; fz /= fl;
    // right = forward x up, then the camera's own up = right x forward
    let rx = -fz, rz = fx;
    const rl = Math.hypot(rx, rz);
    rx /= rl; rz /= rl;
    const ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy;
    const inFrame = (y: number): boolean => {
      const vx = s.x - eye[0], vy = y - eye[1], vz = s.z - eye[2];
      const z = vx * fx + vy * fy + vz * fz;
      if (z < -r) return false;
      const x = vx * rx + vz * rz;
      const u = vx * ux + vy * uy + vz * uz;
      return Math.abs(x) <= z * th + r * ch && Math.abs(u) <= z * tv + r * cv;
    };
    if (inFrame(cy) || (t < BROOK_HELD && inFrame(2 * SEA_Y - cy))) {
      seen = true;
      nearest = Math.min(nearest, Math.hypot(eye[0] - s.x, eye[2] - s.z));
    }
  }
  return { seen, nearest };
}

/** The card material's two rules (models/coast/trees/README.md, "How the page must draw the cards"): no flipped back-face normal, and
 * the leaf picture sampled with the renderer's full anisotropy. The alpha cut stays (the loader's alphaTest 0.5). */
export function cardMaterial(THREE: typeof T, m: T.MeshStandardMaterial, aniso: number): void {
  m.side = THREE.DoubleSide;
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace("#include <normal_fragment_begin>", "float faceDirection = 1.0; vec3 normal = normalize( vNormal ); vec3 nonPerturbedNormal = normal;");
  };
  m.customProgramCacheKey = () => "kitcoast|card";
  if (m.map) {
    m.map.anisotropy = aniso;
    m.map.needsUpdate = true;
  }
  m.needsUpdate = true;
}

/**
 * A card copy's shadow caster. The leaves' holes are finer than a shadow texel, so a crown cast with the cards' own cut came out as a
 * blocky pattern (on the boat most of all). The caster reads the leaf picture CARD_SHADOW.bias mip levels coarser and cuts it at
 * CARD_SHADOW.cut, so a crown casts clumps of shade with gaps between them, as a real crown's shade has. three's shadow pass sets this
 * material's map and alpha cut from the card's own (WebGLShadowMap getDepthMaterial), so the shader does its own cut.
 */
export const CARD_SHADOW = { bias: 2.5, cut: 0.3 } as const;
export function cardDepth(THREE: typeof T): T.MeshDepthMaterial {
  const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  d.name = "KitCoastCardDepth";
  d.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <map_fragment>", `#ifdef USE_MAP\ndiffuseColor *= texture2D( map, vMapUv, ${CARD_SHADOW.bias.toFixed(2)} );\n#endif`)
      .replace("#include <alphatest_fragment>", `if ( diffuseColor.a < ${CARD_SHADOW.cut.toFixed(2)} ) discard;`);
  };
  d.customProgramCacheKey = () => "kitcoast|carddepth";
  return d;
}

// ---- the light's contact: the sky each point sees, and the wet line ----

/**
 * The coast's height map: in plan, the highest surface over each cell of HEIGHT_AREA, from the land (groundAt) and every triangle given
 * (the packs; world positions, three per triangle). Pure. The kit surfaces read it to find how much sky each point sees (SKY_GLSL).
 */
export const HEIGHT_AREA = { x: [-14, 18], z: [-85, -40.5], cell: 0.07 } as const;
export type HeightMap = { x0: number; z0: number; cell: number; nx: number; nz: number; h: Float32Array };
export function heightMap(tris: readonly Float32Array[], groundAt: (x: number, z: number) => number = ground): HeightMap {
  const A = HEIGHT_AREA;
  const nx = Math.ceil((A.x[1] - A.x[0]) / A.cell);
  const nz = Math.ceil((A.z[1] - A.z[0]) / A.cell);
  const h = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) h[j * nx + i] = groundAt(A.x[0] + (i + 0.5) * A.cell, A.z[0] + (j + 0.5) * A.cell);
  const x0 = A.x[0];
  const z0 = A.z[0];
  const c = A.cell;
  for (const p of tris)
    for (let t = 0; t + 9 <= p.length; t += 9) {
      const ax = p[t]!, ay = p[t + 1]!, az = p[t + 2]!, bx = p[t + 3]!, by = p[t + 4]!, bz = p[t + 5]!, cx = p[t + 6]!, cy = p[t + 7]!, cz = p[t + 8]!;
      const i0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - x0) / c));
      const i1 = Math.min(nx - 1, Math.floor((Math.max(ax, bx, cx) - x0) / c));
      const j0 = Math.max(0, Math.floor((Math.min(az, bz, cz) - z0) / c));
      const j1 = Math.min(nz - 1, Math.floor((Math.max(az, bz, cz) - z0) / c));
      if (i1 < i0 || j1 < j0) continue;
      // A triangle smaller than a cell, or standing on edge: its highest point marks the cells it covers.
      const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(d) < 1e-9 || (i1 - i0 < 1 && j1 - j0 < 1)) {
        const top = Math.max(ay, by, cy);
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (top > h[j * nx + i]!) h[j * nx + i] = top;
        continue;
      }
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const px = x0 + (i + 0.5) * c;
          const pz = z0 + (j + 0.5) * c;
          const l1 = ((bz - cz) * (px - cx) + (cx - bx) * (pz - cz)) / d;
          const l2 = ((cz - az) * (px - cx) + (ax - cx) * (pz - cz)) / d;
          const l3 = 1 - l1 - l2;
          if (l1 < -0.02 || l2 < -0.02 || l3 < -0.02) continue;
          const y = l1 * ay + l2 * by + l3 * cy;
          if (y > h[j * nx + i]!) h[j * nx + i] = y;
        }
    }
  return { x0, z0, cell: c, nx, nz, h };
}

/**
 * How much of the sky a point sees, from the height map: in eight directions round it (those behind a wall's face left out), the
 * steepest rise of the map within 3 units, read at five distances; the sky seen that way is 1 minus the sine of that rise. A point in
 * the open sees all of it; the land at a wall's foot, under the turf's overhang or between stones sees less. It scales the sky's light
 * (the hemisphere and the environment), not the sun's, which the shadow map already stops. Outside the map, the open sky.
 * The map holds only the highest surface, so to a wall the roof's eaves over it stood as a solid wall in front of its face, and every
 * wall saw no sky (the cottage's walls in shade went black). On an upright face a rise of more than about 0.5 m over the
 * point is taken for an overhang, which hides only the high sky, and is left out. The face's own direction is the model's, not its
 * picture's relief: read with the relief, a stone's face tilted up or down took in the wall behind it and came out black in spots.
 */
const SKY_GLSL = /* glsl */ `
uniform sampler2D uKcH;uniform vec4 uKcHR;
float kcSky(vec3 p,vec3 n){
  vec2 uv0=(p.xz-uKcHR.xy)*uKcHR.zw;
  if(uv0.x<0.||uv0.y<0.||uv0.x>1.||uv0.y>1.)return 1.;
  p+=n*.03;vec2 nh=n.xz/max(length(n.xz),1e-4);float side=1.-abs(n.y);
  float vis=0.,ws=0.;
  for(int i=0;i<8;i++){
    float a=float(i)*.7853982+.3927;vec2 d=vec2(cos(a),sin(a));
    float w=mix(1.,smoothstep(-.15,.35,dot(d,nh)),side);
    float m=0.;
    for(int k=0;k<5;k++){float r=.1*pow(2.15,float(k));float hh=texture2D(uKcH,(p.xz+d*r-uKcHR.xy)*uKcHR.zw).r;m=max(m,(1.-side*smoothstep(.8,1.4,hh-p.y))*(hh-p.y)/r);}
    vis+=w*(1.-m*inversesqrt(1.+m*m));ws+=w;}
  return clamp(vis/max(ws,1e-3),0.,1.);}
`;
/** The wet line where the stone meets the water: darker and glossier from the sea's rest level up a little way (the swell's reach),
 * with a band of weed at the waterline itself, its top edge broken. In units over SEA_Y. */
export const WET_LINE = { top: 0.16, fade: 0.08, weed: [-0.06, 0.06], dark: 0.42, weedCol: [0.028, 0.036, 0.016], rough: 0.3 } as const;
const WET_GLSL = /* glsl */ `
float kcN(vec2 q){vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);float a=fract(sin(dot(i,vec2(127.1,311.7)))*43758.5),b=fract(sin(dot(i+vec2(1.,0.),vec2(127.1,311.7)))*43758.5),c=fract(sin(dot(i+vec2(0.,1.),vec2(127.1,311.7)))*43758.5),d=fract(sin(dot(i+vec2(1.,1.),vec2(127.1,311.7)))*43758.5);return mix(mix(a,b,f.x),mix(c,d,f.x),f.y);}
float kcWet(vec3 p){vec2 q=vec2(p.x+p.z,p.y*.3);float y=p.y-(${SEA_Y.toFixed(3)})+.05*(kcN(q*3.1)-.5)+.025*(kcN(q*11.)-.5);
  return 1.-smoothstep(${(WET_LINE.top - WET_LINE.fade).toFixed(3)},${WET_LINE.top.toFixed(3)},y);}
float kcWeed(vec3 p){vec2 q=vec2(p.x+p.z,p.y*.3);float y=p.y-(${SEA_Y.toFixed(3)})+.05*(kcN(q*5.3)-.5);
  return smoothstep(${(WET_LINE.weed[0] - 0.04).toFixed(3)},${WET_LINE.weed[0].toFixed(3)},y)*(1.-smoothstep(${WET_LINE.weed[1].toFixed(3)},${(WET_LINE.weed[1] + 0.04).toFixed(3)},y));}
`;
export type SkyMap = { tex: T.Texture; rect: T.Vector4 };
/** The height map as a texture the shaders read (half floats, linear). */
export function skyMap(THREE: typeof T, m: HeightMap): SkyMap {
  const half = new Uint16Array(m.h.length);
  for (let i = 0; i < m.h.length; i++) half[i] = THREE.DataUtils.toHalfFloat(m.h[i]!);
  const tex = new THREE.DataTexture(half, m.nx, m.nz, THREE.RedFormat, THREE.HalfFloatType);
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return { tex, rect: new THREE.Vector4(m.x0, m.z0, 1 / (m.nx * m.cell), 1 / (m.nz * m.cell)) };
}
/**
 * The light a surface in shade still gets (the cottage's side wall went black as the sun moved off it, and
 * its pale mortar alone showed). Real shade is lit twice over: by the sun's light thrown back off the lit ground and walls round it,
 * and by the open sky. The code coast's hemisphere light gives the sky's share weakly and none of the bounce, so a face out of the sun
 * fell to about a fiftieth of the lit face. `bounce`: the share of the sun's light (on level ground) that comes back off the ground and
 * the lit walls to a face looking down or sideways (ground and stone of albedo about 0.2 to 0.3). `sky`: how much more of the hemisphere's sky light a
 * face looking up or sideways gets. Both scale with the sky the point sees (kcSky) by `occl`, so the contact shade stays.
 */
export const KIT_FILL = { bounce: 0.3, sky: 0.9, occl: 0.6 } as const;
/** The fill's two colours, set each frame from the coast's sun and hemisphere light (kitcoast.ts makeKitCoast update). */
export type CoastFill = { uKcFillB: { value: T.Color }; uKcFillS: { value: T.Color } };
const FILL_DECL = "uniform vec3 uKcFillB;uniform vec3 uKcFillS;";
/** The fill on a surface, added to its indirect diffuse light. nw: world normal; a: the sky the point sees (1 with no map). */
const fillGlsl = (nw: string, a: string): string =>
  `reflectedLight.indirectDiffuse+=(uKcFillB*(.5-.5*${nw}.y)+uKcFillS*(.5+.5*${nw}.y))*mix(1.,${a},${KIT_FILL.occl.toFixed(2)})*BRDF_Lambert(material.diffuseColor);`;

/**
 * Gives a kit coast surface its contact: the sky it sees (kcSky) scales its sky light, and with `wet` its stone darkens and shines
 * at the waterline under a band of weed; and its fill in shade (KIT_FILL). Chains onto the material's own shader changes.
 */
export function finishCoast(THREE: typeof T, m: T.MeshStandardMaterial, sky: SkyMap, wet: boolean, fill: CoastFill): void {
  const base = m.onBeforeCompile;
  const key = m.customProgramCacheKey();
  m.onBeforeCompile = (sh, r) => {
    base.call(m, sh, r);
    sh.uniforms["uKcH"] = { value: sky.tex };
    sh.uniforms["uKcHR"] = { value: sky.rect };
    Object.assign(sh.uniforms, fill);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vKcP;")
      .replace("#include <fog_vertex>", "{vec4 kcw=vec4(transformed,1.);\n#ifdef USE_INSTANCING\nkcw=instanceMatrix*kcw;\n#endif\nvKcP=(modelMatrix*kcw).xyz;}\n#include <fog_vertex>");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vKcP;" + FILL_DECL + SKY_GLSL + (wet ? WET_GLSL : ""))
      .replace(
        "#include <aomap_fragment>",
        "#include <aomap_fragment>\n{vec3 kcNw=inverseTransformDirection(normal,viewMatrix);float kcA=kcSky(vKcP,inverseTransformDirection(nonPerturbedNormal,viewMatrix));reflectedLight.indirectDiffuse*=kcA;reflectedLight.indirectSpecular*=kcA;" + fillGlsl("kcNw", "kcA") + "}",
      );
    if (wet)
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <color_fragment>", `#include <color_fragment>\n{float kw=kcWet(vKcP);diffuseColor.rgb*=mix(1.,${WET_LINE.dark.toFixed(2)},kw);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(${WET_LINE.weedCol.map((v) => v.toFixed(3)).join(",")}),.75*kcWeed(vKcP));}`)
        .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,${WET_LINE.rough.toFixed(2)},kcWet(vKcP));`);
  };
  m.customProgramCacheKey = () => key + "|kcsky" + (wet ? "w" : "");
  m.needsUpdate = true;
}

// ---- the shore ----

/** The shore under the look: the beach's waterline wanders (the code's ran straight along x, and the sea cut the sand in a ruled line
 * beside the cottage). Only where the land turns into beach (coast.ts ground's shore share), so the brook's banks keep their shape. */
export function shoreGround(x: number, z: number): number {
  const shore = Math.min(Math.max((-70 - z) / 9, 0), 1);
  const s = shore * shore * (3 - 2 * shore);
  return ground(x, z) + s * (0.11 * Math.sin(x * 0.53 + 1.3) + 0.07 * Math.sin(x * 1.37 + z * 0.4 + 0.2) + 0.04 * Math.sin(x * 3.1 - z * 1.1));
}

// ---- the grass and rushes ----

/** The bank pack's turf tops and the parts no blade grows through (stones, the eroded soil), on a grid in plan. */
export type BankGrid = { x0: number; z0: number; cell: number; nx: number; nz: number; top: Float32Array; block: Uint8Array };
export const BLADE_AREA = { x: [LANE_X - 10, LANE_X + 10], z: [-69.8, -42.2] } as const;
/** Rasterizes triangles (world positions, three per triangle) into the grid: each cell centre inside a triangle takes its height. */
export function rasterBank(turf: readonly Float32Array[], block: readonly Float32Array[], cell = 0.08): BankGrid {
  const x0 = BLADE_AREA.x[0];
  const z0 = BLADE_AREA.z[0];
  const nx = Math.ceil((BLADE_AREA.x[1] - x0) / cell);
  const nz = Math.ceil((BLADE_AREA.z[1] - z0) / cell);
  const top = new Float32Array(nx * nz).fill(-Infinity);
  const blocked = new Uint8Array(nx * nz);
  const tri = (p: Float32Array, i: number, out: (c: number, y: number) => void): void => {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = p.subarray(i, i + 9) as unknown as number[];
    const d = (bz! - cz!) * (ax! - cx!) + (cx! - bx!) * (az! - cz!);
    if (Math.abs(d) < 1e-9) return;
    const i0 = Math.max(0, Math.floor((Math.min(ax!, bx!, cx!) - x0) / cell));
    const i1 = Math.min(nx - 1, Math.floor((Math.max(ax!, bx!, cx!) - x0) / cell));
    const j0 = Math.max(0, Math.floor((Math.min(az!, bz!, cz!) - z0) / cell));
    const j1 = Math.min(nz - 1, Math.floor((Math.max(az!, bz!, cz!) - z0) / cell));
    for (let j = j0; j <= j1; j++)
      for (let k = i0; k <= i1; k++) {
        const px = x0 + (k + 0.5) * cell;
        const pz = z0 + (j + 0.5) * cell;
        const l1 = ((bz! - cz!) * (px - cx!) + (cx! - bx!) * (pz - cz!)) / d;
        const l2 = ((cz! - az!) * (px - cx!) + (ax! - cx!) * (pz - cz!)) / d;
        const l3 = 1 - l1 - l2;
        if (l1 < 0 || l2 < 0 || l3 < 0) continue;
        out(j * nx + k, l1 * ay! + l2 * by! + l3 * cy!);
      }
  };
  for (const p of turf) for (let i = 0; i + 9 <= p.length; i += 9) tri(p, i, (c, y) => (top[c] = Math.max(top[c]!, y)));
  for (const p of block) for (let i = 0; i + 9 <= p.length; i += 9) tri(p, i, (c) => (blocked[c] = 1));
  return { x0, z0, cell, nx, nz, top, block: blocked };
}
const cellOf = (g: BankGrid, x: number, z: number): number => {
  const i = Math.floor((x - g.x0) / g.cell);
  const j = Math.floor((z - g.z0) / g.cell);
  return i < 0 || j < 0 || i >= g.nx || j >= g.nz ? -1 : j * g.nx + i;
};

/**
 * Where the tufts stand (pure, a fixed seed). Grass: from the waterline back, densest and tallest at the water's edge and thinning to
 * none about 9 units (4 m) off the brook's middle, the camera's path. Rushes: a narrow band at the edge, standing in the shallows. No
 * tuft on a stone or on bare soil; a tuft on the bank pack's turf stands on the turf, elsewhere on the height field. Per tuft: x, y, z, yaw,
 * height and width scale.
 */
export const BLADE_RULES = {
  seed: 7,
  grass: { n: 7000, tries: 90000, off: [2.45, 9], fall: 2.2, h: [0.16, 0.36], edgeBoost: 0.5, thin: { from: 5, keep: 0.6 } },
  rush: { n: 90, tries: 20000, off: [2.35, 3.2], h: [0.8, 1.6], deep: 0.08 },
} as const;
/** `keepFar`: the share of grass kept beyond thin.from (1 places it as before the cut). */
export function placeBlades(kind: "grass" | "rush", grid: BankGrid | null, groundAt: (x: number, z: number) => number = ground, keepFar: number = BLADE_RULES.grass.thin.keep): Float32Array {
  const R = BLADE_RULES;
  const r = R[kind];
  let seed = R.seed + (kind === "rush" ? 1000 : 0);
  const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const out = new Float32Array(r.n * 6);
  let n = 0;
  let kept = 0;
  for (let i = 0; i < r.tries && n < r.n; i++) {
    const side = rnd() < 0.5 ? -1 : 1;
    const off = r.off[0] + (r.off[1] - r.off[0]) * rnd();
    const z = BLADE_AREA.z[0] + (BLADE_AREA.z[1] - BLADE_AREA.z[0]) * rnd();
    const keep = rnd();
    const yaw = rnd() * Math.PI * 2;
    const vary = rnd();
    const x = LANE_X + side * off;
    const edge = off - R.grass.off[0];
    if (kind === "grass" && keep > Math.exp(-edge / R.grass.fall)) continue;
    const g = groundAt(x, z);
    const c = grid ? cellOf(grid, x, z) : -1;
    if (c >= 0 && grid!.block[c]) continue;
    const turf = c >= 0 ? grid!.top[c]! : -Infinity;
    const y = Math.max(g, turf);
    if (kind === "grass" && g < SEA_Y + 0.02 && turf === -Infinity) continue;
    if (kind === "rush" && g < SEA_Y - R.rush.deep) continue;
    const tall = kind === "grass" ? 1 + R.grass.edgeBoost * Math.exp(-edge / 1.2) : 1;
    const h = (r.h[0] + (r.h[1] - r.h[0]) * vary) * tall;
    n++;
    // The triangle cut: beyond thin.from, where the camera never comes close, only thin.keep of the grass stands. It is
    // left out after it counts toward n, so every tuft nearer in stands where it stood before the cut.
    if (kind === "grass" && off >= R.grass.thin.from && (Math.imul(i + 1, 2654435761) >>> 0) / 4294967296 >= keepFar) continue;
    out.set([x, y - 0.02, z, yaw, h, 0.8 + 0.4 * vary], kept * 6);
    kept++;
  }
  return out.subarray(0, kept * 6);
}

/**
 * One tuft: `blades` thin curved blades from one root, each `segs` segments, tapering to a point, its tip leaning out and drooping by
 * `bend`. Unit height (the instance scales it). Vertex colours from `base` to `tip` (linear). Normals lean toward up, so a blade reads
 * as part of a lit sward and not as a ribbon edge-on to the sun.
 */
export function tuftGeometry(THREE: typeof T, o: { blades: number; segs: number; width: number; bend: number; spread: number; base: readonly [number, number, number]; tip: readonly [number, number, number]; seed: number }): T.BufferGeometry {
  let seed = o.seed;
  const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pos: number[] = [];
  const nrm: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  for (let b = 0; b < o.blades; b++) {
    const a = (b / o.blades) * Math.PI * 2 + rnd() * 0.9;
    const lean = o.bend * (0.5 + rnd());
    const h = 0.6 + 0.4 * rnd();
    const w = o.width * (0.7 + 0.6 * rnd());
    const ox = Math.cos(a) * o.spread * rnd();
    const oz = Math.sin(a) * o.spread * rnd();
    const dir = [Math.cos(a), Math.sin(a)] as const;
    const side = [-dir[1], dir[0]] as const;
    const tint = 0.8 + 0.4 * rnd();
    const v0 = pos.length / 3;
    for (let s = 0; s <= o.segs; s++) {
      const t = s / o.segs;
      const out = lean * t * t;
      const y = h * (t - 0.35 * lean * t * t * t);
      const half = (w / 2) * (1 - t) ** 0.8;
      const cx = ox + dir[0] * out;
      const cz = oz + dir[1] * out;
      // The blade's face normal (across its width, tilted by its lean), then leaned toward up.
      const nx = dir[0] * 0.35 + 0;
      const nz = dir[1] * 0.35;
      const L = Math.hypot(nx, 1, nz);
      const c = [o.base[0] + (o.tip[0] - o.base[0]) * t, o.base[1] + (o.tip[1] - o.base[1]) * t, o.base[2] + (o.tip[2] - o.base[2]) * t].map((v) => v * tint);
      const pts = s === o.segs ? [[cx, y, cz]] : [[cx + side[0] * half, y, cz + side[1] * half], [cx - side[0] * half, y, cz - side[1] * half]];
      for (const p of pts) {
        pos.push(...(p as [number, number, number]));
        nrm.push(nx / L, 1 / L, nz / L);
        col.push(...c);
      }
    }
    for (let s = 0; s < o.segs - 1; s++) {
      const q = v0 + s * 2;
      idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2);
    }
    const q = v0 + (o.segs - 1) * 2;
    idx.push(q, q + 1, q + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}
export const GRASS_TUFT = { blades: 8, segs: 3, width: 0.06, bend: 0.38, spread: 0.12, base: [0.03, 0.045, 0.012], tip: [0.15, 0.19, 0.06], seed: 3 } as const;
export const RUSH_TUFT = { blades: 9, segs: 4, width: 0.022, bend: 0.12, spread: 0.05, base: [0.035, 0.05, 0.022], tip: [0.11, 0.13, 0.05], seed: 5 } as const;
/**
 * The triangle cut: the grass's tuft by how far it stands off the brook's middle, the camera's path from 24 to 31 s. Within
 * 3.5 units (1.5 m) the full tuft; to 5 units the same blades with two segments; beyond, five wider blades with two.
 */
export const GRASS_TIERS = [
  { to: 3.5, tuft: GRASS_TUFT },
  { to: 5, tuft: { ...GRASS_TUFT, segs: 2 } },
  { to: Infinity, tuft: { ...GRASS_TUFT, blades: 5, segs: 2, width: 0.075 } },
] as const;

/** The same under `?look=real`: more blades, each less than half as wide, longer and drier. */
const DRY = { base: [0.028, 0.03, 0.012], tip: [0.15, 0.14, 0.06] } as const;
const REAL_TIERS = {
  grass: [
    { to: 3.5, tuft: { ...GRASS_TUFT, ...DRY, blades: 17, width: 0.021, bend: 0.62, spread: 0.2 } },
    { to: 5, tuft: { ...GRASS_TUFT, ...DRY, blades: 13, segs: 2, width: 0.024, bend: 0.6, spread: 0.2 } },
    { to: Infinity, tuft: { ...GRASS_TUFT, ...DRY, blades: 8, segs: 2, width: 0.036, bend: 0.55, spread: 0.2 } },
  ],
  rush: [{ to: Infinity, tuft: { ...RUSH_TUFT, blades: 11, width: 0.011, bend: 0.2, tip: [0.12, 0.115, 0.05] } }],
} as const;

/** The blades' material: lit, both faces with one normal (the cards' rule), vertex colours. */
function bladeMaterial(THREE: typeof T, name: string): T.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide });
  m.name = name;
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace("#include <normal_fragment_begin>", "float faceDirection = 1.0; vec3 normal = normalize( vNormal ); vec3 nonPerturbedNormal = normal;");
  };
  m.customProgramCacheKey = () => "kitcoast|blade";
  return m;
}

/** The ground's material: the scan on world x and z, a second, larger read of it breaking the tile's repeat, and sand where the ground
 * runs low toward the sea and the brook's bed (the code meadow's rule, coded.ts `meadow`). */
function groundMaterial(THREE: typeof T, a: KitCoastAssets): T.MeshStandardMaterial {
  const m = coastMaterial(THREE, "Ground", { maker: "ground" }, new THREE.MeshStandardMaterial(), a);
  const lum = 0.2126 * COAST_GROUND.mean[0] + 0.7152 * COAST_GROUND.mean[1] + 0.0722 * COAST_GROUND.mean[2];
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vKCW;")
      .replace("#include <fog_vertex>", "vKCW=(modelMatrix*vec4(transformed,1.)).xyz;\n#include <fog_vertex>");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vKCW;float kcS;")
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
{vec3 big=texture2D(map,vMapUv*.173+vec2(.31,.67)).rgb;float bl=dot(big,vec3(.2126,.7152,.0722));
  diffuseColor.rgb*=clamp(mix(1.,bl/${lum.toFixed(4)},.6),.55,1.5);
  float wetS=smoothstep(-10.5,-10.66,vKCW.y);kcS=smoothstep(-10.3,-10.48,vKCW.y+.12*(bl/${lum.toFixed(4)}-1.));
  vec3 sand=vec3(.62,.55,.42)*(.9+.2*bl/${lum.toFixed(4)})*(1.-.45*wetS);
  // Along the brook the low ground is its bank's wet earth, not beach sand (the code's pale band between grass and water).
  float brook=(1.-smoothstep(4.,6.,abs(vKCW.x-(${LANE_X.toFixed(4)}))))*smoothstep(-71.,-69.,vKCW.z);
  sand=mix(sand,vec3(.075,.06,.045)*(.8+.4*bl/${lum.toFixed(4)})*(1.-.3*wetS),brook);
  diffuseColor.rgb=mix(diffuseColor.rgb,sand,kcS);}`,
      )
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,mix(.92,.3,smoothstep(-10.5,-10.66,vKCW.y)),kcS);")
      .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nnormal=normalize(mix(normal,nonPerturbedNormal,kcS));");
  };
  m.customProgramCacheKey = () => "kitcoast|ground";
  return m;
}

/** The kit panes' evening glow: the code's glass glow (its porch lamps' share, 0 at midday, 0.6 at the golden hour, 2.4 at dusk) less
 * `from`, times `k`, so the panes are dark by day and as bright as the code's at dusk. */
export const GLASS_GLOW = { from: 0.6, k: 2.4 / 1.8 } as const;

/**
 * The letter on the coast under the look (it was a flat grey card in shade, a glowing white one in the sun
 * and pale and see-through in between). One paper, lit by the coast's own sun and sky in every shot: a little less white than the
 * code's sheet (`albedo`, a fine writing paper is about 0.8), the fill in shade the kit surfaces get (KIT_FILL), and the sun's light
 * that comes through a thin sheet to its far side (`through`, a share of what its lit side gets; the sun's shadow stops it).
 */
export const PAPER = { albedo: 0.85, through: 0.22, contact: { dark: 0.6, reach: 0.18 } } as const;
/** `keel`: the keel's height (the letter's own origin), set each frame: the sheet is shaded toward the water it sits in (PAPER.contact:
 * its sides darken to `dark` at the waterline, clear by `reach` units over it), the light the water and the hull take from each other. */
function paperUnderLook(THREE: typeof T, letter: T.Object3D, fill: CoastFill, keel: { value: number }): void {
  const seen = new Set<T.Material>();
  letter.traverse((o) => {
    const mesh = o as T.Mesh;
    if (!mesh.isMesh) return;
    const m = mesh.material as T.MeshStandardMaterial;
    if (seen.has(m) || !m.isMeshStandardMaterial) return;
    seen.add(m);
    const base = m.onBeforeCompile;
    const key = m.customProgramCacheKey();
    m.onBeforeCompile = (sh, r) => {
      base.call(m, sh, r);
      Object.assign(sh.uniforms, fill, { uKcKeel: keel });
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nvarying float vKcY;")
        .replace("#include <fog_vertex>", "vKcY=(modelMatrix*vec4(transformed,1.)).y;\n#include <fog_vertex>");
      const C = PAPER.contact;
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying float vKcY;uniform float uKcKeel;" + FILL_DECL)
        .replace(
          "#include <map_fragment>",
          `#include <map_fragment>\ndiffuseColor.rgb*=${PAPER.albedo.toFixed(3)}*mix(${C.dark.toFixed(2)},1.,smoothstep(0.,${C.reach.toFixed(3)},vKcY-uKcKeel));`,
        )
        .replace(
          "#include <lights_fragment_end>",
          `#include <lights_fragment_end>
#if NUM_DIR_LIGHTS>0
{float ksh=1.;
#if defined(USE_SHADOWMAP)&&NUM_DIR_LIGHT_SHADOWS>0
DirectionalLightShadow ks=directionalLightShadows[0];ksh=getShadow(directionalShadowMap[0],ks.shadowMapSize,ks.shadowIntensity,ks.shadowBias,ks.shadowRadius,vDirectionalShadowCoord[0]);
#endif
reflectedLight.directDiffuse+=directionalLights[0].color*max(-dot(normal,directionalLights[0].direction),0.)*ksh*${PAPER.through.toFixed(3)}*BRDF_Lambert(material.diffuseColor);}
#endif`,
        )
        .replace("#include <aomap_fragment>", "#include <aomap_fragment>\n{vec3 kcNw=inverseTransformDirection(normal,viewMatrix);" + fillGlsl("kcNw", "1.") + "}");
    };
    m.customProgramCacheKey = () => key + "|kcpaper";
    m.needsUpdate = true;
  });
}

/** `pre`: the brook's mirror pass (coastlook.ts brookMirror), which the side's render calls before it draws the coast; it returns
 * whether it drew. */
export type KitCoast = { group: T.Group; counts: Record<string, number>; update(t: number, time: number): void; pre(r: T.WebGLRenderer, w: number, h: number): boolean };

/** The coast's grade under a look (look.ts `coastGrade`), in linear light: gain, contrast round a pivot, saturation, cool shadows. */
export type CoastGrade = { gain: readonly [number, number, number]; pivot: number; contrast: number; sat: number; cool: readonly [number, number, number]; fade: readonly [number, number] };
/** How much of the grade a road time t gets: all of it to fade[0], none from fade[1] (the sunset frames keep their own light). */
export const gradeShare = (g: CoastGrade, t: number): number => 1 - Math.min(Math.max((t - g.fade[0]) / (g.fade[1] - g.fade[0]), 0), 1);
const GRADE_GLSL = /* glsl */ `
uniform float uKcK;uniform vec3 uKcGain;uniform vec3 uKcPCS;uniform vec3 uKcCool;
vec3 kcGrade(vec3 c0){vec3 c=c0*uKcGain;float l=max(dot(c,vec3(.2126,.7152,.0722)),1e-6);c=mix(vec3(l),c,uKcPCS.z);
  float l2=max(dot(c,vec3(.2126,.7152,.0722)),1e-6);float ln=uKcPCS.x*pow(l2/uKcPCS.x,uKcPCS.y);c*=ln/l2;
  c*=mix(vec3(1.),uKcCool,1.-smoothstep(0.,1.5*uKcPCS.x,ln));return mix(c0,c,uKcK);}
`;
/**
 * Grades every surface of the coast's scene (its sky dome too) at the end of its shader, by a share the take's clock sets. At share 0 a
 * surface draws exactly as before. The gap under the door (NoBlending, alpha 0) is left alone.
 */
export function gradeCoast(THREE: typeof T, scene: T.Scene, g: CoastGrade): { uKcK: { value: number } } {
  const u = {
    uKcK: { value: 1 },
    uKcGain: { value: new THREE.Vector3(...g.gain) },
    uKcPCS: { value: new THREE.Vector3(g.pivot, g.contrast, g.sat) },
    uKcCool: { value: new THREE.Vector3(...g.cool) },
  };
  const seen = new Set<T.Material>();
  scene.traverse((n) => {
    const mats = (n as T.Mesh).material;
    if (!mats) return;
    for (const m of Array.isArray(mats) ? mats : [mats]) {
      if (seen.has(m) || m.blending === THREE.NoBlending) continue;
      seen.add(m);
      const sm = m as T.ShaderMaterial;
      if (sm.isShaderMaterial) {
        if (!sm.fragmentShader.includes("gl_FragColor = vec4(c, 1.0);")) continue;
        Object.assign(sm.uniforms, u);
        sm.fragmentShader = sm.fragmentShader.replace("void main(){", GRADE_GLSL + "void main(){").replace("gl_FragColor = vec4(c, 1.0);", "gl_FragColor = vec4(kcGrade(c), 1.0);");
        sm.needsUpdate = true;
        continue;
      }
      const base = m.onBeforeCompile;
      const key = m.customProgramCacheKey();
      m.onBeforeCompile = (sh, r) => {
        base.call(m, sh, r);
        Object.assign(sh.uniforms, u);
        sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\n" + GRADE_GLSL).replace("#include <fog_fragment>", "#include <fog_fragment>\ngl_FragColor.rgb=kcGrade(gl_FragColor.rgb);");
      };
      m.customProgramCacheKey = () => key + "|kcgrade";
      m.needsUpdate = true;
    }
  });
  return u;
}

/**
 * Puts the kit coast in the code coast's place: its cottage, quay, trees and the outlet's bank face hidden, the packs, the trees and the
 * blades added, the ground's material swapped. `aniso`: the renderer's largest anisotropy (the cards' leaf picture). `sun`: the
 * direction to the coast's first sun (look.ts `coast`), which the trees keep their shade off the brook from. `grade`: the look's grade
 * for the coast, faded out by the take's clock (gradeCoast). `real`: `?look=real`, with the letter's size at road time t: one water and a
 * clouded sky (realcoast.ts) in place of the brook, the sea and their mirrors.
 */
export function makeKitCoast(THREE: typeof T, coast: Coast, a: KitCoastAssets, aniso: number, grade?: CoastGrade, real?: { size(t: number): number }): KitCoast {
  const P = coast.parts;
  for (const o of [P.bankFace, P.bankTop, P.trees, ...P.house]) o.visible = false;
  const group = new THREE.Group();
  group.name = "kitCoast";
  const counts: Record<string, number> = {};
  const tris = (g: T.BufferGeometry): number => (g.index ? g.index.count : g.getAttribute("position").count) / 3;

  // The packs: one mesh per piece and slot (so a piece off screen is culled), each with its slot's material.
  const mats = new Map<string, T.MeshStandardMaterial>();
  const glass: T.MeshStandardMaterial[] = [];
  const turf: Float32Array[] = [];
  const block: Float32Array[] = [];
  const solid: Float32Array[] = [];
  let packTris = 0;
  const housed: [T.Mesh, string][] = [];
  const realMats = new Map<string, T.MeshStandardMaterial>();
  for (const root of [a.cottage, a.bank]) {
    root.updateMatrixWorld(true);
    const groups = new Map<string, { slot: string; own: T.MeshStandardMaterial; geos: T.BufferGeometry[] }>();
    root.traverse((o) => {
      const mesh = o as T.Mesh;
      if (!mesh.isMesh) return;
      const own = mesh.material as T.MeshStandardMaterial;
      const slot = kitSlot(own.name);
      if (!KIT_COAST_SURFACES[slot]) throw new Error("bar 02: the kit coast's slot " + own.name + " has no surface (surfaces.ts KIT_COAST_SURFACES)");
      const g = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
      const key = pieceOf(mesh, root) + "|" + slot;
      if (real && root === a.bank && (slot === "Soil" || (slot === "BrookStone" && !key.startsWith("QuayToe")))) cutBank(g, slot === "BrookStone");
      if (slot !== "Glass" && slot !== "Root") solid.push((g.index ? g.toNonIndexed() : g).getAttribute("position").array as Float32Array);
      if (!groups.has(key)) groups.set(key, { slot, own, geos: [] });
      groups.get(key)!.geos.push(g);
      // The blades' grid: what they stand on, and what they do not grow through.
      if (slot === "Turf" || slot === "BrookStone" || slot === "Soil") {
        const flat = g.index ? g.toNonIndexed() : g;
        const p = flat.getAttribute("position").array as Float32Array;
        (slot === "Turf" ? turf : block).push(p);
      }
    });
    for (const [key, e] of groups) {
      if (!mats.has(e.slot)) {
        const m = coastMaterial(THREE, e.slot, KIT_COAST_SURFACES[e.slot]!, e.own, a);
        if (e.slot === "Glass") {
          m.emissive.setHex(0xffa458);
          m.emissiveIntensity = 0;
          glass.push(m);
        }
        mats.set(e.slot, m);
      }
      const geo = mergeWorld(THREE, e.geos, false);
      packTris += tris(geo);
      const own = real ? realCoastSurface(THREE, realMats, key) : null;
      const o = new THREE.Mesh(geo, own ? own[1] : mats.get(e.slot)!);
      o.name = "kitcoast:" + key;
      if (root === a.cottage && /^(Quay|Step)\|/.test(key)) housed.push([o, e.slot]);
      // The quay's rubble toe (the bank pack's QuayToe) draws after the quay's mirror, which would otherwise add onto it.
      if (root === a.bank && key.startsWith("QuayToe|")) o.renderOrder = 2;
      o.castShadow = e.slot !== "Glass";
      o.receiveShadow = true;
      group.add(o);
    }
  }
  counts["packTriangles"] = packTris;

  // The ground: the height field keeps its shape, with the beach's waterline wandering (shoreGround); its surface is the scan, on
  // world x and z.
  const floorAt = real ? (x: number, z: number): number => shoreGround(x, z) - underBank(x, z) : shoreGround;
  const gg = P.ground.geometry;
  const gp = gg.getAttribute("position");
  const guv = gg.getAttribute("uv");
  const span = COAST_GROUND.metres * COAST_UPM;
  for (let i = 0; i < gp.count; i++) {
    guv.setXY(i, gp.getX(i) / span, -gp.getZ(i) / span);
    gp.setY(i, floorAt(gp.getX(i), gp.getZ(i)));
  }
  guv.needsUpdate = true;
  gp.needsUpdate = true;
  gg.computeVertexNormals();
  P.ground.material = groundMaterial(THREE, a);
  P.ground.receiveShadow = true;

  // The sky each point sees (heightMap, SKY_GLSL) on every kit surface and the ground; the wet line on the packs' stone; the fill in
  // shade (KIT_FILL) on all of them, set each frame from the coast's sun and sky.
  const fill: CoastFill = { uKcFillB: { value: new THREE.Color(0, 0, 0) }, uKcFillS: { value: new THREE.Color(0, 0, 0) } };
  const lights = coast.s.scene.children;
  const sunL = lights.find((o) => (o as T.DirectionalLight).isDirectionalLight && (o as T.DirectionalLight).castShadow) as T.DirectionalLight;
  const hemiL = lights.find((o) => (o as T.HemisphereLight).isHemisphereLight) as T.HemisphereLight;
  if (!sunL || !hemiL) throw new Error("bar 02: the kit coast found no sun or no sky light on the coast");
  const toSun = new THREE.Vector3();
  const land = heightMap(solid, floorAt);
  const sky = skyMap(THREE, land);
  for (const [slot, m] of mats) if (slot !== "Glass") finishCoast(THREE, m, sky, slot !== "Turf" && slot !== "Root", fill);
  finishCoast(THREE, P.ground.material as T.MeshStandardMaterial, sky, false, fill);
  const keel = { value: 0 };
  paperUnderLook(THREE, coast.s.letter.group, fill, keel);

  // The trees: each piece's parts instanced over the spots placeTrees gives; far copies leave out their shoots and twigs.
  a.trees.updateMatrixWorld(true);
  const pieces = a.trees.children.filter((c) => c.children.length > 0);
  const sizes = pieces.map((p) => {
    const b = new THREE.Box3();
    p.traverse((o) => {
      const mm = o as T.Mesh;
      if (mm.isMesh && (mm.material as T.MeshStandardMaterial).map) b.expandByObject(mm);
    });
    return { half: (Math.max(b.max.x - b.min.x, b.max.z - b.min.z) / 2) * COAST_UPM, top: b.max.y * COAST_UPM };
  });
  // The triangle cut: a copy the take's camera never has in frame is not drawn; one it has in frame but never comes within
  // TREE_VIEW.near of leaves out its shoots and twigs (treeSight).
  const sight = placeTrees(sizes).map((s) => ({ s, v: treeSight(s, sizes[s.piece]!) }));
  const spots = sight.filter((e) => e.v.seen).map((e) => ({ ...e.s, near: e.v.nearest < TREE_VIEW.near }));
  const depth = cardDepth(THREE);
  counts["trees"] = spots.length;
  counts["treesNear"] = spots.filter((s) => s.near).length;
  let treeTris = 0;
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const v = new THREE.Vector3();
  const sc = new THREE.Vector3();
  const tint = new THREE.Color();
  // Weathered bark: greyer and darker than the pack's clean wood.
  const bark = new Map<T.Material, T.MeshStandardMaterial>();
  const barks = (m: T.MeshStandardMaterial): T.MeshStandardMaterial => {
    if (!bark.has(m)) {
      const b = m.clone();
      b.color.multiply(tint.setRGB(0.4, 0.44, 0.46));
      bark.set(m, b);
    }
    return bark.get(m)!;
  };
  pieces.forEach((piece, pi) => {
    const mine = spots.filter((s) => s.piece === pi);
    if (!mine.length) return;
    piece.traverse((o) => {
      const mesh = o as T.Mesh;
      if (!mesh.isMesh) return;
      const part = mesh.name.split("/").pop() ?? mesh.name;
      const fine = /Shoots|Twigs/.test(mesh.name);
      const use = fine ? mine.filter((s) => s.near) : mine;
      if (!use.length) return;
      const geo = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
      const mat = real && !(mesh.material as T.MeshStandardMaterial).map ? barks(mesh.material as T.MeshStandardMaterial) : (mesh.material as T.MeshStandardMaterial);
      if (mat.map) cardMaterial(THREE, mat, aniso);
      const inst = new THREE.InstancedMesh(geo, mat, use.length);
      inst.name = "kitcoast:tree:" + piece.name + ":" + part;
      use.forEach((s, i) => {
        q.setFromAxisAngle(up, s.yaw);
        sc.setScalar(COAST_UPM * s.k);
        m4.compose(v.set(s.x, s.y - 0.05, s.z), q, sc);
        inst.setMatrixAt(i, m4);
        if (mat.map) inst.setColorAt(i, tint.setRGB(0.88 + 0.24 * ((s.yaw * 7.3) % 1), 0.9 + 0.2 * ((s.k * 13.1) % 1), 0.9));
        if (mat.map && real) inst.setColorAt(i, tint.setRGB(0.72 + 0.2 * ((s.yaw * 7.3) % 1), 0.46 + 0.1 * ((s.k * 13.1) % 1), 0.5));
      });
      inst.castShadow = inst.receiveShadow = true;
      if (mat.map) inst.customDepthMaterial = depth;
      inst.computeBoundingSphere();
      treeTris += tris(geo) * use.length;
      group.add(inst);
    });
  });
  counts["treeTriangles"] = treeTris;

  // The grass and the rushes near the brook.
  const grid = rasterBank(turf, block);
  const bm = bladeMaterial(THREE, "KitCoastBlade");
  finishCoast(THREE, bm, sky, false, fill);
  if (real) {
    const at = (x: number, z: number): number => {
      const i = Math.floor((x - land.x0) / land.cell);
      const j = Math.floor((z - land.z0) / land.cell);
      return i < 0 || j < 0 || i >= land.nx || j >= land.nz ? shoreGround(x, z) : land.h[j * land.nx + i]!;
    };
    const stones = bankStones(THREE, realMats, at);
    const tufts = bankTufts(THREE, tuftGeometry(THREE, REAL_TIERS.grass[1].tuft), bm, at);
    group.add(tufts.mesh);
    const shrubs = bankShrubs(THREE, bm, at);
    group.add(...stones.meshes, ...shrubs.meshes);
    counts["realBankTriangles"] = stones.triangles + shrubs.triangles + tufts.triangles;
    // The pack leaves two straight open slots across the way in, a hand apart (its paving's strip before the threshold): one worn stone lies there.
    const lip = realMats.get("RealStone");
    if (lip) {
      const o = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 0.26, 1, 1).rotateX(-Math.PI / 2), lip);
      o.position.set(DOOR.x, SILL + 0.003, DOOR.z - 0.885);
      o.receiveShadow = true;
      o.name = "realbank:lip";
      group.add(o);
    }
    for (const m of realMats.values()) finishCoast(THREE, m, sky, false, fill);
  }
  if (real)
    pieces.forEach((piece, pi) => {
      const mine = spots.filter((s) => s.piece === pi);
      const thin: number[] = [];
      piece.traverse((o) => {
        const mesh = o as T.Mesh;
        if (!mesh.isMesh || !/Shoots|Twigs/.test(mesh.name)) return;
        const p = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld).getAttribute("position").array;
        for (let i = 0; i < p.length; i++) thin.push(p[i]!);
      });
      if (!mine.length || !thin.length) return;
      const o = new THREE.InstancedMesh(twigLeaves(THREE, Float32Array.from(thin), 2800, 11 + pi, 0.032), bm, mine.length);
      o.name = "realbank:leaves:" + pi;
      mine.forEach((s, i) => {
        q.setFromAxisAngle(up, s.yaw);
        o.setMatrixAt(i, m4.compose(v.set(s.x, s.y - 0.05, s.z), q, sc.setScalar(COAST_UPM * s.k)));
        o.setColorAt(i, tint.setRGB(0.85 + 0.4 * ((s.yaw * 7.3) % 1), 0.85 + 0.25 * ((s.k * 13.1) % 1), 0.8));
      });
      o.receiveShadow = true;
      o.computeBoundingSphere();
      counts["leafTriangles"] = (counts["leafTriangles"] ?? 0) + 5600 * mine.length;
      group.add(o);
    });
  for (const kind of ["grass", "rush"] as const) {
    const at = placeBlades(kind, grid);
    const tiers = real ? REAL_TIERS[kind] : kind === "grass" ? GRASS_TIERS : [{ to: Infinity, tuft: RUSH_TUFT }];
    counts[kind + "Tufts"] = at.length / 6;
    counts[kind + "Triangles"] = 0;
    let lo = 0;
    tiers.forEach((tier, ti) => {
      const mine: number[] = [];
      for (let i = 0; i < at.length / 6; i++) {
        const off = Math.abs(at[i * 6]! - LANE_X);
        if (off >= lo && off < tier.to) mine.push(i);
      }
      lo = tier.to;
      if (!mine.length) return;
      const geo = tuftGeometry(THREE, tier.tuft);
      const inst = new THREE.InstancedMesh(geo, bm, mine.length);
      inst.name = "kitcoast:" + kind + (tiers.length > 1 ? ":" + ti : "");
      mine.forEach((i, k) => {
        const [x, y, z, yaw, h, w] = at.subarray(i * 6, i * 6 + 6) as unknown as number[];
        q.setFromAxisAngle(up, yaw!);
        m4.compose(v.set(x!, y!, z!), q, sc.set(h! * w!, h!, h! * w!));
        inst.setMatrixAt(k, m4);
        if (real) inst.setColorAt(k, tint.setRGB(0.75 + 0.55 * ((yaw! * 5.7) % 1), 0.75 + 0.35 * ((yaw! * 3.1) % 1), 0.7 + 0.4 * ((h! * 91) % 1)));
      });
      // Blades take the sun and the shadows on them; they cast none (a blade is narrower than a shadow texel, 18 mm here, and its
      // shadow came out as a blocky pattern on the boat).
      inst.receiveShadow = true;
      inst.computeBoundingSphere();
      counts[kind + "Triangles"]! += mine.length * tris(geo);
      group.add(inst);
    });
  }
  coast.s.scene.add(group);
  if (real) return realKitCoast(THREE, coast, { group, counts, glass, fill, sunL, hemiL, keel, sky, grade, size: real.size });
  const strip = { value: 1 };
  seaUnderLook(P.sea.material as T.MeshStandardMaterial, (coast.s.scene.fog as T.Fog).color, (P.dome.material as T.ShaderMaterial).uniforms["uZ"]!.value as T.Color, strip);
  const mirror = letterMirror(THREE, coast);
  const houseMirror = quayMirror(THREE, housed, mats);
  group.add(houseMirror.group);
  const haze = (coast.s.scene.fog as T.Fog).color;
  const codeGlass = P.glass;
  // The sky and the brook under the look (coastlook.ts), before the grade, so the grade takes their changed shaders in.
  const domeSky = kitSky(THREE, P.dome, haze);
  const mu = brookMirrorUniforms(THREE);
  brookUnderLook(P.brook.material as T.MeshStandardMaterial, sky, mu);
  P.brook.receiveShadow = true;
  const graded = grade ? gradeCoast(THREE, coast.s.scene, grade) : null;
  // The brook's mirror: drawn while the brook is (before BROOK_HELD), ungraded and without the sun's disc.
  let mirrorOn = false;
  let kept = 1;
  const pass = brookMirror(THREE, coast.s, mu, [P.held, P.sea, coast.gap, houseMirror.group], (on) => {
    if (graded) {
      if (on) kept = graded.uKcK.value;
      graded.uKcK.value = on ? 0 : kept;
    }
    domeSky.sun(!on);
  });
  return {
    group,
    counts,
    update(t, time) {
      // The panes glow only once the evening comes (GLASS_GLOW): by day a lit window in a wall in shade read as orange cards.
      const glow = Math.max(codeGlass.emissiveIntensity - GLASS_GLOW.from, 0) * GLASS_GLOW.k;
      for (const g of glass) g.emissiveIntensity = glow;
      toSun.subVectors(sunL.position, sunL.target.position).normalize();
      fill.uKcFillB.value.copy(sunL.color).multiplyScalar(sunL.intensity * KIT_FILL.bounce * Math.max(toSun.y, 0));
      fill.uKcFillS.value.copy(hemiL.color).multiplyScalar(hemiL.intensity * KIT_FILL.sky);
      keel.value = coast.s.letter.group.position.y;
      if (graded) graded.uKcK.value = gradeShare(grade!, t);
      mirror(t, time);
      houseMirror.group.visible = t > BROOK_HELD;
      houseMirror.tint(haze);
      strip.value = t < BROOK_HELD ? 1 : 0;
      domeSky.update(coast.s.camera, P.sunDisc);
      mirrorOn = t < BROOK_HELD;
    },
    pre: (r, w, h) => pass(r, w, h, mirrorOn),
  };
}

/** The rest of the kit coast under `?look=real`: the real sky, the one water and its mirror pass, which runs until the camera is under the door. */
function realKitCoast(
  THREE: typeof T,
  coast: Coast,
  k: { group: T.Group; counts: Record<string, number>; glass: T.MeshStandardMaterial[]; fill: CoastFill; sunL: T.DirectionalLight; hemiL: T.HemisphereLight; keel: { value: number }; sky: SkyMap; grade: CoastGrade | undefined; size(t: number): number },
): KitCoast {
  const P = coast.parts;
  P.sea.visible = false;
  const scene = coast.s.scene;
  const haze = (scene.fog as T.Fog).color;
  const dome = realSky(THREE, P.dome, haze);
  const mu = brookMirrorUniforms(THREE);
  mu.uKbReflK.value.x = 0.42;
  const water = realWater(THREE, k.sky, mu, dome.u);
  scene.add(water.mesh);
  k.counts["realWaterTriangles"] = water.mesh.geometry.index!.count / 3;
  const graded = k.grade ? gradeCoast(THREE, scene, k.grade) : null;
  let level = SEA_Y;
  let mirrorOn = false;
  let kept = 1;
  let back: T.Scene["background"] = null;
  let alpha = 1;
  let shown = true;
  // The mirror's picture keeps alpha 0 where nothing stands: no dome and no background in it, on a clear of alpha 0.
  const pass = brookMirror(
    THREE,
    coast.s,
    mu,
    [P.sea, coast.gap, P.dome],
    (on, r) => {
      if (graded) {
        if (on) kept = graded.uKcK.value;
        graded.uKcK.value = on ? 0 : kept;
      }
      // Still in the culvert the town draws the boat; this water shows its picture there too.
      const boat = coast.s.letter.group;
      if (on) shown = boat.visible;
      boat.visible = shown || (on && boat.position.z > OUTLET[2] && boat.position.z < OUTLET[2] + 4);
      if (on) {
        back = scene.background;
        alpha = r.getClearAlpha();
        scene.background = null;
        r.setClearAlpha(0);
      } else {
        scene.background = back;
        r.setClearAlpha(alpha);
      }
    },
    () => level,
  );
  const toSun = new THREE.Vector3();
  const sunC = new THREE.Color();
  const amb = new THREE.Color();
  return {
    group: k.group,
    counts: k.counts,
    update(t, time) {
      const glow = Math.max(P.glass.emissiveIntensity - GLASS_GLOW.from, 0) * GLASS_GLOW.k;
      for (const g of k.glass) g.emissiveIntensity = glow;
      toSun.subVectors(k.sunL.position, k.sunL.target.position).normalize();
      k.fill.uKcFillB.value.copy(k.sunL.color).multiplyScalar(k.sunL.intensity * KIT_FILL.bounce * Math.max(toSun.y, 0));
      k.fill.uKcFillS.value.copy(k.hemiL.color).multiplyScalar(k.hemiL.intensity * KIT_FILL.sky);
      const g = coast.s.letter.group;
      k.keel.value = -1e3; // the real sheet darkens itself at the water (realpaper.ts)
      if (graded) graded.uKcK.value = gradeShare(k.grade!, t);
      // The water's own level at the boat, so the boat's picture in it starts where the hull does.
      // (Under the arch, where the water stands higher, the banks come first: realcoast.ts looks them up from there.)
      level = SEA_Y + (realAfloat(t, g.position.x, 0, g.position.z, 1).level - SEA_Y) * ease(t, 24.8, 25.3) + realSeaHeight(g.position.x, g.position.z, time) * realSwellShare(t, g.position.z);
      dome.update(coast.s.camera, P.sunDisc, time);
      sunC.copy(k.sunL.color).multiplyScalar(k.sunL.intensity);
      amb.copy(k.hemiL.color).multiplyScalar(k.hemiL.intensity / Math.PI).add(haze.clone().multiplyScalar(0.12));
      water.update(coast.s.camera, t, time, k.size(t), { sun: sunC, amb });
      mu.uKbReflK.value.y = level;
      mirrorOn = t > 22.5 && t < 36.8; // it starts while the boat covers the outlet; after, no water is in the picture
    },
    pre: (r, w, h) => pass(r, w, h, mirrorOn),
  };
}

/**
 * The sea under the look: its surface broken by longer and finer ripples as well as the code's, so the sun's path breaks into many
 * glints and more of the warm sky shows in the tilted faces; its body a little lighter. The code's sea body is replaced by text, so
 * a change there fails loudly here.
 */
export const SEA_BODY = { code: "col=vec3(.02,.05,.06);h=k*.006*w;r=.12;", look: "float w2=fbm(vec3(p.xz*.8+uTime*vec2(.05,-.2),uTime*.25));float w3=fbm(vec3(p.xz*7.-uTime*vec2(.2,.8),uTime*.8));col=vec3(.06,.085,.09);h=k*(.012*w+.006*w3)+.035*w2;r=.1;", env: 1, fresnel: 0.02, sky: 0.75 } as const;
function seaUnderLook(m: T.MeshStandardMaterial, low: T.Color, high: T.Color, strip: { value: number }): void {
  m.envMapIntensity = SEA_BODY.env;
  const base = m.onBeforeCompile;
  const key = m.customProgramCacheKey();
  m.onBeforeCompile = (sh, r) => {
    base.call(m, sh, r);
    if (!sh.fragmentShader.includes(SEA_BODY.code)) throw new Error("bar 02: the code sea's body changed (kitcoast.ts SEA_BODY)");
    sh.uniforms["uKcSeaLow"] = { value: low };
    sh.uniforms["uKcSeaHigh"] = { value: high };
    sh.uniforms["uKcStrip"] = strip;
    // The sky in the tilted water, by Fresnel's rule (water, F0 0.02): the environment the sea read was the sky's blur at one of five
    // moments, and close in it mirrored almost nothing. The sky it shows is between the haze (the low sky's colour at every moment of
    // the day) and the dome's zenith. While the brook's strip is drawn, the sea near the shore keeps the code's look, coming in over 22
    // units past the strip's end, so no seam shows where the strip fades out over it (water.ts BROOK: fading from z -74.2 to -77).
    sh.fragmentShader = sh.fragmentShader
      .replace(SEA_BODY.code, SEA_BODY.look)
      .replace("#include <common>", "#include <common>\nuniform vec3 uKcSeaLow;uniform vec3 uKcSeaHigh;uniform float uKcStrip;")
      .replace(
        "#include <lights_fragment_end>",
        `#include <lights_fragment_end>
{float cv=clamp(dot(normal,normalize(vViewPosition)),0.,1.);
 float under=uKcStrip*smoothstep(-96.,-74.2,vWP.z);
 reflectedLight.indirectSpecular+=(1.-under)*${SEA_BODY.sky.toFixed(2)}*mix(uKcSeaLow,uKcSeaHigh,.35)*(${SEA_BODY.fresnel.toFixed(3)}+${(1 - SEA_BODY.fresnel).toFixed(3)}*pow(1.-cv,5.));}`,
      );
  };
  m.customProgramCacheKey = () => key + "|kcsea";
  m.needsUpdate = true;
}

/**
 * The quay in the sea (once the camera is out on it, past BROOK_HELD): its Quay and Step pieces drawn again, turned over in the sea's
 * rest level, unlit (their colour pictures tinted by the low sky's colour, the haze's, times QUAY_MIRROR.k, so the image darkens with
 * the day as the quay does), laid over the sea at QUAY_MIRROR.share only where its surface stands in front
 * (and only what stood over the water: what lies under it would turn over into the air). Without it the quay's coping met the water in
 * a cut line, and the house read as floating on it. Only the quay: every surface behind the sea's adds its light, so the whole cottage
 * turned over came out as a pale ghost of every wall at once. The swell does not move it.
 */
export const QUAY_MIRROR = { k: 0.9, share: 0.35, plan: { x: [0.4, 15.6], z: [-82.6, -73.1] } } as const;
/**
 * A mirror image (a point turned over in the sea's rest level) shows only where the sea's surface is the first thing the eye meets on
 * its way to it: where that way crosses the water inside the quay's plan (QUAY_MIRROR.plan), the quay stands in front, and the image
 * is dropped. The depth test alone (GreaterEqual) let it show through the quay's coping and doorstep as a pale ghost.
 */
/** A mirror image takes the place of the sky the water showed there, by `share` (Fresnel's rule at that slant): the frame's colour
 * mixed by a constant share (an opaque material's own alpha is forced to 1, so its opacity cannot carry it), its alpha left as it was. */
function mirrorBlend(THREE: typeof T, m: T.Material, share: number): void {
  Object.assign(m, { blendEquation: THREE.AddEquation, blendSrc: THREE.ConstantAlphaFactor, blendDst: THREE.OneMinusConstantAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, blendAlpha: share });
}
function seaOnly(m: T.Material, key: string): void {
  const Q = QUAY_MIRROR.plan;
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vKcM;").replace("#include <fog_vertex>", "vKcM=(modelMatrix*vec4(transformed,1.)).xyz;\n#include <fog_vertex>");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vKcM;").replace(
      "void main() {",
      `void main() {
if(vKcM.y>${SEA_Y.toFixed(3)})discard;
{float k=(${SEA_Y.toFixed(3)}-cameraPosition.y)/(vKcM.y-cameraPosition.y);vec2 w=cameraPosition.xz+k*(vKcM.xz-cameraPosition.xz);
 if(w.x>${Q.x[0].toFixed(2)}&&w.x<${Q.x[1].toFixed(2)}&&w.y>${Q.z[0].toFixed(2)}&&w.y<${Q.z[1].toFixed(2)})discard;}`,
    );
  };
  m.customProgramCacheKey = () => "kitcoast|seaonly|" + key;
}
function quayMirror(THREE: typeof T, housed: readonly [T.Mesh, string][], mats: ReadonlyMap<string, T.MeshStandardMaterial>): { group: T.Group; tint(sky: T.Color): void } {
  const g = new THREE.Group();
  g.name = "kitcoast:quayMirror";
  g.matrixAutoUpdate = false;
  g.matrix.set(1, 0, 0, 0, 0, -1, 0, 2 * SEA_Y, 0, 0, 1, 0, 0, 0, 0, 1);
  g.matrixWorldNeedsUpdate = true; // a hand-set matrix is not carried into the world matrix without this
  g.visible = false;
  const flat = new Map<string, T.MeshBasicMaterial>();
  for (const [o, slot] of housed) {
    if (!flat.has(slot)) {
      const src = mats.get(slot)!;
      const m = new THREE.MeshBasicMaterial({ color: src.color.clone(), map: src.map, blending: THREE.CustomBlending, depthWrite: false, depthFunc: THREE.GreaterEqualDepth });
      mirrorBlend(THREE, m, QUAY_MIRROR.share);
      m.name = "KitCoastQuayMirror" + slot;
      seaOnly(m, "quay");
      flat.set(slot, m);
    }
    const c = new THREE.Mesh(o.geometry, flat.get(slot)!);
    c.renderOrder = 1;
    g.add(c);
  }
  const own = [...flat].map(([slot, m]) => [m, mats.get(slot)!.color.clone()] as const);
  return {
    group: g,
    tint(sky) {
      for (const [m, c] of own) m.color.copy(c).multiply(sky).multiplyScalar(QUAY_MIRROR.k);
    },
  };
}

/**
 * The letter's mirror on the open sea (from BROOK_HELD until it climbs out at 35.95 s; the brook mirrors it itself before that): each of
 * its meshes drawn again, turned over in the sea's surface under it, faint, and only where the sea's surface stands in front of it (so
 * the quay and the letter hide it). And rings spreading from where it sits in the water.
 */
export const MIRROR = { from: BROOK_HELD, to: 35.95, color: 0xc8c0b0, share: 0.3, lift: [0.01, 0.06], ring: { size: 2.6, speed: 0.32, alpha: 0.06 } } as const;
/** How much of the letter's mirror shows when its keel stands `rise` units over the water under it: all of it afloat, none once it is
 * lifted out (as it climbed the step at 35.5 s its image hung under it with a gap, and it read as hovering). The rings
 * go with it. */
export const mirrorShare = (rise: number): number => 1 - Math.min(Math.max((rise - MIRROR.lift[0]) / (MIRROR.lift[1] - MIRROR.lift[0]), 0), 1);
function letterMirror(THREE: typeof T, coast: Coast): (t: number, time: number) => void {
  const g = coast.s.letter.group;
  // Drawn among the solid things, after the sea and the quay and before the letter (renderOrder), laid over what is behind it: so it
  // shows where the sea's surface stands in front of it (seaOnly) and the letter itself still draws over it.
  // Added in colour only: the frame's alpha (the gap under the door, the letter's glow) is left as it was.
  const mat = new THREE.MeshBasicMaterial({ color: MIRROR.color, side: THREE.DoubleSide, blending: THREE.CustomBlending, depthWrite: false, depthFunc: THREE.GreaterEqualDepth, fog: false });
  mirrorBlend(THREE, mat, MIRROR.share);
  mat.name = "KitCoastLetterMirror";
  seaOnly(mat, "letter");
  const pairs: [T.Mesh, T.Mesh][] = [];
  g.traverse((o) => {
    const m = o as T.Mesh;
    if (!m.isMesh) return;
    const c = new THREE.Mesh(m.geometry, mat);
    c.matrixAutoUpdate = false;
    c.matrixWorldAutoUpdate = false;
    c.frustumCulled = false;
    c.visible = false;
    c.renderOrder = 1;
    m.renderOrder = 2;
    c.name = "kitcoast:letterMirror";
    coast.s.scene.add(c);
    pairs.push([m, c]);
  });
  const rm = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uT: { value: 0 }, uA: { value: MIRROR.ring.alpha } },
    vertexShader: "varying vec2 vU;void main(){vU=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader:
      "uniform float uT;uniform float uA;varying vec2 vU;void main(){float d=length(vU);float an=atan(vU.y,vU.x);float a=0.;for(int i=0;i<3;i++){float f=fract(uT+float(i)/3.);float fi=float(i);float r=.2+.75*f+.07*sin(an*3.+fi*2.)+.04*sin(an*7.+fi*5.3)+.02*sin(an*17.+fi);float arc=smoothstep(-.2,.6,sin(an*4.+fi*2.7+uT*1.3)*sin(an*2.3+fi*4.1));a+=exp(-pow((d-r)/(.035+.03*f),2.))*(1.-f)*(1.-f)*arc;}a*=uA*smoothstep(1.,.8,d);gl_FragColor=vec4(vec3(.62,.6,.56),a);}",
  });
  rm.name = "KitCoastLetterRings";
  const ring = new THREE.Mesh(new THREE.PlaneGeometry(MIRROR.ring.size, MIRROR.ring.size).rotateX(-Math.PI / 2), rm);
  ring.name = "kitcoast:letterRings";
  ring.renderOrder = 4;
  ring.visible = false;
  coast.s.scene.add(ring);
  const flip = new THREE.Matrix4();
  const paper = new THREE.Color(MIRROR.color);
  const haze = (coast.s.scene.fog as T.Fog).color;
  return (t, time) => {
    const sh = seaHeight(g.position.x, g.position.z, time);
    const y0 = SEA_Y + sh;
    // The letter's own height over the sea's rest level, without the swell it rides (coast.ts onSwell): how far its path has lifted it.
    const share = mirrorShare(g.position.y - sh * boatSwell(t, g.position.z) - SEA_Y);
    const on = t > MIRROR.from && t < MIRROR.to && g.visible && share > 0;
    ring.visible = on;
    for (const [, c] of pairs) c.visible = false;
    if (!on) return;
    mat.blendAlpha = MIRROR.share * share;
    rm.uniforms["uA"]!.value = MIRROR.ring.alpha * share;
    flip.set(1, 0, 0, 0, 0, -1, 0, 2 * y0, 0, 0, 1, 0, 0, 0, 0, 1);
    g.updateMatrixWorld(true);
    for (const [m, c] of pairs) {
      let shown = m.visible;
      for (let p = m.parent; p && shown && p !== g.parent; p = p.parent) shown = p.visible;
      c.visible = shown;
      c.matrixWorld.multiplyMatrices(flip, m.matrixWorld);
    }
    mat.color.copy(paper).multiply(haze);
    ring.position.set(g.position.x, y0 + 0.015, g.position.z);
    rm.uniforms["uT"]!.value = time * MIRROR.ring.speed;
  };
}
