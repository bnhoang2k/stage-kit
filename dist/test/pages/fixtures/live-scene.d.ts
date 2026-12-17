import type { CueSheet, EaseName, SceneDef } from "../../../src/index.js";
/** The numbers that time the scene, in seconds, and the easing of its cues. The page holds them in its `MOTION` const. */
export type LiveMotion = {
    reveal: number;
    press: number;
    ease: EaseName;
};
/** Three beats: a set-up beat with no length, the reveal (a time beat), and a press that waits for input. */
export declare function liveSheet(id: string, motion: LiveMotion): CueSheet;
export type LiveLog = {
    updates: number;
    renders: number;
    pointer: {
        kind: string;
        x: number;
        y: number;
    }[];
};
export declare function liveScene(id: string, motion: LiveMotion, opts: {
    still: boolean;
    bypass: boolean;
}, log: LiveLog): SceneDef;
