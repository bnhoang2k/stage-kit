// The slots. A model names its surfaces; this file alone says what fills each name. No other file names a picture.
// `temporary` pictures come from surfaces/make_temporary.py. The bar is kept for its camera move and hand-offs; copy
// those, never its look, while any surface here is `temporary`. Swapping each one for paint-kit's version is an open item: only this file changes. `paint-kit` pictures were drawn by paint-kit
// (surfaces/make_paper.mjs). `plain` has none.
import type * as T from "three";
import { codeMaterial, type Coded } from "./coded.js";

export type Surface = {
  /** `code`: worked out per pixel in three.js (coded.ts), the default for every place after the desk (a deliberate choice). */
  maker: "temporary" | "paint-kit" | "plain" | "code";
  code?: Coded;
  /** The picture set, `<file>_color`, `<file>_normal`, `<file>_rough`, in bars/02-letter/surfaces. */
  file?: string;
  /** How many metres one picture covers. The models carry texture coordinates in metres. */
  metres?: number;
  tint?: number;
  bumps?: number;
  rough?: number;
  metal?: number;
};

export const SURFACES: Record<string, Surface> = {
  DeskTop: { maker: "temporary", file: "wood", metres: 0.6, tint: 0xcfd8d0, bumps: 0.3, rough: 1.15 },
  DeskFrame: { maker: "temporary", file: "wood", metres: 0.5, tint: 0xc4c8c0, bumps: 0.4 },
  TrimPaint: { maker: "temporary", file: "paint", metres: 0.5, tint: 0xe8dfd0, bumps: 0.8 },
  Plaster: { maker: "temporary", file: "plaster", metres: 1.5, bumps: 1.0 },
  ClothRed: { maker: "temporary", file: "cloth", metres: 0.04, tint: 0x8e2f2a },
  ClothGreen: { maker: "temporary", file: "cloth", metres: 0.04, tint: 0x2f5a48 },
  Pages: { maker: "temporary", file: "pages", metres: 0.06 },
  PencilPaint: { maker: "plain", tint: 0xc98a1c, rough: 0.35 },
  PencilWood: { maker: "plain", tint: 0xc79a6b, rough: 0.8 },
  Lead: { maker: "plain", tint: 0x2c2c30, rough: 0.4 },
  Brass: { maker: "plain", tint: 0xb58a3e, rough: 0.32, metal: 1 },
  LampPaint: { maker: "plain", tint: 0x20302c, rough: 0.42 },
  LampIron: { maker: "plain", tint: 0x24272a, rough: 0.5, metal: 0.4 },
  SocketBlack: { maker: "plain", tint: 0x101012, rough: 0.5 },
  Cord: { maker: "plain", tint: 0x18181a, rough: 0.7 },
  Glass: { maker: "plain", tint: 0x0b1324, rough: 0.06 },
  // The town, made in code.
  Slate: { maker: "code", code: { kind: "slate" } },
  SlateWet: { maker: "code", code: { kind: "slate", wet: 0.85 } },
  Wall: { maker: "code", code: { kind: "wall" } },
  WallWet: { maker: "code", code: { kind: "wall", wet: 0.35 } },
  Brick: { maker: "code", code: { kind: "wall", brick: true } },
  BrickWet: { maker: "code", code: { kind: "wall", brick: true, wet: 0.35 } },
  Clay: { maker: "code", code: { kind: "clay" } },
  ClayWet: { maker: "code", code: { kind: "clay", wet: 0.6 } },
  // The lane, its gutter and the culvert (change C and D).
  CobbleWet: { maker: "code", code: { kind: "cobble", wet: 0.7 } },
  StoneWet: { maker: "code", code: { kind: "stone", wet: 0.45 } },
  Pipe: { maker: "code", code: { kind: "pipe" } },
  GutterWater: { maker: "code", code: { kind: "water", tint: 0x9aa4a8 } },
  // The coast: the stream, its banks, the sea and the house on the shore (changes D to F), and the room behind its door (G).
  BrookWater: { maker: "code", code: { kind: "water", tint: 0x9fb8a0 } },
  Meadow: { maker: "code", code: { kind: "meadow" } },
  Bark: { maker: "code", code: { kind: "bark" } },
  Leaves: { maker: "code", code: { kind: "leaves" } },
  Sea: { maker: "code", code: { kind: "sea" } },
  // `scale`: the town's patterns are sized for 1 unit = 5 m; here 1 unit is 0.43 m, so they are drawn larger.
  Stone: { maker: "code", code: { kind: "stone", scale: 0.2 } },
  CottageWall: { maker: "code", code: { kind: "stone", scale: 0.15 } },
  CottageSlate: { maker: "code", code: { kind: "slate", scale: 0.09 } },
  DoorPaint: { maker: "code", code: { kind: "paint", scale: 0.15 } },
  Boards: { maker: "code", code: { kind: "boards" } },
  Limewash: { maker: "code", code: { kind: "limewash" } },
  DeskOak: { maker: "code", code: { kind: "oak" } },
  DeskOakLeg: { maker: "code", code: { kind: "oak", grain: "y", tint: 0xc8a890 } },
  DeskOakSide: { maker: "code", code: { kind: "oak", grain: "z", tint: 0xc8a890 } },
};
export const PAPER = { maker: "paint-kit", front: "paper_written", back: "paper_blank" } as const;

const url = (f: string): string => new URL("../../../../bars/02-letter/surfaces/" + f, import.meta.url).href;
export type Skin = { front: T.Texture; back: T.Texture };
export type Pictures = { of(name: string): T.MeshStandardMaterial; paper: Skin };

/** Loads every picture once and makes one material for each surface name. */
export async function loadSurfaces(THREE: typeof T): Promise<Pictures> {
  const loader = new THREE.TextureLoader();
  const load = async (f: string, colour: boolean): Promise<T.Texture> => {
    const t = await loader.loadAsync(url(f + ".jpg")).catch(() => {
      throw new Error("bar 02: the picture did not load: " + f + ".jpg");
    });
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    if (colour) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const files = [...new Set(Object.values(SURFACES).flatMap((s) => (s.file ? [s.file] : [])))];
  const sets = new Map(await Promise.all(files.map(async (f) => [f, await Promise.all([load(f + "_color", true), load(f + "_normal", false), load(f + "_rough", false)])] as const)));
  const [front, back] = await Promise.all([load(PAPER.front, true), load(PAPER.back, true)]);
  const made = new Map<string, T.MeshStandardMaterial>();
  for (const [name, s] of Object.entries(SURFACES)) {
    if (s.code) {
      const c = codeMaterial(THREE, s.code);
      c.name = name;
      made.set(name, c);
      continue;
    }
    const m = new THREE.MeshStandardMaterial({ color: s.tint ?? 0xffffff, roughness: s.rough ?? 1, metalness: s.metal ?? 0 });
    const set = s.file ? sets.get(s.file) : undefined;
    if (set) {
      // A copy shares the picture and holds its own repeat.
      const [c, n, r] = set.map((t) => {
        const k = t.clone();
        k.repeat.setScalar(1 / (s.metres ?? 1));
        return k;
      }) as [T.Texture, T.Texture, T.Texture];
      m.map = c;
      m.normalMap = n;
      m.normalScale.setScalar(s.bumps ?? 1);
      m.roughnessMap = r;
    }
    m.name = name;
    made.set(name, m);
  }
  return {
    of(name) {
      const m = made.get(name);
      if (!m) throw new Error("bar 02: no surface named " + name);
      return m;
    },
    paper: { front: front!, back: back! },
  };
}
