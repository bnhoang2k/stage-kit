// `s.slow`: what a scene is told while the page's frames run slow. The fixture's scene is slow on purpose.
import { describe, expect, it } from "vitest";
import type { PageHandle } from "../../src/checks/harness.ts";
import { openReady, serveRepo } from "./rig.ts";

const server = serveRepo();

describe("s.slow: frames are running slow", () => {
  const openSlow = async (query: string): Promise<PageHandle> => {
    return openReady(`${server.url}/test/pages/fixtures/slow.html?stage-test&${query}`, { viewport: { width: 1280, height: 720 } });
  };
  const until = (h: PageHandle, what: string) => h.page.waitForFunction(what, undefined, { timeout: 15_000, polling: 20 });
  const seen = (h: PageHandle): Promise<unknown[]> => h.page.evaluate("window.__fx.seen");

  it("a scene that misses its frames reads s.slow while a hand-off runs", async () => {
    const h = await openSlow("headless&live-sched&handoff");
    try {
      // Both sides render in each frame, so this is about ten slow frames into the 3 s run.
      await until(h, "window.__fx.seen.length >= 20");
      const now = await h.page.evaluate("({ active: window.__stage.state().handoffs[0].active, state: window.__stage.state().slow, scene: window.__fx.seen.at(-1) })");
      expect(now).toEqual({ active: true, state: true, scene: true });
    } finally {
      await h.close();
    }
  });

  it("when the picture holds still it draws exactly once more, with s.slow false, and the stage sleeps", async () => {
    const h = await openSlow("headless&live-sched");
    try {
      // Past the 0.3 s beat: a running beat clock would keep the stage awake by itself.
      await until(h, "window.__stage.state().t > 1 && window.__fx.seen.at(-1) === true");
      const at = (await h.page.evaluate("(window.__fx.busy = false, window.__fx.seen.length)")) as number;
      await until(h, "window.__stage.state().asleep === true");
      expect((await seen(h)).slice(at)).toEqual([false]);
      expect(await h.page.evaluate("window.__stage.state().slow")).toBe(false);
    } finally {
      await h.close();
    }
  });

  it("at the end of a slow hand-off the end side draws once more, with s.slow false, and the stage sleeps", async () => {
    const h = await openSlow("headless&live-sched&handoff");
    try {
      await until(h, "window.__fx.seen.length >= 20 && window.__fx.seen.at(-1) === true");
      expect(await h.page.evaluate("(window.__fx.busy = false, window.__stage.state().handoffs[0].active)")).toBe(true);
      await until(h, "window.__stage.state().asleep === true");
      expect(await h.page.evaluate("window.__stage.state().handoffs[0].active")).toBe(false);
      expect((await seen(h)).slice(-2)).toEqual([true, false]);
    } finally {
      await h.close();
    }
  });

  it("is always false under ?headless", async () => {
    const h = await openSlow("headless&handoff");
    try {
      await until(h, "window.__fx.seen.length > 20");
      expect(new Set(await seen(h))).toEqual(new Set([false]));
    } finally {
      await h.close();
    }
  });

  it("is always false under ?seek", async () => {
    const h = await openSlow("seek&handoff");
    try {
      for (const ms of [200, 400, 600]) await h.page.evaluate((t) => (window as unknown as { __stage: { seek(ms: number): Promise<void> } }).__stage.seek(t), ms);
      expect((await seen(h)).length).toBeGreaterThan(0);
      expect(new Set(await seen(h))).toEqual(new Set([false]));
    } finally {
      await h.close();
    }
  });
});
