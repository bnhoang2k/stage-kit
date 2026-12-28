import type * as T from "three";
type V = [number, number, number];
export type SkyLook = {
    /** Linear light: overhead, at the horizon away from the light, at the horizon toward it. */
    zen: V;
    hor: V;
    warm: V;
    /** The way to the light, and the light round it in clear air. */
    to: V;
    glow: V;
    /** The cloud: how much of the sky is clear (0 to 1), its scale, its lit side, its shade, and how strongly its thin edges near the light shine. */
    clear: number;
    scale: number;
    lit: V;
    shade: V;
    rim: V;
    /** The moon's disc (its light, linear) and its angular radius, radians; 0 for none. The stars' brightness. */
    moon: V;
    moonR: number;
    stars: number;
};
export type RealSky = {
    mesh: T.Mesh;
    at(camera: T.Object3D, time: number, storm?: number): void;
};
export declare function realSky(THREE: typeof T, k: SkyLook): RealSky;
export {};
