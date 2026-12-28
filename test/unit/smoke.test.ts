// What the package gives a page that imports it. The types say nothing here: a name dropped from src/index.ts breaks only the pages that use it.
import { describe, expect, it } from "vitest";
import * as kit from "../../src/index.ts";

const FUNCTIONS = [
  "createPageClock", "springEase", "CueSheetError", "parseCueSheet", "cueTable", "beatParents", "createBeatClock", "mainLine", "nextBeat", "onBeatPath",
  "createScheduler", "createStage", "createPageAnimations", "createRandom", "seedOf", "createInputLog", "logNavigation", "placeBeat", "seek", "seekEndScroll", "seekPlan",
  "isReduced", "watchReduced", "createRunCore", "readCutout", "StageRuleError", "banRenderer", "diffRenderer", "driftRenderer", "guardRenderer", "restoreRenderer",
  "snapshotRenderer", "pixelRatioFor", "readCamera", "createLens", "aimCamera", "createShots", "sway", "trail", "paintHost", "checkStock", "mergeGrade", "grainDepthFactor",
];
const OBJECTS = ["EASES", "crossfade", "RENDERER_KEYS", "DEFAULT_GRADE", "PLAIN_GRADE", "STOCK"];

describe("stage-kit entry", () => {
  it("exports every name a page may import", () => {
    const type = (name: string): string => typeof (kit as Record<string, unknown>)[name];
    expect(FUNCTIONS.filter((n) => type(n) !== "function")).toEqual([]);
    expect(OBJECTS.filter((n) => type(n) !== "object")).toEqual([]);
    expect(typeof kit.STEP).toBe("number");
    expect({ maxDt: kit.MAX_DT, catchUp: kit.CATCH_UP, drain: kit.DRAIN, rendererKeys: kit.RENDERER_KEYS.length }).toEqual({ maxDt: 0.05, catchUp: 3, drain: 2.4, rendererKeys: 15 });
  });
});
