// The slots. A model names its surfaces; this file alone says what fills each name. No other file names a picture.
// Every picture surface is a paint-kit set (colour, normal and roughness pictures in bars/02-letter/surfaces). 27 surfaces are
// worked out per pixel in three.js (`code`); the rest are a plain colour (`plain`). No stand-in pictures are left. The town's walls
// (code) read scanned stone and brick from Poly Haven (SCANS, in bars/02-letter/surfaces/scan); the code owns their colour.
import type * as T from "three";
import { codeMaterial, propMaterial, type Coded, type FamilyTint, type PropKind, type ScanInput, type WallScan } from "./coded.js";

export type Surface = {
  /** `code`: worked out per pixel in three.js (coded.ts), the default for every place after the desk (a deliberate choice). */
  maker: "paint-kit" | "plain" | "code";
  code?: Coded;
  /** A lane prop's surface (props.ts), made in code by coded.ts propMaterial; its picture, if any, is named in PROPS. */
  prop?: PropKind;
  /** The picture set, `<file>_color`, `<file>_normal`, `<file>_rough`, in bars/02-letter/surfaces. */
  file?: string;
  /** How many metres one picture covers. The models carry texture coordinates in metres. */
  metres?: number;
  /** A candidate set from paint-kit, shown only when the address carries `?try=<name>`. */
  paintKit?: { file: string; metres: number };
  tint?: number;
  bumps?: number;
  rough?: number;
  metal?: number;
};

/**
 * The town's walls: four scans from Poly Haven (CC0; id, author and source files in each set's sidecar, `surfaces/scan/<set>.json`).
 * A wall's colour is worked out in code (coded.ts); a scan gives it its stones, joints and cavities. `detail`: R the scan's tone (its
 * linear luminance over its mean, times 0.5), G its cavities (ambient occlusion), B its height. `color`: a full-colour scan (sRGB)
 * with its cavities multiplied in; one picture, since a second fetch cost a software frame up to a third more. `metres`: one tile. `meanL`: the mean of the tone channel (for brick, the
 * colour's mean linear luminance), measured on the shipped file, so the shader divides it out and owns the wall's brightness.
 * `courses`: where the tile's bed joints fall, as v up the tile (0 to 1, the one on its edge left out; the picture loads flipped, so
 * v = 1 - row / size). The ashlar's courses are brought to one mean tone when packed (its sidecar), so the shader gives each course its
 * own tone by these, and no ladder of light and dark courses repeats at the tile's height.
 */
export const SCANS = {
  brick: { id: "brick_wall_02", metres: 2, meanL: 0.2784, files: { color: "brick_color.webp" } },
  ashlar: { id: "sandstone_blocks_05", metres: 3, meanL: 0.4985, files: { detail: "ashlar_detail.webp" }, courses: [0.1172, 0.2725, 0.4268, 0.5801, 0.7324, 0.8848] },
  rubble: { id: "rustic_stone_wall", metres: 1.52, meanL: 0.4987, files: { detail: "rubble_detail.webp" } },
  harl: { id: "white_stucco_02", metres: 1.8, meanL: 0.5003, files: { detail: "harl_detail.webp" } },
} as const satisfies Record<WallScan, { id: string; metres: number; meanL: number; files: Record<string, string>; courses?: readonly number[] }>;
/** The scans' anisotropic filtering, with trilinear mips (three.js's default). At 1, with one mip level per pixel, a lane wall seen
 * almost edge-on (16.5 to 17.5 s) smeared into long streaks like wood grain that crawled from frame to frame. 4 gave the same picture
 * as the paint-kit sets' 8 (largest channel difference 15 at 17 s); 2 (the cheaper step, taken when the
 * 1920-wide frame at 20 s came out over the baseline) is a little softer where a wall is most oblique (17 s: largest difference
 * 41, mean 0.27 against 4), with no streak; past about 4 to 1 the shader fades the scan to its mean instead (coded.ts scanGraze).
 * Under software GL each step costs a held frame about a tenth (6 to 20 s); on a GPU, next to nothing. */
