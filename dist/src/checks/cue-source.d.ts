import type { Check, GateState } from "./check.js";
type Sheet = GateState["players"][number];
/** Every cue without a `src`, as "scene.cue". A `src` is a non-empty string saying where the cue's numbers come from. */
export declare function cuesWithoutSource(sheet: Sheet): string[];
/** Passes when every cue of every cue sheet (each view's and each page player's) has a `src`. */
export declare const check: Check;
export {};
