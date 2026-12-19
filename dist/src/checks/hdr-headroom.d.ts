import type { Check } from "./check.js";
/**
 * Passes when the view's target holds a value above 1.0 (in at least one colour channel) at each point where the scene declares a light
 * (`SceneDef.lights`, fractions of the view's box). The page seeks to the end of each beat the sheet plays on its own, so a read never lands while a
 * beat is still moving, and each light is read at the ends of the beats it is lit in (`beats`, default every beat). The window is made as tall as the
 * page, so every view is drawn after the seek. The target is read before the finishing pass. With no declared light the check is `n/a`; so is a
 * device with 8-bit targets only, which cannot hold a value above 1.0. A light named for a beat the sheet never plays by itself gets a warning.
 * With `--log`, the views are the ones the log reaches or opens (`opened`); each page loads the log, so every seek replays it, and a view's beat ends
 * count from the input moment that opened it.
 */
export declare const check: Check;
