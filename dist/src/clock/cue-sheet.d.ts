import type { CueSheet } from "../types.js";
/** Thrown for a malformed cue sheet. The message names the cue (or beat) at fault. */
export declare class CueSheetError extends Error {
    readonly id: string;
    constructor(id: string, message: string);
}
/** Check a cue sheet (parsed JSON) and return it typed. Throws `CueSheetError` on the first fault. */
export declare function parseCueSheet(json: unknown): CueSheet;