export const SCAN_ANISO = 2;
/** The town's scale: 1 unit is about 5 m (houses.ts). */
export const TOWN_UNITS_PER_METRE = 0.2;
/** Every scan file a surface reads, as `scan/<file>`, in a fixed order; [] when it reads none. */
export function scanNames(s: Surface): string[] {
  return (s.code?.scans ?? []).flatMap((set) => Object.values(SCANS[set].files).map((f) => "scan/" + f));
}

/** The share of the town's windows lit at night. The sill under a lit window catches its light (the same key, coded.ts). */
export const TOWN_LIT = 0.28;
/** The town's surfaces, night and dawn, in the house types' slot order (houses.ts SLOTS). */
export const TOWN_NIGHT = ["Wall", "Slate", "Clay", "Window", "Dressing", "Iron"] as const;
export const TOWN_DAWN = ["WallWet", "SlateWet", "ClayWet", "WindowDawn", "DressingWet", "IronWet"] as const;
/** What stands above the street (props.ts makeRoofProps), night and dawn: the ribbons, and the solids with the washing. Like the houses,
 * each town draws with its own materials (one material drawn under both towns' fog and light comes out of a seek a level or two
 * different by which town was drawn first). */
export const ROOF_NIGHT = ["WireNight", "DishNight"] as const;
export const ROOF_DAWN = ["Wire", "Dish"] as const;
/**
 * The night's walls (Wall, Brick): each family's albedo tinted against the moon's blue (its light 0x9fb6e8, the sky 0x6e86bd), so
 * sandstone still reads honey, brick redder, harl paler and cooler; linear gains on brick, ashlar, rubble and harl, by eye at 6 s.
 * The houses' tone spreads wider than at dawn, so neighbours part in the moon's half light. The dawn's walls are untinted.
 */
export const NIGHT_FAMILY: FamilyTint = {
  fam: [
    [1.75, 1.07, 0.58],
    [1.36, 0.92, 0.31],
    [1.15, 0.92, 0.55],
    [0.95, 0.93, 0.8],
  ],
  spread: 0.32,
};

