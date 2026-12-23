import type * as T from "three";
import type { SkyLook } from "./sky.js";
type V = [number, number, number];
/** The three lights, each on the code's lane and on the kit's (kit-...): the same light, two lanes. */
export type LightName = "sun" | "dusk" | "soft";
export type LookName = "L1" | "L2" | "L3" | "kit" | LightName | `kit-${LightName}` | "real";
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
    /** `real`, the page with no ?look= (REAL below): its own sky, soft contact-hardened shadows, bounced light, muted surfaces and the light in the air. */
    real?: RealLight;
};
/** What `real` adds to a town's light (sky.ts, night.ts, lens.ts read the rest of it). */
export type RealLight = {
    sky: SkyLook;
    /** How much of each surface's own colour is kept (1: all), and how light the surfaces are. */
    mute: [number, number];
    /** Light thrown back by the lit walls across the street and by the lit ground: its colour (linear, before the surface's own). */
    bounce: V;
    /** The light's angular size (radians, half its width; wider than life, so the edges read soft) for the shadows' penumbra. */
    size: number;
    /** How much a wet, level surface shines back the light and the sky. */
    wet: number;
    /** The street lamps' light on surfaces and in the air (night only). */
    street: {
        on: V;
        air: V;
    } | null;
    /** How much of the sky's light the letter takes against the rest (thin, pale paper, kept readable against a dark town), and how much of
     * the sun's or the moon's (held under white, so its writing and its folds stay). */
    paper: [number, number];
    /** The most a wet slate or a pane gives back of the sun or the moon itself (linear), and how fast that falls with distance (per unit): a far roof
     * is many small facets, so its glint is broken and dim, never a white patch. */
    glint: [number, number];
    /** The light scattered in the air toward the lens, how high the thick air reaches (units), and how forward it scatters. */
    air: {
        col: V;
        fall: number;
        far: number;
        g: number;
    };
};
/** The dawn town as it is seen from the air and the roof (to 15.8 s; REAL_DAWN is the lane's own light and takes over in the fall): a clear warm
 * side, a cool shade lit by the sky, mist lying in the streets, and air that cools and pales with distance. */
export declare const REAL_TOWN: {
    readonly mute: [number, number];
    readonly bounce: V;
    readonly hemi: 0.4;
    readonly key: 14;
    readonly sun: 16762766;
    readonly haze: {
        readonly even: 0.009;
        readonly ground: 0.06;
        readonly fall: 0.6;
        readonly col: V;
        readonly sun: V;
    };
    readonly grade: {
        readonly pivot: 0.24;
        readonly contrast: 1.6;
        readonly sat: 1.12;
    };
    readonly air: V;
    /** Back to the lane's light between these times. */
    readonly until: readonly [15.7, 17.4];
};
/** The two desks by lamplight: the colour the stage's own finishing pass gives them (`s.grade`), so it can be switched off there. By eye. It is all
 * there while the letter lies on a desk and gone by the times the letter has left the first room and before it is up in the second. */
export declare const REAL_DESK: {
    readonly grade: {
        readonly contrast: 1.1;
        readonly saturation: 1.16;
        readonly lift: 0.04;
        readonly gain: 1.05;
    };
    readonly out: [number, number];
    readonly back: [number, number];
};
/** The fall into the lane (15.8 to 17.7 s), while the sun is off the lane's floor. The sun is still on the walls' tops: its colour, and the height
 * (world y) its edge has reached at the two ends of the fall. The shops' lamps, [x, y, z], and their strength; the letter's share of the sky. */
export declare const REAL_FALL: {
    readonly tops: V;
    readonly edge: [number, number];
    readonly lamps: V[];
    readonly lampK: 1.05;
    /** The shade's tint there (the grade's own is set for the sunlit lane, and turned the whole street blue). */
    readonly cool: V;
    readonly paper: 2.1;
};
export declare const REAL_NIGHT: LookParams;
/** The dawn sun of `real` over the take: its strength (a cloud crosses it as the letter falls into the lane) and which way it comes from. */
export declare const REAL_SUN: {
    readonly out: readonly [15.8, 16.4];
    readonly back: readonly [16.65, 17.7];
    readonly lane: V;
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
    /** `real`: [colour kept, lightness, wet sheen, the light's strength now]; the bounced light; the light's own colour. */
    uLkReal: {
        value: T.Vector4;
    };
    uLkPaperK: {
        value: T.Vector2;
    };
    uLkBounce: {
        value: T.Vector3;
    };
    /** Its shadows: the penumbra's growth per unit of the map's depth, and the largest and least width (all in the map's uv), and the map's depth per unit of uv on a
     * slope of one half turn (a wide sample asks for that much more depth, so a tilted face does not shade itself). */
    uLkShade: {
        value: T.Vector4;
    };
    /** Its glint's ceiling and fall with distance; the lit side of the lane on its dark side; the letter's share of the sky, times this. */
    uLkCap: {
        value: T.Vector4;
    };
    /** The sun still on the walls' tops while the lane is in shade: its colour, and its edge's height (w). */
    uLkTops: {
        value: T.Vector4;
    };
    /** Its street lamps (night.ts lampMap): the map, where it lies, and their colour and height. */
    uLkLm: {
        value: T.Texture | null;
    };
    uLkLmR: {
        value: T.Vector4;
    };
    uLkLmC: {
        value: T.Vector4;
    };
};
/** The culvert's light by the distance from its far opening (the outlet, OUTLET): all of it at the opening, CULVERT_FALL.floor of it far
 * back, falling over CULVERT_FALL.reach units. GLSL, read where the look's world position vLkW is known. */
export declare const CULVERT_FALL: {
    readonly floor: 0.18;
    readonly reach: 1.1;
};
/** Puts the look on the dawn town's scene: every surface patched, the uniforms switched on only while it draws.
 * `into` (`real`): the uniforms the surfaces read, shared by the night and the dawn; each town's own (`u`) are written into them as it draws,
 * so a material both towns use is patched once and lit as each. */
export declare function applyLook(THREE: typeof T, scene: T.Scene, sky: T.Mesh, u: LookUniforms, skip: readonly T.Object3D[], kit?: boolean, letter?: T.Object3D, into?: LookUniforms): void;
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
