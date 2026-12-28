/**
 * A camera crew for a scene: a list of shots over the scene's clock, each with its own camera, and the parts a camera that flies along with a moving
 * thing is made of. Everything is a function of the time it is asked for and keeps nothing, so a frame is the same picture played, reversed or sought.
 */
import type * as THREE from "three";
import type { Vec3 } from "../types.js";
/** Where a camera stands and what it looks at, in world units. */
export type Framing = {
    eye: Vec3;
    look: Vec3;
    /** The vertical field of view, degrees. A shot may leave it to its crew, but `aimCamera` needs one. */
    fov?: number;
    /** How far the camera leans about its own axis, radians: above 0 the picture turns clockwise. */
    roll?: number;
};
/** One shot: it holds the picture from `from` until the next one's. */
export type CameraShot<X = undefined> = {
    id: string;
    /** Seconds on the scene's clock. */
    from: number;
    /** The camera at `t`. It is asked a little outside the shot too (half a shutter past its cuts), so it must go on there. */
    frame(t: number, extra: X): Framing;
};
export type Shots<S> = {
    /** The shot that holds the picture at `t`. Before the first, the first. */
    at(t: number): S;
    /** When the shot at `t` began, and when the next one does (`Infinity` for the last). */
    span(t: number): [number, number];
    /** Every cut: each shot's `from` but the first's. */
    readonly cuts: readonly number[];
};
/** A shot list. The shots must be in order, each later than the one before. */
export declare function createShots<S extends {
    id: string;
    from: number;
}>(list: readonly S[]): Shots<S>;
/**
 * A camera operator's view of a moving thing: `path` averaged over `window` seconds either side, so the camera flies along with it and does not copy its
 * every tremble. `lag` puts it that many seconds behind. `within` keeps it to a stretch of the path, so it does not start turning toward what comes next.
 */
export declare function trail(path: (t: number) => Vec3, window: number, opts?: {
    lag?: number;
    within?: readonly [number, number];
}): (t: number) => Vec3;
/** A hand-held camera's sway: up to about `amount` each way on each axis, slow, never repeating within a minute. `seed` gives each shot its own. */
export declare function sway(t: number, amount: number, seed?: number): Vec3;
/**
 * Puts a camera where a framing says. It needs a camera with no parent, or one whose parent stands at the origin, and a framing with a field of view:
 * one camera plays every shot, so a shot without one would show the zoom of whichever shot came before it. `{ fov: 40, ...shot }` gives a default.
 */
export declare function aimCamera(camera: THREE.PerspectiveCamera, f: Framing & {
    fov: number;
}): void;
