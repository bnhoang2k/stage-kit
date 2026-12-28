import type * as T from "three";
import { type Coded, type FamilyTint, type PropKind } from "./coded.js";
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
export declare const SCANS: {
    readonly brick: {
        readonly id: "brick_wall_02";
        readonly metres: 2;
        readonly meanL: 0.2784;
        readonly files: {
            readonly color: "brick_color.webp";
        };
    };
    readonly ashlar: {
        readonly id: "sandstone_blocks_05";
        readonly metres: 3;
        readonly meanL: 0.4985;
        readonly files: {
            readonly detail: "ashlar_detail.webp";
        };
        readonly courses: readonly [0.1172, 0.2725, 0.4268, 0.5801, 0.7324, 0.8848];
    };
    readonly rubble: {
        readonly id: "rustic_stone_wall";
        readonly metres: 1.52;
        readonly meanL: 0.4987;
        readonly files: {
            readonly detail: "rubble_detail.webp";
        };
    };
    readonly harl: {
        readonly id: "white_stucco_02";
        readonly metres: 1.8;
        readonly meanL: 0.5003;
        readonly files: {
            readonly detail: "harl_detail.webp";
        };
    };
};
/** The scans' anisotropic filtering, with trilinear mips (three.js's default). At 1, with one mip level per pixel, a lane wall seen
 * almost edge-on (16.5 to 17.5 s) smeared into long streaks like wood grain that crawled from frame to frame. 4 gave the same picture
 * as the paint-kit sets' 8 (largest channel difference 15 at 17 s); 2 (the cheaper step, taken when the
 * 1920-wide frame at 20 s came out over the baseline) is a little softer where a wall is most oblique (17 s: largest difference
 * 41, mean 0.27 against 4), with no streak; past about 4 to 1 the shader fades the scan to its mean instead (coded.ts scanGraze).
 * Under software GL each step costs a held frame about a tenth (6 to 20 s); on a GPU, next to nothing. */
export declare const SCAN_ANISO = 2;
/** The town's scale: 1 unit is about 5 m (houses.ts). */
export declare const TOWN_UNITS_PER_METRE = 0.2;
/** The share of the town's windows lit at night. The sill under a lit window catches its light (the same key, coded.ts). */
export declare const TOWN_LIT = 0.28;
/** The town's surfaces, night and dawn, in the house types' slot order (houses.ts SLOTS). */
export declare const TOWN_NIGHT: readonly ["Wall", "Slate", "Clay", "Window", "Dressing", "Iron"];
export declare const TOWN_DAWN: readonly ["WallWet", "SlateWet", "ClayWet", "WindowDawn", "DressingWet", "IronWet"];
/** What stands above the street (props.ts makeRoofProps), night and dawn: the ribbons, and the solids with the washing. Like the houses,
 * each town draws with its own materials (one material drawn under both towns' fog and light comes out of a seek a level or two
 * different by which town was drawn first). */
export declare const ROOF_NIGHT: readonly ["WireNight", "DishNight"];
export declare const ROOF_DAWN: readonly ["Wire", "Dish"];
/**
 * The night's walls (Wall, Brick): each family's albedo tinted against the moon's blue (its light 0x9fb6e8, the sky 0x6e86bd), so
 * sandstone still reads honey, brick redder, harl paler and cooler; linear gains on brick, ashlar, rubble and harl, by eye at 6 s.
 * The houses' tone spreads wider than at dawn, so neighbours part in the moon's half light. The dawn's walls are untinted.
 */
export declare const NIGHT_FAMILY: FamilyTint;
export declare const SURFACES: Record<string, Surface>;
/**
 * The props' files (bars/02-letter/props, each with a JSON sidecar: source, author, licence, how it was made). The weed atlas and the
 * plate picture are read here into the Weeds and Plate surfaces; the bin bag's model (its own pictures inside it) is loaded by the page.
 */
export declare const PROPS: {
    readonly atlas: "weeds_atlas.webp";
    readonly plate: "plate.webp";
    readonly bag: "trashbag.glb";
};
export declare const PROP_PICTURES: Partial<Record<string, keyof typeof PROPS>>;
export declare const PAPER: {
    readonly maker: "paint-kit";
    readonly front: "letter_written";
    readonly back: "letter_blank";
};
/**
 * The kit lane (scene/kitlane.ts): what fills each material slot of the model-kit scene (models/lane, its bake's lane.glb). A slot name
 * loses the bake's `.001` suffix first (kitSlot).
 * - `paint-kit`: a picture set from paint-kit (swatches setts, ashlar, flags and brick on the lane-swatches branch), on the model's
 *   metre UV set (UV 0), one picture covering `metres`. `height`: the set's height picture (`<file>_height.png`), its grey byte g
 *   being min + (max - min) * g / 255 metres (the sidecar's range): where water stands first. The ground sets only; a wall holds no water.
 * - `grain`: a set used for its fine grain only, its colour scaled so its mean is the model's own colour (`mean`: the set's measured
 *   linear mean). Dressed stone and the granite setts and kerbs have no jointless swatch yet (a gap, reported): they borrow the
 *   plaster's grain.
 * - `plain`: the model's own colour, roughness and metalness (its glTF material).
 */
