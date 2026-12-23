import type * as T from "three";
/**
 * Where the bake lives, under bars/02-letter: the four files the page loads, copied from what `model-kit bake` writes (models/lane/stage.json, its
 * out/ folder, which git ignores). In the repo, since the page with no ?look= draws them.
 */
export declare const KIT_BAKE_DIR = "models/lane/bake/";
/** The kit scene's scale: town units per metre (models/lane/SIZES.md, the door on house 125 set to 2.0 m). */
export declare const KIT_UPM = 0.2364687;
/** The pavement's level (houses.ts STREET_LEVEL), the kit scene's y 0. */
export declare const KIT_GROUND_Y = -8.82;
/** The kit ground's near end (town z): the code lane's floor runs from here toward the camera. */
export declare const KIT_NEAR_Z = -28.325;
/** The kit barrel's back (town z): the code pipe takes over from here. */
export declare const KIT_BARREL_BACK: number;
/** The lane houses the kit fronts stand for (houses.ts index): 125 (brick, right) and 135 (ashlar corner, left). */
export declare const KIT_HOUSES: readonly number[];
/**
 * The sky layer's value (bake-mixer.js setLights): Blender world strength and colour (linear). 0.2 matches the code lane's fill on an
 * open, up-facing stone under the overcast look (by eye at 20 s); the colour is the lighting dome's zenith (coded.ts DAWN_ZENITH) over
 * its mean. The lantern is unlit at dawn: its layer is left out (strength 0).
 */
export declare const KIT_SKY: {
    strength: number;
    color: readonly [0.93, 1, 1.07];
};
/**
 * The wall lantern is lit (its bake layer, models/lane/stage.json piece_lights): a warm practical in the cool dawn, by eye
 * against the sky at 0.2. Its glass glows (emissive, linear) and its light is mirrored in the wet ground (look.ts lamps).
 */
export declare const KIT_LANTERN: {
    strength: number;
    color: readonly [1, 0.72, 0.42];
    glass: number;
};
/** One window lit behind a net curtain (house 125's sash): its glow, linear, warm. */
export declare const KIT_WINDOW: {
    color: readonly [1, 0.66, 0.36];
    glow: number;
};
/** The bake's light as one look sets it (look.ts kitLight): the sky layer's strength and colour, the lantern layer's strength, the
 * lantern glass's and the lit window's glow. KIT_LIGHT is the kit look's own. */
export type KitLight = {
    sky: number;
    skyColor: readonly [number, number, number];
    lantern: number;
    glass: number;
    window: number;
};
export declare const KIT_LIGHT: KitLight;
/** bake-mixer.js UNITS: a baked texel is irradiance over pi; three.js wants irradiance. */
export declare const BAKE_UNITS: number;
/**
 * The water on each ground set (metres, on its own height picture): the level it stands to everywhere, and how much higher it stands in
 * a hollow. Setts: joints are 11 to 21 mm under the crowns (paint-kit swatch notes), so a level of -12 mm fills them; in a hollow 11 mm
 * more covers the lower setts (22 mm drowned whole patches, read as blocky shapes). Flags: joints 6 to 14 mm low; -8 mm
 * fills them; 6 mm more covers the lowest.
 */
export declare const KIT_WATER: Record<string, readonly [number, number]>;
/** How soaked each kind of surface is: the ground, the walls (more at their foot). */
export declare const KIT_SOAK: {
    readonly ground: 0.9;
    readonly wall: 0.6;
};
export type BakeInfo = {
    size: number;
    mode: string;
    uv_channel: Record<string, number>;
    unseen?: string[];
    layers: Record<string, {
        picture: string;
    }>;
    lights?: {
        id: string;
        position: [number, number, number];
        layer: string;
    }[];
};
export type HdrPicture = {
    width: number;
    height: number;
    data: Float32Array;
};
export type KitAssets = {
    scene: T.Object3D;
    info: BakeInfo;
    sky: HdrPicture;
    lantern?: HdrPicture;
    sets: Map<string, T.Texture>;
};
/** The lantern's place in the town (the bake's piece light), for its glow in the haze and its mirror on the wet ground. */
export declare const kitLanternAt: (info: BakeInfo) => [number, number, number] | null;
/**
 * bake-mixer.js decodeHdrPng, ported: a PNG `model-kit bake` wrote beside a layer's .exr (8-bit RGBA, every row's filter 0, colour
 * times 2^(alpha - 136)), read from its bytes (an <img> or a canvas would multiply colour by alpha). RGBA float32, top row first.
 */
