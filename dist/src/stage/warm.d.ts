import type * as THREE from "three";
import type { BeatClock } from "../clock/beat-clock.js";
import type { Box, CueSheet } from "../types.js";
/** A view more than this many window heights from the window is parked. Parking: a view more than about two screens away is parked. */
export declare const PARK_SCREENS = 2;
/** A view within this many window heights of the window is warmed. Warm-up: a view within about one screen. */
export declare const WARM_SCREENS = 1;
/**
 * Where in a beat a warm draw sits: its start and its middle. Once at the beat's start and once at 0.5.
 */
export declare const WARM_BEAT_AT: readonly [0, 0.5];
/** The hand-off progress values a warm draw uses. */
export declare const WARM_PROBES: readonly [0.2, 0.5, 0.8];
/** The step a warm draw gives a scene, seconds. */
export declare const WARM_DT = 0.0001;
/**
 * The vertical gap between a box and the drawn band (the window, and `margin` CSS px above and below it), in CSS px. 0 when they overlap.
 * `box` is in window coordinates. With margin 0 the band is the window.
 */
export declare function gapFromWindow(box: Box, winH: number, margin?: number): number;
/** True when the view is more than `PARK_SCREENS` window heights from the drawn band. */
export declare const isFar: (box: Box, winH: number, margin?: number) => boolean;
/** True when the view is within `WARM_SCREENS` window heights of the drawn band. */
export declare const isNear: (box: Box, winH: number, margin?: number) => boolean;
/** What `warm` needs from the stage. The stage implements it; this file touches no stage state itself. */
export type WarmView = {
    sheet: CueSheet;
    /** The shadow-map types the stage has seen scenes use so far. Empty when none: the scene then draws once with the stage's own. */
    shadows(): readonly THREE.ShadowMapType[];
    /** One update and one draw into a scratch target, with `clock`'s values and the shadow-map type set. Null keeps the stage's own. */
    draw(clock: BeatClock, shadow: THREE.ShadowMapType | null): void;
    /** One draw per probe point of the entry transition the view declared. [] when it declared none. */
    arrivingDraws(probes: readonly number[]): (() => void)[];
    /** One draw per moment the scene listed (`SceneInstance.warm`). [] when it listed none. */
    momentDraws(): (() => void)[];
    /** Resolves when the next frame comes. Warm-up yields here between draws, so no frame carries more than one. */
    nextFrame(): Promise<void>;
    /** False once the view is gone, rebuilt, failed, drawn for real or owned by a hand-off: the warm-up then stops. */
    live(): boolean;
    /**
     * True while the scheduler admits a build for the view. Asked before every draw, not only at the start: a warm-up runs over many frames, and
     * an admission that denies builds while a section plays must keep its draws out of that play too. While it is false the warm-up waits.
     */
    admitted(): boolean;
    /** Called when warm-up ends after at least one draw, whatever the cause: the scene gets its state back. */
    done(): void;
};
/**
 * A fresh clock put at the start (`at` 0) or part-way (`at` 0.5) through beat `beat`, every beat on the way to it complete, then given one
 * step of `WARM_DT`. The draw resets the state to complete, steps by 1e-4 s and renders.
 */
export declare function clockAt(sheet: CueSheet, beat: number, at: number): BeatClock;
/**
 * Draws the view once at each beat's start and middle, with each shadow-map type seen, then the moments it
 * listed, then its arriving hand-offs at the probe points. Between draws it waits one frame, and longer while `admitted()` is false. It stops quietly when `live()` turns false.
 */
export declare function warm(view: WarmView): Promise<void>;
/** True when the browser draws in software (SwiftShader, llvmpipe), as the headless checks do. */
export declare function isSoftware(r: {
    getContext(): unknown;
}): boolean;