export const SURFACES: Record<string, Surface> = {
  DeskTop: { maker: "paint-kit", file: "wood", metres: 0.6, bumps: 1, rough: 1.15 },
  DeskFrame: { maker: "paint-kit", file: "wood", metres: 0.6, bumps: 1 },
  TrimPaint: { maker: "paint-kit", file: "trim_paint", metres: 0.5, bumps: 1 },
  Plaster: { maker: "paint-kit", file: "plaster", metres: 1.5, bumps: 1 },
  ClothRed: { maker: "paint-kit", file: "cloth", metres: 0.04, tint: 0x8e2f2a, bumps: 1 },
  ClothGreen: { maker: "paint-kit", file: "cloth", metres: 0.04, tint: 0x2f5a48, bumps: 1 },
  Pages: { maker: "paint-kit", file: "pages", metres: 0.06, bumps: 1 },
  PencilPaint: { maker: "plain", tint: 0xc98a1c, rough: 0.35 },
  PencilWood: { maker: "plain", tint: 0xc79a6b, rough: 0.8 },
  Lead: { maker: "plain", tint: 0x2c2c30, rough: 0.4 },
  Brass: { maker: "plain", tint: 0xb58a3e, rough: 0.32, metal: 1 },
  LampPaint: { maker: "plain", tint: 0x20302c, rough: 0.42 },
  LampIron: { maker: "plain", tint: 0x24272a, rough: 0.5, metal: 0.4 },
  SocketBlack: { maker: "plain", tint: 0x101012, rough: 0.5 },
  Cord: { maker: "plain", tint: 0x18181a, rough: 0.7 },
  Glass: { maker: "plain", tint: 0x0b1324, rough: 0.06 },
  // The town, made in code. Its houses' walls darken down the gaps between them (`canyon`).
  Slate: { maker: "code", code: { kind: "slate", town: true } },
  // `rain`: wet slate by slate (coded.ts SLATE_RAIN), on the take's clock (take.ts RAIN_CLOCK).
  SlateWet: { maker: "code", code: { kind: "slate", town: true, wet: 0.85, rain: true } },
  // The town's walls: brick, coursed sandstone, rubble or harl, each from a scan (SCANS); the landing's chimney is brick.
  Wall: { maker: "code", code: { kind: "wall", canyon: true, lit: TOWN_LIT, scans: ["brick", "ashlar", "rubble", "harl"], family: NIGHT_FAMILY } },
  WallWet: { maker: "code", code: { kind: "wall", wet: 0.35, canyon: true, scans: ["brick", "ashlar", "rubble", "harl"] } },
  Brick: { maker: "code", code: { kind: "wall", brick: true, scans: ["brick"], family: NIGHT_FAMILY } },
  BrickWet: { maker: "code", code: { kind: "wall", brick: true, wet: 0.35, scans: ["brick"] } },
  Clay: { maker: "code", code: { kind: "clay" } },
  ClayWet: { maker: "code", code: { kind: "clay", wet: 0.6 } },
  // The houses' sills, copings and stack caps (a pale dressed stone), and their cast-iron gutters and downpipes.
  // The dressing reads the ashlar scan only on the landing house's own dressed stone (its skews and margins), for the grain of the stone.
  Dressing: { maker: "code", code: { kind: "dressing", tint: 0xd8d2c4, lit: TOWN_LIT, scans: ["ashlar"] } },
  DressingWet: { maker: "code", code: { kind: "dressing", tint: 0xd8d2c4, wet: 0.45, scans: ["ashlar"] } },
  // Black paint weathered to a dark grey (lifted from 0x2e3230, which drew every pipe as a black rule down the walls).
  Iron: { maker: "code", code: { kind: "iron", tint: 0x4a4f4c } },
  IronWet: { maker: "code", code: { kind: "iron", tint: 0x4a4f4c, wet: 0.7 } },
  // The town's windows: at night about one in four rooms is lit; at dawn none yet.
  Window: { maker: "code", code: { kind: "window", lit: TOWN_LIT } },
  WindowDawn: { maker: "code", code: { kind: "window", lit: 0 } },
  // The lane, its gutter and the culvert (change C and D).
  // The lane's floor and end wall read the lane's fronts (`lane`, coded.ts LANE); the closes' ground (Yard) the town's feet.
  // `rain` (coded.ts RAIN) wets them stone by stone (water in the joints, puddles, run-off, rings), `wet` how soaked.
  CobbleWet: { maker: "code", code: { kind: "cobble", wet: 0.9, lane: true, rain: true } },
  StoneWet: { maker: "code", code: { kind: "stone", wet: 0.8, lane: true, rain: true } },
  Yard: { maker: "code", code: { kind: "cobble", wet: 0.6, lane: true, yard: true, rain: true } },
  Pipe: { maker: "code", code: { kind: "pipe" } },
  // One water from the lane to the sea (coded.ts aqShade): the town's strip down the culvert, and the brook.
  GutterWater: { maker: "code", code: { kind: "water", town: true } },
  // The coast: the stream, its banks, the sea and the house on the shore (changes D to F), and the room behind its door (G).
  BrookWater: { maker: "code", code: { kind: "water" } },
  // The brook's held water, for the take after 31.8 s only, when it is seen from the sea (coast.ts BROOK_HELD).
  BrookWaterHeld: { maker: "code", code: { kind: "brook1c", tint: 0x9fb8a0 } },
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
  // The lane's props (props.ts): the bins' and boxes' plastic, the lanterns' iron and glass, the bin bags, the name plate
  // and numbers (with the plain iron of the shoes and the scraper), and the weed and litter cards.
  Bin: { maker: "code", prop: "solid" },
  Lantern: { maker: "code", prop: "solid" },
  BinBag: { maker: "code", prop: "bag" },
  Plate: { maker: "code", prop: "plate" },
  Weeds: { maker: "code", prop: "cards" },
  // Above the street (props.ts roofProps): every wire, washing line and aerial rod as a ribbon that faces the camera; the
  // dishes, the cowls on the pots, the small iron and the washing on the lines, all in one mesh (both faces lit, as thin shells).
  Wire: { maker: "code", prop: "wire" },
  Dish: { maker: "code", prop: "shell" },
  WireNight: { maker: "code", prop: "wire" },
  DishNight: { maker: "code", prop: "shell" },
};
/**
 * The props' files (bars/02-letter/props, each with a JSON sidecar: source, author, licence, how it was made). The weed atlas and the
 * plate picture are read here into the Weeds and Plate surfaces; the bin bag's model (its own pictures inside it) is loaded by the page.
 */
