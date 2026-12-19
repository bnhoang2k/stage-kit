import type { HandoffDef } from "../types.js";
/**
 * A physical hand-off: A swings on a hinge like a sheet turning on its edge and B lands on its anchor underneath.
 * A scene side names its places: A's `anchor("fold")` is the hinge (its x, as a box), B's `anchor("land")` is the point B settles onto.
 * A side with no such anchor falls back to the box's middle. The picture is a pure function of p, so a reversed run is the forward one mirrored.
 */
export declare const fold: HandoffDef;
