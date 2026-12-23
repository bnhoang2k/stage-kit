import { expect, it } from "vitest";
import { MAX_LOG_MOMENTS, gapsOf, logMoments } from "../../src/checks/moments.ts";

it("gapsOf counts every gap between the viewer's inputs, scrolls and stalls left out, so a report can say how many were not looked at", () => {
  const log = [...Array.from({ length: 9 }, (_, i) => ({ t: i })), { t: 2.5, kind: "scroll" }, { t: 3.5, kind: "gap" }];
  expect(gapsOf(log)).toEqual([500, 1500, 2500, 3500, 4500, 5500, 6500, 7500]);
  expect(logMoments(log, 0)).toHaveLength(MAX_LOG_MOMENTS);
  expect(gapsOf([])).toEqual([]);
});