export const PROPS = { atlas: "weeds_atlas.webp", plate: "plate.webp", bag: "trashbag.glb" } as const;
export const PROP_PICTURES: Partial<Record<string, keyof typeof PROPS>> = { Weeds: "atlas", Plate: "plate" };
export const PAPER = { maker: "paint-kit", front: "letter_written", back: "letter_blank" } as const;

/**
 * The kit proof's lane end (?look=kit only; scene/kitlane.ts): what fills each material slot of the model-kit scene
 * (models/lane, its bake's lane.glb). A slot name loses the bake's `.001` suffix first (kitSlot). Loaded only under that look, so
 * the take without it fetches none of these pictures.
 * - `paint-kit`: a picture set from paint-kit (swatches setts, ashlar, flags and brick on the lane-swatches branch), on the model's
 *   metre UV set (UV 0), one picture covering `metres`. `height`: the set's height picture (`<file>_height.png`), its grey byte g
 *   being min + (max - min) * g / 255 metres (the sidecar's range): where water stands first.
 * - `grain`: a set used for its fine grain only, its colour scaled so its mean is the model's own colour (`mean`: the set's measured
 *   linear mean). Dressed stone and the granite setts and kerbs have no jointless swatch yet (a gap, reported): they borrow the
 *   plaster's grain.
 * - `plain`: the model's own colour, roughness and metalness (its glTF material).
 */
export type KitSurface =
  | { maker: "paint-kit"; file: string; metres: number; height?: { min: number; max: number }; ground?: boolean }
  | { maker: "grain"; file: string; metres: number; mean: readonly [number, number, number] }
  | { maker: "plain" };
const PLASTER_MEAN = [0.6512, 0.5838, 0.4714] as const;
const TRIM_MEAN = [0.7926, 0.7443, 0.6582] as const;
export const KIT_SURFACES: Record<string, KitSurface> = {
  Setts: { maker: "paint-kit", file: "setts", metres: 1.8, height: { min: -0.0199814, max: 0.0083908 }, ground: true },
  Flags: { maker: "paint-kit", file: "flags", metres: 3, height: { min: -0.0146484, max: 0.0049725 }, ground: true },
  Ashlar: { maker: "paint-kit", file: "ashlar", metres: 2.7, height: { min: -0.0080183, max: 0.0025208 } },
  Brick: { maker: "paint-kit", file: "brick", metres: 1.78125, height: { min: -0.006924, max: 0.003124 } },
  Dressed: { maker: "grain", file: "plaster", metres: 1.5, mean: PLASTER_MEAN },
  Granite: { maker: "grain", file: "plaster", metres: 0.9, mean: PLASTER_MEAN },
  TrimPaint: { maker: "grain", file: "trim_paint", metres: 0.5, mean: TRIM_MEAN },
  PaintedWood: { maker: "grain", file: "trim_paint", metres: 0.5, mean: TRIM_MEAN },
  Iron: { maker: "plain" },
  Plastic: { maker: "plain" },
  Rubber: { maker: "plain" },
  Brass: { maker: "plain" },
  Glass: { maker: "plain" },
  Plate: { maker: "plain" },
};
/**
 * The kit coast (?look=kit-sun only; scene/kitcoast.ts): what fills each material slot of model-kit's coast packs (models/coast:
 * coast_cottage, coast_bank). Loaded only under that look. No bake: every slot is lit live by the coast's sun, so no height picture is
 * read (the coast is dry). `rubble`, `slate` and `stone` are paint-kit's swatches, their metres from each sidecar; `flags` is the lane's. `ground`: the coast's ground scan (COAST_GROUND), on world x and z.
 */
