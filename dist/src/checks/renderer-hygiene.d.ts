import type { Check } from "./check.js";
/**
 * Passes when, after every scene's update and render, the renderer's settings match, no method is replaced and the context lives. The stage
 * records each broken rule per view (`state().hygiene`); this reads the list at every scroll stop. With `--log` the walk plays the log first (`walk`),
 * so a view an input opens is read too. `tested`: the wanted views exercised at some stop (`exercised`).
 */
export declare const check: Check;
