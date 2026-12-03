import "../no-float.js";
export type Fault = "endpoint-identity" | "reverse-mirror" | "page-seek" | "scrub-symmetry" | "hdr-headroom" | "first-frame-spike" | "reduced-collapse" | "clean" | "no-screen-writes" | "renderer-hygiene" | "swim" | "seek-twice" | "stock-drift" | "scheduler" | "scheduler-max-heavy" | "own-loop" | "cue-source" | "css-animated";
export declare function boot(fault: Fault): void;