/** `ground` with `own`: the scan's grain and relief at the model's own colour (its colour over the scan's mean, as `grain` does). */
export type KitCoastSurface = KitSurface | { maker: "ground"; own?: true };
const STONE_MEAN = [0.2709, 0.2187, 0.1494] as const;
export const KIT_COAST_SURFACES: Record<string, KitCoastSurface> = {
  Rubble: { maker: "paint-kit", file: "rubble", metres: 2 },
  Slate: { maker: "paint-kit", file: "slate", metres: 1.8 },
  Stone: { maker: "paint-kit", file: "stone", metres: 0.8 },
  Flags: { maker: "paint-kit", file: "flags", metres: 3 },
  PaintedWood: { maker: "grain", file: "trim_paint", metres: 0.5, mean: TRIM_MEAN },
  // The brook's cobbles and boulders take the dressed stone's grain at their own darker colour (no water-worn stone swatch: a gap).
  BrookStone: { maker: "grain", file: "stone", metres: 0.8, mean: STONE_MEAN },
  Turf: { maker: "ground" },
  Iron: { maker: "plain" },
  Glass: { maker: "plain" },
  Clay: { maker: "plain" },
  Root: { maker: "plain" },
  // The banks' eroded earth: plain, it read as smooth drifts. No kit makes soil (a gap), so it takes the ground scan's grain
  // and relief at the pack's own soil colour.
  Soil: { maker: "ground", own: true },
};
/** The picture files a coast slot reads; [] for a plain slot or the ground (COAST_GROUND loads those). */
export const kitCoastPictureNames = (s: KitCoastSurface): string[] => (s.maker === "ground" ? [] : kitPictureNames(s));
/**
 * The kit coast's ground: one CC0 scan from Poly Haven (leafy_grass; source, author and licence in `surfaces/scan/grass.json`), packed
 * by scan/pack_grass.py. `metres`: one tile. `mean`: the colour picture's linear mean (its sidecar).
 */
export const COAST_GROUND = {
  id: "leafy_grass",
  metres: 2,
  mean: [0.2398, 0.1766, 0.0791] as const,
  files: { color: "grass_color.webp", normal: "grass_normal.webp", rough: "grass_rough.webp" },
} as const;

/** A baked material's slot: its name without Blender's `.001` suffix (the bake renames materials it copies). */
export const kitSlot = (name: string): string => name.replace(/\.\d{3}$/, "");
/** The picture files a kit slot reads: colour, normal, roughness and (if it has one) height; [] for a plain slot. */
export function kitPictureNames(s: KitSurface): string[] {
  if (s.maker === "plain") return [];
  const base = [s.file + "_color.jpg", s.file + "_normal.png", s.file + "_rough.png"];
  return s.maker === "paint-kit" && s.height ? [...base, s.file + "_height.png"] : base;
}

const url = (f: string): string => new URL("../../../../bars/02-letter/surfaces/" + f, import.meta.url).href;
export type PictureSet = { color: T.Texture; normal: T.Texture; rough: T.Texture };
export type Skin = { front: PictureSet; back: PictureSet };
/** `scans`: every scan texture the town's walls read, so a place can upload them before its first frame. */
export type Pictures = { of(name: string): T.MeshStandardMaterial; paper: Skin; scans: T.Texture[] };

export type PictureNames = { color: string; normal: string; rough: string };

/** The three picture files a surface reads, or null when it has none. */
export function pictureNames(s: Surface): PictureNames | null {
  if (!s.file) return null;
  if (s.maker === "paint-kit") return { color: s.file + "_color.jpg", normal: s.file + "_normal.png", rough: s.file + "_rough.png" };
  return null;
}

/** The three picture files of a letter face. The sidecar says `color: "png"` when paint-kit wrote the colour picture as PNG (a sheet that does not repeat and holds text). */
export function paperNames(name: string, sidecar: { color?: string }): PictureNames {
  return { color: name + "_color." + (sidecar.color === "png" ? "png" : "jpg"), normal: name + "_normal.png", rough: name + "_rough.png" };
}

/** `?try=a,b` swaps each named surface to its paint-kit set. An empty query changes nothing. */
export function withTry(surfaces: Record<string, Surface>, query: string): Record<string, Surface> {
  const names = new URLSearchParams(query).get("try")?.split(",").filter(Boolean) ?? [];
  const out = { ...surfaces };
  for (const name of names) {
    const entry = surfaces[name];
    if (!entry) throw new Error("bar 02: no surface named " + name);
    if (!entry.paintKit) throw new Error("bar 02: " + name + " has no paint-kit set to try");
    const { code: _code, ...rest } = entry;
    out[name] = { ...rest, maker: "paint-kit", file: entry.paintKit.file, metres: entry.paintKit.metres };
  }
  return out;
}

