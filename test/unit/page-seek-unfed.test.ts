import { describe, expect, it } from "vitest";
import { UNFED_SRC } from "../../src/checks/page-seek.ts";
import { seekPlan } from "../../src/stage/seek.ts";
import type { InputEvent } from "../../src/index.ts";

// page-seek passes over a frame when a seek to it would drop an input live play has heard. The rule runs in the page, so it is text there; here it must
// give the same answer as the seek's own plan.
const unfed = new Function("return " + UNFED_SRC)() as (t: number, log: { t: number }[]) => boolean;
const flag = (t: number): InputEvent => ({ t, kind: "flag", name: "go", v: true });
const dropped = (t: number, log: InputEvent[]): boolean => seekPlan(t * 1000, log).fed.length < log.length;

describe("page-seek: the frame a snapshot is taken on", () => {
  it("passes over a frame with an input made between two whole steps just before it (both measured on the fault page)", () => {
    expect(unfed(4 / 60, [flag(0.0666)])).toBe(true);
    expect(unfed(5 / 60, [flag(0.0667)])).toBe(true);
    // One frame later a seek feeds both, so that frame is compared.
    expect(unfed(5 / 60, [flag(0.0666)])).toBe(false);
    expect(unfed(6 / 60, [flag(0.0667)])).toBe(false);
  });

  it("takes a frame whose inputs were made on a whole step, or that has none", () => {
    expect(unfed(4 / 60, [])).toBe(false);
    expect(unfed(4 / 60, [flag(3 / 60)])).toBe(false);
  });

  it("agrees with seekPlan at every time and input time, on the grid and off it", () => {
    let yes = 0;
    for (let i = 1; i < 90; i++)
      for (let j = 0; j <= i; j++) {
        const [t, e] = [i / 45, j / 45];
        const log = [flag(e)];
        expect(unfed(t, log), `t ${t}, input ${e}`).toBe(dropped(t, log));
        if (dropped(t, log)) yes++;
      }
    for (let i = 1; i < 200; i++) expect(unfed(i / 60, [flag((i - 1) / 60)])).toBe(false);
    expect(yes).toBeGreaterThan(10);
  });
});
