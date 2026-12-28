import type { GuestMake } from "../../../src/index.js";
/** The rectangle in CSS px of the surface, y down. */
export declare const RECT_CSS: {
    x: number;
    y: number;
    w: number;
    h: number;
};
/** The rectangle's colour, linear light. */
export declare const COLOUR: [number, number, number];
/** Its coverage. */
export declare const COVERAGE = 0.5;
export type Seen = {
    draws: number;
    /** The last host fields, copied at draw time. */
    host: {
        rect: {
            x: number;
            y: number;
            w: number;
            h: number;
        };
        size: {
            w: number;
            h: number;
        };
        dpr: number;
        surfaceRect: {
            x: number;
            y: number;
            w: number;
            h: number;
        };
        eye: number[];
        model: number[];
        ivp: number[];
        quality: number;
        pointerId: string;
        output: "linear" | "display";
    } | null;
    t: number[];
};
/**
 * Makes the stub. `leak` leaves the blend state changed on return, the planted fault: three.js caches GL state, so only
 * `renderer.resetState()` after the guest puts it right.
 */
export declare function stubGuest(seen: Seen, leak: boolean): GuestMake;
