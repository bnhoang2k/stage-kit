import "../no-float.js";
import type { Stage } from "../../../../src/index.js";
export type Fault = "endpoint-identity" | "reverse-mirror" | "page-seek" | "scrub-symmetry" | "hdr-headroom" | "first-frame-spike" | "reduced-collapse" | "clean" | "no-screen-writes" | "renderer-hygiene" | "swim" | "seek-twice" | "stock-drift" | "scheduler" | "scheduler-max-heavy" | "own-loop" | "cue-source" | "css-animated" | "lens-focus";
/** Makes the page of `fault` and returns its stage. */
export declare function boot(fault: Fault): Stage;