/** Loads every picture once and makes one material for each surface name. */
export async function loadSurfaces(THREE: typeof T): Promise<Pictures> {
  const loader = new THREE.TextureLoader();
  const surfaces = withTry(SURFACES, location.search);
  const load = async (f: string, colour: boolean): Promise<T.Texture> => {
    const t = await loader.loadAsync(url(f)).catch(() => {
      throw new Error("bar 02: the picture did not load: " + f);
    });
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    if (colour) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  // One set per picture-name triple, so a surface swapped by `?try=` never shares a set with its old self.
  const triples = new Map<string, PictureNames>();
  for (const s of Object.values(surfaces)) {
    const n = pictureNames(s);
    if (n) triples.set(n.color, n);
  }
  const sets = new Map(await Promise.all([...triples].map(async ([k, n]) => [k, await Promise.all([load(n.color, true), load(n.normal, false), load(n.rough, false)])] as const)));
  // The letter does not repeat: its pictures clamp, and its sidecar names the colour file's type.
  const loadFace = async (name: string): Promise<PictureSet> => {
    const res = await fetch(url(name + ".json"));
    if (!res.ok) throw new Error("bar 02: the picture sidecar did not load: " + name + ".json");
    const n = paperNames(name, (await res.json()) as { color?: string });
    const [color, normal, rough] = await Promise.all([load(n.color, true), load(n.normal, false), load(n.rough, false)]);
    for (const t of [color, normal, rough]) t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    return { color, normal, rough };
  };
  const [front, back] = await Promise.all([loadFace(PAPER.front), loadFace(PAPER.back)]);
  // The scans, each loaded once, before the first frame (this runs under the page's pending load). A colour file is sRGB.
  const scanSets = [...new Set(Object.values(surfaces).flatMap((s) => s.code?.scans ?? []))];
  const scan: ScanInput = Object.fromEntries(
    await Promise.all(
      scanSets.map(async (set) => {
        const e = SCANS[set];
        const tex = await Promise.all(Object.entries(e.files).map(([slot, f]) => load("scan/" + f, slot === "color")));
        for (const t of tex) t.anisotropy = SCAN_ANISO;
        return [set, { tex, meanL: e.meanL, tile: e.metres * TOWN_UNITS_PER_METRE, ...("courses" in e ? { courses: e.courses } : {}) }] as const;
      }),
    ),
  );
  const made = new Map<string, T.MeshStandardMaterial>();
  // The props' pictures: sRGB colour with alpha, mipmapped; the atlas's cells are padded with their own colour (its sidecar).
  const propUrl = (f: string): string => new URL("../../../../bars/02-letter/props/" + f, import.meta.url).href;
  const propPics = new Map(
    await Promise.all(
      [...new Set(Object.values(PROP_PICTURES))].map(async (k) => {
        const t = await loader.loadAsync(propUrl(PROPS[k!])).catch(() => {
          throw new Error("bar 02: the picture did not load: " + PROPS[k!]);
        });
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = 4;
        return [k!, t] as const;
      }),
    ),
  );
  for (const [name, s] of Object.entries(surfaces)) {
    if (s.prop) {
      const p = propMaterial(THREE, s.prop);
      const pic = PROP_PICTURES[name];
      if (pic) p.map = propPics.get(pic)!;
      p.name = name;
      made.set(name, p);
      continue;
    }
    if (s.code) {
      const c = codeMaterial(THREE, s.code, scan);
      c.name = name;
      made.set(name, c);
      continue;
    }
    const m = new THREE.MeshStandardMaterial({ color: s.tint ?? 0xffffff, roughness: s.rough ?? 1, metalness: s.metal ?? 0 });
    const names = pictureNames(s);
    const set = names ? sets.get(names.color) : undefined;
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
    paper: { front, back },
    scans: Object.values(scan).flatMap((e) => e.tex),
  };
}
