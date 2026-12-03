import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeBrowser, openPage } from "../../src/checks/harness.ts";
import type { PageHandle } from "../../src/checks/harness.ts";
import { serve } from "../../src/checks/serve.ts";
import { runGate } from "../../src/checks/gate.ts";

// The pending barrier (Stage.pending): a seek, or a log the gate feeds, holds the page clock while registered async work is pending.
// Fixture: test/pages/fixtures/pending.ts (a logged flag makes a view whose build waits on a wall-clock timer).

const ROOT = path.resolve(import.meta.dirname, "../..");
let server: Awaited<ReturnType<typeof serve>>;

beforeAll(async () => {
  server = await serve(ROOT);
});
afterAll(async () => {
  await closeBrowser();
  await server.close();
});

const PAGE = "/test/pages/fixtures/pending.html";
const LOG = [{ t: 0.5, kind: "flag", name: "open", v: true }];
/** A moment after the input: the view, once built, has run 0.7 s of its own clock. */
const AT = 1200;

type State = { t: number; views: { id: string; drawn: boolean; mode: string; p: number[] }[]; pending: { count: number; labels: string[]; late: string[] } };

async function open(query: string): Promise<PageHandle> {
  const h = await openPage(`${server.url}${PAGE}?stage-test&headless${query}`, { viewport: { width: 640, height: 480 } });
  await h.page.waitForFunction("window.__fx !== undefined", undefined, { timeout: 15_000 });
  return h;
}

/** FNV-1a over the view's target, or "none" while it has no target. */
const targetHash = (h: PageHandle, id: string): Promise<string> =>
  h.page.evaluate((at) => {
    const t = (window as unknown as { __stage: { target(i: string): { data: Float32Array } | null } }).__stage.target(at);
    if (!t) return "none";
    let x = 0x811c9dc5;
    for (const b of new Uint8Array(t.data.buffer, t.data.byteOffset, t.data.byteLength)) {
      x ^= b;
      x = Math.imul(x, 0x01000193);
    }
    return (x >>> 0).toString(16);
  }, id);

describe("pending barrier", () => {
  for (const [name, query] of [
    ["an async create", ""],
    ["work the page registers with stage.pending", "&page"],
  ] as const) {
    it(`seek-twice: ${name} that a logged input starts lands at the same page-clock moment in two fresh seeks`, async () => {
      const out: { views: string; target: string; state: State }[] = [];
      for (const live of [150, 900]) {
        const h = await open(query);
        try {
          // The two pages ran a different time live before the seek (the second past the build's wall-clock wait).
          await h.page.waitForTimeout(live);
          await h.stage("input", LOG);
          await h.stage("seek", AT);
          const state = await h.stage<State>("state");
          out.push({ views: JSON.stringify(state.views.map((v) => ({ id: v.id, drawn: v.drawn, mode: v.mode, p: v.p }))), target: await targetHash(h, "late"), state });
        } finally {
          await h.close();
        }
      }
      const [a, b] = out as [(typeof out)[0], (typeof out)[0]];
      // The seek held for the build: the view is up and drawn at the seeked moment, with a target, in both pages.
      expect(a.state.views.map((v) => [v.id, v.drawn])).toEqual([["late", true]]);
      expect(a.target).not.toBe("none");
      expect(a.state.t).toBeCloseTo(AT / 1000, 9);
      expect(a.state.pending).toEqual({ count: 0, labels: [], late: [] });
      // And the same in both.
      expect(b.views).toBe(a.views);
      expect(b.target).toBe(a.target);
    });
  }

  it("hdr-headroom with --log reads the view only once a seek held for its build has drawn", async () => {
    // hdr-headroom, not scrub-symmetry: the fixture's sheet has one beat that plays on its own, and scrub-symmetry needs two (it would answer n/a).
    // The view is made by the logged flag, and its async create waits on a wall-clock timer, so every seek holds at the flag's moment. A
    // read that does not await the seek finds no target (the view is still building), so the check cannot run.
    const r = await runGate({ root: ROOT, page: "test/pages/fixtures/pending.html?lit", checks: ["hdr-headroom"], views: ["late"], log: LOG as never });
    expect(r.failures).toEqual([]);
    expect(r.na).toEqual([]);
    expect(r.ok).toBe(true);
  }, 120_000);

  it("a seek that holds keeps the window where it ends: an observer never sees the top the replay only passes through", async () => {
    const h = await open("&observe");
    try {
      // The viewer scrolled down to the view (the top's observer turns its actor off), then opened it: its build holds the seek at 0.5 s,
      // when the replay has not yet fed the scroll (it comes at 0.6 s), so the replay itself is at the top of the page then.
      const log = [{ t: 0.5, kind: "flag", name: "open", v: true }, { t: 0.6, kind: "scroll", y: 1500 }];
      await h.page.evaluate(() => scrollTo(0, 1500));
      await h.page.waitForFunction("window.__stage.state().actors.find((a) => a.id === 'top')?.on === false", undefined, { timeout: 15_000, polling: "raf" });
      await h.stage("input", log);
      await h.stage("seek", AT);
      const s = await h.stage<State & { actors: { id: string; on: boolean }[] }>("state");
      expect(s.actors.find((a) => a.id === "top")?.on, "the top's actor after the seek").toBe(false);
      const v = s.views.find((x) => x.id === "late");
      expect(v?.mode, "the view after the seek").toBe("update");
      expect(await targetHash(h, "late"), "the view's target after the seek").not.toBe("none");
    } finally {
      await h.close();
    }
  });

  it("a seek that holds waits at the last scroll it feeds, not at a scroll logged inside its last step", async () => {
    const h = await open("&observe");
    try {
      // seek(1200) runs 72 steps; the last starts at 71/60 s (1.1833 s). The scroll to the top at 1.19 s is inside that last step, so the
      // replay drops it and ends at 1500, where the top's observer is off. A hold parked at the top would turn it on and hold the view.
      const log = [
        { t: 0.5, kind: "flag", name: "open", v: true },
        { t: 0.6, kind: "scroll", y: 1500 },
        { t: 1.19, kind: "scroll", y: 0 },
      ];
      await h.page.evaluate(() => scrollTo(0, 1500));
      await h.page.waitForFunction("window.__stage.state().actors.find((a) => a.id === 'top')?.on === false", undefined, { timeout: 15_000, polling: "raf" });
      await h.stage("input", log);
      await h.stage("seek", AT);
      const s = await h.stage<State & { actors: { id: string; on: boolean }[] }>("state");
      expect(await h.page.evaluate(() => scrollY), "the window after the seek: the replay's last fed scroll").toBe(1500);
      expect(s.views.find((x) => x.id === "late")?.mode, "the view after the seek").toBe("update");
      expect(await targetHash(h, "late"), "the view's target after the seek").not.toBe("none");
    } finally {
      await h.close();
    }
  });

  it("a fed log holds the page clock while the work it started is pending (the hold hook)", async () => {
    const h = await open("&page");
    try {
      await h.stage("hold", true);
      const t0 = await h.stage<number>("feed", [{ t: 0, kind: "flag", name: "open", v: true }]).then(() => h.stage<State>("state").then((s) => s.t));
      // While the fixture's build waits (BUILD_MS on the wall clock) the clock holds: the view lands within a few frames of the feed.
      await h.page.waitForFunction("window.__stage.state().views.some((v) => v.id === 'late')", undefined, { timeout: 15_000, polling: "raf" });
      const s = await h.stage<State>("state");
      expect(s.t - t0).toBeLessThan(4 / 60);
    } finally {
      await h.close();
    }
  });
});
