import type { Check } from "./check.js";
/**
 * Fails a page whose stage keeps running frames or drawing once the page is at rest. The page loads with its own work done (with `--log`, the log plays
 * to its end), each hand-off that runs is taken to its last thousandth (`NEARLY_OVER`: a film of a minute would outlast the wait), and the check waits
 * up to 15 s, longer on a page that draws slowly (`LEAST_PAGE_S`), for the stage's facts to say rest (`notAtRest`) on 3 reads in a row. It then counts,
 * over the next second, the rAF callbacks the kit runs (through the gate's original `requestAnimationFrame`, which only the kit calls) and the WebGL
 * draw calls. Any is a failure. A page that never comes to rest (a scene that sways on its clock, a run that never ends) has nothing to test: `n/a`,
 * with the first reason.
 */
export declare const check: Check;
