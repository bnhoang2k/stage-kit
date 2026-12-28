import type { Check } from "./check.js";
/**
 * Passes when the view's target holds a value above 1.0 (in at least one colour channel) at each point where the scene declares a light
 * (`SceneDef.lights`, fractions of the view's box). The page seeks to the end of each beat the sheet plays on its own, so a read never lands while a
 * beat is still moving, and each light is read at the ends of the beats it is lit in (`beats`, default every beat). The view is in the window
 * (`viewReads`), and one the scheduler does not update there is printed as untested. The target is read before the finishing pass. With no declared
 * light the check is `n/a`. An 8-bit target cannot hold a value above 1.0: a view that has one (`SceneDef.resample`) is left out, and a page with no
 * other lit view is `n/a`. A light named for a beat the sheet never plays by itself gets a warning.
 */
export declare const check: Check;