export declare function decodeHdrPng(buffer: ArrayBuffer): Promise<HdrPicture>;
/** The light map one layer gives at a value (bake-mixer.js setLights, its sum pass done once here on the CPU): texel x colour x
 * strength x UNITS, as half floats (RGBA, top row first). */
export declare function lightMapData(THREE: typeof T, pic: HdrPicture, strength: number, color: readonly [number, number, number]): Uint16Array<ArrayBuffer>;
/** Several layers' light maps summed (bake-mixer.js setLights with more than one layer lit). The pictures share one size. */
export declare function lightMapSum(THREE: typeof T, layers: readonly {
    pic: HdrPicture;
    strength: number;
    color: readonly [number, number, number];
}[]): Uint16Array<ArrayBuffer>;
/** Loads the bake (its scene and its sky picture) and every picture the kit slots read. */
export declare function loadKitLane(THREE: typeof T, gltf: {
    loadAsync(url: string): Promise<{
        scene: T.Object3D;
    }>;
}): Promise<KitAssets>;
/** The bake's name for a mesh: its glTF node name (GLTFLoader keeps it in userData.name; `name` loses the `/`). */
export declare const bakeNameOf: (o: T.Object3D) => string;
/** The uniforms every kit material shares: the take's clock (the rain), the ground, the look's sky in the water. */
export type KitShared = {
    uTime: {
        value: number;
    };
    uKGeo: {
        value: T.Vector4;
    };
    uKEnvK: {
        value: number;
    };
};
/** The nameplate's front face (the one facing the lane, -x) shows the plate picture's name (props.ts PLATE_UV.name: u 0 to 1, v 0.5
 * to 1, the picture loaded flipped); its edges and back sample the picture's white patch. +z runs to the reader's right. */
export declare function plateUVs(pos: ArrayLike<number>, nrm: ArrayLike<number>, count: number): Float32Array;
/** Joins geometries already in the world's frame into one: position, normal, uv and (baked) uv1, indexed. */
export declare function mergeWorld(THREE: typeof T, geos: T.BufferGeometry[], uv1: boolean): T.BufferGeometry;
/** The kit's ground for the rest of the lane (street.ts): its setts, flags and kerb stone without the bake's light, lit live. */
export type KitGround = {
    setts: T.Material;
    flags: T.Material;
    kerb: T.Material;
};
export type KitLane = {
    group: T.Group;
    shared: KitShared;
    ground: KitGround;
    fronts: ReadonlyMap<string, T.Box3>;
    brick: T.Material;
    update(time: number): void;
};
/**
 * The lane houses whose kit piece is a front only, a wall about 0.15 thick (house index to its piece). Down at the lane's end the code
 * house it stands for draws only its shadow (take.ts ghosts), so the house behind the front, and its end wall toward the camera, are
 * gone: past the front's near end the eye sees through to the shore. Each gets a body (kitBodyGeometry) behind its front.
 */
export declare const KIT_BODIES: ReadonlyMap<number, string>;
/**
 * A front's house body: a box from just inside the front's back to the house's back, the front's length and height, the kit
 * brick on it in metre UVs (an upright face reads across and up, the top reads x and z), so its bricks are the front's size.
 */
export declare function kitBodyGeometry(THREE: typeof T, min: readonly [number, number, number], max: readonly [number, number, number]): T.BufferGeometry;
/** The kit setts' metre UVs from world x and z (measured on the bake's setts, exact): the code lane's ground continues the pattern. */
export declare const KIT_GROUND_UV: {
    readonly k: number;
    readonly u0: -141.9377;
    readonly v0: -10.5067;
};
/** Sets a geometry's UVs (its positions in the world, moved by `at`) to the kit ground's metre UVs. */
export declare function kitGroundUVs(g: T.BufferGeometry, at: readonly [number, number, number]): void;
/**
 * The kit scene, ready to add: the bake's parts merged into one mesh per slot (baked or not), each with its kit material, the sky's
 * light map on UV 1, the nameplate lettered. `plate`: the plate picture (surfaces.ts PROPS.plate). `envK`: what the water shows of the
 * sky (the look's skyK).
 */
export declare function makeKitLane(THREE: typeof T, a: KitAssets, plate: T.Texture | null, envK: number, lit?: KitLight): KitLane;
