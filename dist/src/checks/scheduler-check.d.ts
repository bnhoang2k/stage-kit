import type { Check } from "./check.js";
/**
 * Passes when at most `maxHeavy` heavy participants update in a frame and every hold holds: while all of a hold's conditions are true, none of
 * the participants it names updates. It judges what ran in the last frame (the views the stage really updated) against the scheduler's own rules
 * and inputs (`scheduler.inspect()`), at every scroll stop, so the rules are not read from the code under test.
 */
export declare const check: Check;
