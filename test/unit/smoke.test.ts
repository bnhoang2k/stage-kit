import { describe, expect, it } from "vitest";

describe("stage-kit entry", () => {
  it("imports cleanly", async () => {
    const mod = await import("../../src/index.ts");
    expect(typeof mod).toBe("object");
  });
  it("exports the clock and easing table", async () => {
    const mod = await import("../../src/index.ts");
    expect(typeof mod.createPageClock).toBe("function");
    expect(typeof mod.springEase).toBe("function");
    expect(typeof mod.EASES).toBe("object");
    expect(mod.MAX_DT).toBe(0.05);
    expect(typeof mod.STEP).toBe("number");
  });
  it("exports the cue sheet and beat clock", async () => {
    const mod = await import("../../src/index.ts");
    expect(typeof mod.parseCueSheet).toBe("function");
    expect(typeof mod.CueSheetError).toBe("function");
    expect(typeof mod.cueTable).toBe("function");
    expect(typeof mod.createBeatClock).toBe("function");
    expect(mod.CATCH_UP).toBe(3);
    expect(mod.DRAIN).toBe(2.4);
  });
  it("exports the scheduler", async () => {
    const mod = await import("../../src/index.ts");
    expect(typeof mod.createScheduler).toBe("function");
  });
  it("exports the stage", async () => {
    const mod = await import("../../src/index.ts");
    expect(typeof mod.createStage).toBe("function");
    expect(typeof mod.readCutout).toBe("function");
  });
  it("exports the renderer rules", async () => {
    const mod = await import("../../src/index.ts");
    expect(mod.RENDERER_KEYS).toHaveLength(15);
    expect(typeof mod.StageRuleError).toBe("function");
    expect(typeof mod.snapshotRenderer).toBe("function");
    expect(typeof mod.restoreRenderer).toBe("function");
    expect(typeof mod.diffRenderer).toBe("function");
    expect(typeof mod.guardRenderer).toBe("function");
  });
});
