import type * as T from "three";
type V = [number, number, number];
/** The three lights, each on the code's lane and on the kit's (kit-...): the same light, two lanes. */
export type LightName = "sun" | "dusk" | "soft";
export type LookName = "L1" | "L2" | "L3" | "kit" | LightName | `kit-${LightName}`;
export declare const isLook: (s: string | null | undefined) => s is LookName;
export type LookParams = {
    /** The key: the direction to it (world), its colour and strength, and its shadow's softness (the existing map's radius). */
    key: {
        to: V;
        color: number;
        i: number;
        radius: number;
    };
    /** The fill: hemisphere light (sky, ground, strength) and the environment's strength. */
    hemi: [number, number, number];
    env: number;
    /** The gutter water's own environment (it keeps its own light): scaled with the rest. */
    waterEnv: number;
    /** Sky occlusion: the power on each surface's own sky term (sAO), and a wall's foot [least, height over the street]. */
    ao: number;
    foot: [number, number];
    /** Haze: an even part and a ground part (per unit), the ground part's fall with height (units); its colour away from and toward the key. */
    haze: {
        even: number;
        ground: number;
        fall: number;
        col: V;
        sun: V;
        low: number;
    };
    /** The visible sky: zenith, horizon (sRGB hex) and the glow toward the key. */
    sky: {
        zen: number;
        hor: number;
        glow: number;
    };
    /** What the wet ground's film shows of the sky, on its own value (the film reads a fixed sky). */
    skyK: number;
    /** The grade, in linear light: gain (white balance and exposure), contrast round a pivot, saturation, how much warm hues lose, cool shadows. */
    grade: {
        gain: V;
        pivot: number;
        contrast: number;
        sat: number;
        warmCut: number;
        cool: V;
    };
    /** The rain: drops, alpha, streak length (units), fall speed (units/s), colour as a share of the haze. `soft`: a streak's least
     * width in pixels (1 when left out): wider and fainter in step, so a drop reads as a blur, not a hairline. */
    rain: {
        n: number;
        alpha: number;
        len: number;
        speed: number;
        lift: number;
        soft?: number;
    };
    /** The wall lanterns: light on surfaces, their glass's glow, their mirror on the wet ground, their glow in the haze. 0: unlit. */
    lamps: {
        i: number;
        glass: number;
        mirror: number;
        air: number;
    };
    /** The share of the town's windows lit. */
    lit: number;
    /** The letter's own glow (its paper's emissive), as a share: it is set for the day, and stands out in a dark town. */
    paperGlow: number;
    /** The kit proof (kitlane.ts): the kit's lane end stands in for the code's, and the frame's page-side tells are fixed. */
    kit?: true;
    /** The kit lane's baked light under this look (kitlane.ts KitLight). Left out: the kit look's own. */
    kitLight?: {
        sky: number;
        skyColor: V;
        lantern: number;
        glass: number;
        window: number;
    };
    /** The coast as the boat comes out of the culvert (coast.ts coastDay): this look's own light there, in place of the take's midday. */
    coast?: {
        sun: V;
        sunCol: number;
        sunI: number;
        zen: number;
        hor: number;
        glow: number;
        sky: number;
        hemiI: number;
        fog: number;
    };
    /** The kit water's mirror: how far a ripple smears the lane's picture up and down (a share of the picture's height). Left out: 0.014. */
    smear?: number;
    /** The culvert's inside (past the lane's end wall): the daylight that comes in at its far opening, on the letter and the pipe. */
    culvert?: V;
    /** The kit coast (kitcoast.ts): the coast's cottage, quay, trees, banks and ground built through the kits, lit live by its sun. */
    kitCoast?: true;
    /** The kit coast's own grade (kitcoast.ts gradeCoast), so its morning sits beside the graded lane; faded out by the sunset. */
    coastGrade?: {
        gain: V;
        pivot: number;
        contrast: number;
        sat: number;
        cool: V;
        fade: [number, number];
    };
};
export declare const LOOKS: Record<LookName, LookParams>;
/** The uniforms every patched surface shares. */
export type LookUniforms = ReturnType<typeof lookUniforms>;
export declare function lookUniforms(THREE: typeof T, p: LookParams, ground: number, lamps: readonly V[]): {
    uLkOn: {
        value: number;
    };
    uLkAO: {
        value: T.Vector4;
    };
    uLkHaze: {
        value: T.Vector4;
    };
    uLkHazeC: {
        value: T.Vector3;
    };
    uLkHazeS: {
        value: T.Vector3;
    };
    uLkSun: {
        value: T.Vector3;
    };
    uLkGrade: {
        value: T.Vector4;
    };
    uLkGain: {
        value: T.Vector3;
    };
    uLkCool: {
        value: T.Vector3;
    };
    uLkLamp: {
        value: T.Vector4[];
    };
    uLkLampC: {
        value: T.Vector3;
    };
    uLkLampK: {
        value: T.Vector4;
    };
    uLkSkyK: {
        value: number;
    };
    uLkLit: {
        value: number;
    };
    uLkHazeLow: {
        value: number;
    };
    uLkEmK: {
        value: number;
    };
    /** The kit look's water at the boat: its level (world y) and whether the boat is on it (w); the letter's paper wets below it. */
    uLkWater: {
        value: T.Vector4;
    };
    /** 1 while a mirror pass draws (take.ts kitMirror): the look's haze, not its grade (the water that shows the picture grades it). */
    uLkRaw: {
        value: number;
    };
    /** The daylight from the culvert's far opening, on what is inside it (its colour; 0 with no such light). */
    uLkPipe: {
        value: T.Vector3;
    };
    /** The kit look's mirror of the lane in its water: the picture, the matrix from world to it, and [ripple shift, smear, -, on]. */
    uLkRefl: {
        value: T.Texture | null;
    };
    uLkReflM: {
        value: T.Matrix4;
    };
    uLkReflK: {
        value: T.Vector4;
    };
};
/** The culvert's light by the distance from its far opening (the outlet, OUTLET): all of it at the opening, CULVERT_FALL.floor of it far
 * back, falling over CULVERT_FALL.reach units. GLSL, read where the look's world position vLkW is known. */
export declare const CULVERT_FALL: {
    readonly floor: 0.18;
    readonly reach: 1.1;
};
/** Puts the look on the dawn town's scene: every surface patched, the uniforms switched on only while it draws. */
export declare function applyLook(THREE: typeof T, scene: T.Scene, sky: T.Mesh, u: LookUniforms, skip: readonly T.Object3D[], kit?: boolean, letter?: T.Object3D): void;
/**
 * Soft rain: lit streaks, not white lines. Each drop is a quad turned to the camera in the vertex shader, its place a pure function of
 * the take's clock (uT) and the camera, as the old lines were (a box of drops round the camera, each keeping its place in the air). A
 * streak is as long as a drop falls in a 1/50 s shutter, at least a pixel wide, its alpha the share of that width its real width
 * fills; near the lens it spreads (out of focus) and fades in step. Its light is the haze's, brighter toward the key and near a lantern.
 * It leaves the target's alpha alone (the town's alpha marks its openings).
 */
export declare function softRain(THREE: typeof T, p: LookParams, u: LookUniforms): {
    mesh: T.Mesh;
    uT: {
        value: number;
    };
};
export {};
