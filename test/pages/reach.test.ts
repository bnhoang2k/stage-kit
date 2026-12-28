import { describe, expect, it } from "vitest";
import { reach } from "../../src/checks/check.ts";
import type { InputEvent } from "../../src/stage/input-log.ts";
import { openReady, serveRepo } from "./rig.ts";

// The gate's reach lands on each logged scroll position at once, as a seek does (stage.ts scrolls "instant"), even when the page's html sets
// scroll-behavior: smooth. A smooth scroll passes every place between two stops on the wall clock, so a section between them (a heavy
// scroll-driven section, passed on the way between two others) may or may not see itself in view: its clip, window and warm-up then start in one fresh
// page and not in the next. Fixture: test/pages/fixtures/reach.html.

const server = serveRepo();

const LOG = [
  { t: 0.1, kind: "scroll", y: 0 },
  { t: 0.2, kind: "scroll", y: 5000 },
] as unknown as InputEvent[];

describe("reach", () => {
  it("lands on each logged scroll position at once, so a section between two stops is never in view", async () => {
    const h = await openReady(`${server.url}/test/pages/fixtures/reach.html?stage-test&headless`, { ready: "window.__fx !== undefined", viewport: { width: 640, height: 480 } });
    try {
      await reach(h, LOG);
      const r = await h.page.evaluate(() => ({ y: scrollY, seen: (window as unknown as { __midSeen: boolean }).__midSeen }));
      expect(r.y).toBe(5000);
      expect(r.seen, "the section between the two stops was in view during reach").toBe(false);
    } finally {
      await h.close();
    }
  });
});
