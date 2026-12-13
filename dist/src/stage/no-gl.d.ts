import type { Stage } from "./stage.js";
/** Which test flags the page runs under: a film is off under any of them, as on a stage with WebGL2. */
export type NoGlFlags = {
    headless: boolean;
    seek: boolean;
    stageTest: boolean;
};
export declare function createNoGlStage(error: unknown, flags: NoGlFlags): Stage;