export type KitSurface = {
    maker: "paint-kit";
    file: string;
    metres: number;
    height?: {
        min: number;
        max: number;
    };
    ground?: boolean;
} | {
    maker: "grain";
    file: string;
    metres: number;
    mean: readonly [number, number, number];
} | {
    maker: "plain";
};
export declare const KIT_SURFACES: Record<string, KitSurface>;
/**
 * The kit coast (scene/kitcoast.ts): what fills each material slot of model-kit's coast packs (models/coast:
 * coast_cottage, coast_bank). No bake: every slot is lit live by the coast's sun, so no height picture is
 * read (the coast is dry). `rubble`, `slate` and `stone` are paint-kit's swatches, their metres from each sidecar; `flags` is the lane's. `ground`: the coast's ground scan (COAST_GROUND), on world x and z.
 */
/** `ground` with `own`: the scan's grain and relief at the model's own colour (its colour over the scan's mean, as `grain` does). */
export type KitCoastSurface = KitSurface | {
    maker: "ground";
    own?: true;
};
export declare const KIT_COAST_SURFACES: Record<string, KitCoastSurface>;
/** The picture files a coast slot reads; [] for a plain slot or the ground (COAST_GROUND loads those). */
export declare const kitCoastPictureNames: (s: KitCoastSurface) => string[];
/**
 * The kit coast's ground: one CC0 scan from Poly Haven (leafy_grass; source, author and licence in `surfaces/scan/grass.json`), packed
 * by scan/pack_grass.py. `metres`: one tile. `mean`: the colour picture's linear mean (its sidecar).
 */
export declare const COAST_GROUND: {
    readonly id: "leafy_grass";
    readonly metres: 2;
    readonly mean: readonly [0.2398, 0.1766, 0.0791];
    readonly files: {
        readonly color: "grass_color.webp";
        readonly normal: "grass_normal.webp";
        readonly rough: "grass_rough.webp";
    };
};
/** A baked material's slot: its name without Blender's `.001` suffix (the bake renames materials it copies). */
export declare const kitSlot: (name: string) => string;
/** The picture files a kit slot reads: colour, normal, roughness and (if it has one) height; [] for a plain slot. */
export declare function kitPictureNames(s: KitSurface): string[];
export type PictureSet = {
    color: T.Texture;
    normal: T.Texture;
    rough: T.Texture;
};
export type Skin = {
    front: PictureSet;
    back: PictureSet;
};
/** `scans`: every scan texture the town's walls read, so a place can upload them before its first frame. */
export type Pictures = {
    of(name: string): T.MeshStandardMaterial;
    paper: Skin;
    scans: T.Texture[];
};
export type PictureNames = {
    color: string;
    normal: string;
    rough: string;
};
/** The three picture files a surface reads, or null when it has none. */
export declare function pictureNames(s: Surface): PictureNames | null;
/** The three picture files of a letter face. The sidecar says `color: "png"` when paint-kit wrote the colour picture as PNG (a sheet that does not repeat and holds text).
 * Both faces read the front's relief: they are two sides of one sheet, and paint-kit made the same picture for each. */
export declare function paperNames(name: string, sidecar: {
    color?: string;
}): PictureNames;
/** Loads a picture of `surfaces/`: `colour` for an sRGB one. */
export type LoadPicture = (f: string, colour: boolean) => Promise<T.Texture>;
/**
 * The page's one loader for `surfaces/`: the town, the kit lane and the kit coast share some pictures, and each file is fetched, decoded and sent to
 * the card once. A picture repeats; a material that needs another repeat takes a clone, which shares the pixels.
 */
export declare function pictureLoader(THREE: typeof T): LoadPicture;
/** Makes one material for each surface name, with its pictures. `real`: the realistic look, which draws no FIRST_DESK. */
export declare function loadSurfaces(THREE: typeof T, load: LoadPicture, real: boolean): Promise<Pictures>;
