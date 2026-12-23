type P2 = readonly [number, number];
/** A turned box on the ground: its middle, half extents across and along, and its turn about y. */
export type Box2 = {
    x: number;
    z: number;
    hx: number;
    hz: number;
    turn: number;
};
export type Plot = Box2 & {
    /** Which way its street lies along its own x, its street and its run (houses built as one terrace share one). */
    front: 1 | -1;
    street: number;
    run: number;
    /** Built as one terrace: the run's houses are alike. */
    terrace: boolean;
    /** A low building behind the street's houses: a workshop, a stable, a cottage in a yard. */
    low: boolean;
    /** The plot joined to its z0 end and to its z1 end (indices), or -1. */
    joins: [number, number];
};
export type Landmark = Box2 & {
    kind: "church" | "mill" | "flue" | "hall" | "tower" | "school" | "flue2";
};
export type Tree = {
    x: number;
    z: number;
    h: number;
    seed: number;
};
export type TownPlan = {
    plots: Plot[];
    landmarks: readonly Landmark[];
    lamps: [number, number][];
    trees: Tree[];
    streets: {
        pts: P2[];
        half: number;
    }[];
};
/** The great buildings, set down before any house. */
export declare const LANDMARKS: readonly Landmark[];
/** A point in a box's own frame: across it and along it. */
export declare function inBox(b: Box2, x: number, z: number): [number, number];
/** How far a point stands outside a box (negative inside it). */
export declare function clearOf(b: Box2, x: number, z: number): number;
/** The plan, worked out once. */
export declare function townPlan(): TownPlan;
/** The ground's picture from above, for its shader (oldtown-look.ts): red how near the nearest wall's foot is, green how much it is paved. */
export declare const GROUND_MAP: {
    readonly x0: -32;
    readonly x1: 32;
    readonly z0: -90;
    readonly z1: 6;
    readonly w: 640;
    readonly h: 960;
};
export declare function groundMap(fixed: readonly Box2[]): Uint8Array<ArrayBuffer>;
export {};
