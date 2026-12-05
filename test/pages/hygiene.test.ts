import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeBrowser, openPage } from "../../src/checks/harness.ts";
import type { PageHandle } from "../../src/checks/harness.ts";
import { serve } from "../../src/checks/serve.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
let server: Awaited<ReturnType<typeof serve>>;

beforeAll(async () => {
  server = await serve(ROOT);
});
afterAll(async () => {
  await closeBrowser();
  await server.close();
});

type Phase = "create" | "update" | "render" | "dispose" | "outside";
type Hygiene = { view: string; phase: Phase; keys: string[] };
type ViewState = { id: string; mode: string };
type State = { t: number; views: ViewState[]; hygiene: Hygiene[] };
type Seen = { type: number; auto: boolean; needs: boolean; renderIsOriginal: boolean };
type Fx = {
  seen: Seen[];
  main: { own: boolean; side: boolean; none: boolean; other: boolean }[];
  orig: { shadowType: number; shadowAuto: boolean; shadowNeeds: boolean; render: unknown; tone: number; width: number };
  stage: { renderer: { render: unknown; getContext(): WebGL2RenderingContext } };
  handles: { x: { dispose(): void }; y: { dispose(): void } };
  errors: string[];
  warns: string[];
};

const PAGE = "/test/pages/fixtures/hygiene.html";

/** Opens the fixture with scene x set to the named fault, then waits for a few stage frames. */
async function open(fault: string, wait = true): Promise<PageHandle> {
  const h = await openPage(`${server.url}${PAGE}?stage-test&headless&fault=${fault}`, { viewport: { width: 900, height: 400 } });
  await h.page.waitForFunction("window.__fx !== undefined && window.__stage !== undefined", undefined, { timeout: 15_000 });
  if (wait) await frames(h, 6);
  return h;
}

/** Waits for n new stage frames (the page clock `t` moving), not for wall time. */
function frames(h: PageHandle, n: number): Promise<void> {
  return h.page.evaluate(
    (count) =>
      new Promise<void>((resolve) => {
        const st = (window as unknown as { __stage: { state(): { t: number } } }).__stage;
        let last = st.state().t;
        let seen = 0;
        const tick = (): void => {
          const t = st.state().t;
          if (t !== last) {
            last = t;
            seen++;
          }
          if (seen >= count) resolve();
          else requestAnimationFrame(tick); // motion-kit:not-motion
        };
        requestAnimationFrame(tick); // motion-kit:not-motion
      }),
    n,
  );
}

const state = (h: PageHandle): Promise<State> => h.stage<State>("state");
const fx = <T>(h: PageHandle, pick: string): Promise<T> => h.page.evaluate((p) => new Function("fx", `return ${p}`)((window as unknown as { __fx: Fx }).__fx), pick) as Promise<T>;

describe("renderer hygiene", () => {
  it("a scene that changes shadowMap.type leaves the next scene seeing the original", async () => {
    const h = await open("shadowType");
    try {
      const seen = await fx<Seen[]>(h, "fx.seen");
      const orig = await fx<number>(h, "fx.orig.shadowType");
      expect(seen.length).toBeGreaterThan(2);
      expect(seen.map((s) => s.type)).toEqual(seen.map(() => orig));
      const hy = (await state(h)).hygiene;
      expect(hy).toContainEqual({ view: "x", phase: "render", keys: ["shadowMap.type"] });
      expect(hy.every((e) => e.view === "x")).toBe(true);
    } finally {
      await h.close();
    }
  });

  it("a scene that leaves shadowMap.autoUpdate false is named and restored", async () => {
    const h = await open("autoUpdate");
    try {
      const seen = await fx<Seen[]>(h, "fx.seen");
      expect(seen.every((s) => s.auto === true)).toBe(true);
      expect((await state(h)).hygiene).toContainEqual({ view: "x", phase: "render", keys: ["shadowMap.autoUpdate"] });
    } finally {
      await h.close();
    }
  });

  it("a scene that sets shadowMap.needsUpdate and leaves it is named and restored", async () => {
    const h = await open("needsUpdate");
    try {
      const seen = await fx<Seen[]>(h, "fx.seen");
      expect(seen.every((s) => s.needs === false)).toBe(true);
      expect((await state(h)).hygiene).toContainEqual({ view: "x", phase: "render", keys: ["shadowMap.needsUpdate"] });
    } finally {
      await h.close();
    }
  });

  it("needsUpdate set in update is still set in render, and three clearing it is no violation", async () => {
    const h = await open("needsUpdateUsed");
    try {
      const seenInRender = await fx<boolean[]>(h, "fx.needsInRender");
      expect(seenInRender.length).toBeGreaterThan(0);
      expect(seenInRender.every((b) => b === true)).toBe(true);
      expect((await state(h)).hygiene.filter((e) => e.keys.includes("shadowMap.needsUpdate"))).toEqual([]);
    } finally {
      await h.close();
    }
  });

  it("a scene that wraps renderer.render is named, and the original method comes back", async () => {
    const h = await open("wrapRender");
    try {
      expect((await state(h)).hygiene).toContainEqual({ view: "x", phase: "render", keys: ["render"] });
      expect(await fx<boolean>(h, "fx.stage.renderer.render === fx.orig.render")).toBe(true);
      expect((await fx<Seen[]>(h, "fx.seen")).every((s) => s.renderIsOriginal)).toBe(true);
    } finally {
      await h.close();
    }
  });

  it("a scene that leaves clear alpha at 1 is named", async () => {
    const h = await open("clearAlpha");
    try {
      expect((await state(h)).hygiene).toContainEqual({ view: "x", phase: "render", keys: ["clearAlpha"] });
    } finally {
      await h.close();
    }
  });

  it("a scene that leaves a side target bound is named", async () => {
    const h = await open("sideTarget");
    try {
      expect((await state(h)).hygiene).toContainEqual({ view: "x", phase: "render", keys: ["renderTarget"] });
    } finally {
      await h.close();
    }
  });

  it("forceContextLoss on dispose throws, is named, and the context lives", async () => {
    const h = await open("forceContextLoss");
    try {
      await fx<void>(h, "fx.handles.x.dispose()");
      await frames(h, 2);
      expect((await state(h)).hygiene).toContainEqual({ view: "x", phase: "dispose", keys: ["forceContextLoss"] });
      expect(await fx<boolean>(h, "fx.stage.renderer.getContext().isContextLost()")).toBe(false);
      const errors = await fx<string[]>(h, "fx.errors");
      expect(errors.some((e) => e.includes("forceContextLoss"))).toBe(true);
      // The other view keeps running.
      expect((await state(h)).views.map((v) => v.id)).toEqual(["y"]);
    } finally {
      await h.close();
    }
  });

  it("a banned call in update fails that view once and names the method; the other view runs on", async () => {
    const h = await open("setSize");
    try {
      const s = await state(h);
      expect(s.hygiene).toContainEqual({ view: "x", phase: "update", keys: ["setSize"] });
      expect(s.views.find((v) => v.id === "x")?.mode).toBe("failed");
      expect(s.views.find((v) => v.id === "y")?.mode).toBe("update");
      const errors = await fx<string[]>(h, "fx.errors");
      expect(errors.filter((e) => e.includes('scene "x" failed') && e.includes("setSize"))).toHaveLength(1);
    } finally {
      await h.close();
    }
  });

  it("setSize in resize is recorded, throws, and never reaches the renderer", async () => {
    const h = await open("resizeSetSize");
    try {
      const s = await state(h);
      expect(s.hygiene).toContainEqual({ view: "x", phase: "update", keys: ["setSize"] });
      expect(s.views.find((v) => v.id === "x")?.mode).toBe("failed");
      expect(await fx<boolean>(h, "fx.stage.renderer.domElement.width === fx.orig.width")).toBe(true);
    } finally {
      await h.close();
    }
  });

  it("settings left changed after an await in create are recorded against the view and restored", async () => {
    const h = await open("awaitTone");
    try {
      expect((await state(h)).hygiene).toContainEqual({ view: "x", phase: "create", keys: ["toneMapping"] });
      expect(await fx<boolean>(h, "fx.stage.renderer.toneMapping === fx.orig.tone")).toBe(true);
    } finally {
      await h.close();
    }
  });

  it("forceContextLoss after an await in create throws, is recorded, and the context lives", async () => {
    const h = await open("awaitForce");
    try {
      expect((await state(h)).hygiene).toContainEqual({ view: "x", phase: "create", keys: ["forceContextLoss"] });
      expect(await fx<boolean>(h, "fx.stage.renderer.getContext().isContextLost()")).toBe(false);
      expect((await fx<string[]>(h, "fx.errors")).some((e) => e.includes('scene "x" failed'))).toBe(true);
    } finally {
      await h.close();
    }
  });

  it("a change made between spans is recorded as outside and restored", async () => {
    const h = await open("outside");
    try {
      expect((await state(h)).hygiene).toContainEqual({ view: "unknown", phase: "outside", keys: ["toneMapping"] });
      expect(await fx<boolean>(h, "fx.stage.renderer.toneMapping === fx.orig.tone")).toBe(true);
    } finally {
      await h.close();
    }
  });

  it("a scene that loses the context through WEBGL_lose_context is recorded", async () => {
    const h = await open("loseContext", false);
    try {
      // Poll in the page, bounded, and return the list either way. Ticks stop once the context is lost,
      // so the poll waits on wall time, never on frames.
      const hy = await h.page.evaluate(async () => {
        const st = (window as unknown as { __stage: { state(): { hygiene: { view: string; phase: string; keys: string[] }[] } } }).__stage;
        const has = (): boolean => st.state().hygiene.some((e) => e.keys.includes("contextLost"));
        for (let i = 0; i < 40 && !has(); i++) await new Promise((r) => setTimeout(r, 50)); // motion-kit:not-motion
        // Let more checks run after the loss, then read the list.
        await new Promise((r) => setTimeout(r, 300)); // motion-kit:not-motion
        return st.state().hygiene;
      });
      expect(hy.some((e) => e.view === "x" && e.keys.includes("contextLost"))).toBe(true);
      // Recorded once, on the alive-to-lost change: no other view or check repeats it.
      expect(hy.filter((e) => e.keys.includes("contextLost"))).toHaveLength(1);
    } finally {
      await h.close();
    }
  });

  it("a scene that swallows the throw is still recorded", async () => {
    const h = await open("swallow");
    try {
      await fx<void>(h, "fx.handles.x.dispose()");
      await frames(h, 2);
      expect((await state(h)).hygiene).toContainEqual({ view: "x", phase: "dispose", keys: ["dispose"] });
    } finally {
      await h.close();
    }
  });

  it("warns once per view and key, however many frames repeat the fault", async () => {
    const h = await open("shadowType");
    try {
      await frames(h, 10);
      const warns = (await fx<string[]>(h, "fx.warns")).filter((w) => w.includes("shadowMap.type"));
      expect(warns).toHaveLength(1);
      expect(warns[0]).toContain('"x"');
    } finally {
      await h.close();
    }
  });

  it("a well-behaved scene leaves the hygiene list empty", async () => {
    const h = await open("none");
    try {
      await frames(h, 6);
      expect((await state(h)).hygiene).toEqual([]);
      expect((await fx<string[]>(h, "fx.warns")).filter((w) => w.includes("renderer"))).toEqual([]);
    } finally {
      await h.close();
    }
  });

  it("isMainPass is true for the handed target and false for a side target, null and another view's target", async () => {
    const h = await open("none");
    try {
      const main = await fx<{ own: boolean; side: boolean; none: boolean; other: boolean }[]>(h, "fx.main");
      expect(main.length).toBeGreaterThan(1);
      // The first render may precede y's first render, so the other-view check reads the later ones.
      expect(main.every((m) => m.own && !m.side && !m.none)).toBe(true);
      expect(main.slice(1).every((m) => !m.other)).toBe(true);
    } finally {
      await h.close();
    }
  });

  it("resize mid-handoff keeps p, and no frame is blank", async () => {
    // Its own fixture: view h runs a slow hand-off between two scenes (see fixtures/handoff.ts).
    const h = await openPage(`${server.url}/test/pages/fixtures/handoff.html?stage-test&headless`, { viewport: { width: 1200, height: 420 } });
    try {
      await h.page.waitForFunction("window.__fx !== undefined && window.__stage !== undefined", undefined, { timeout: 15_000 });
      type Stg = { handoff(id: string, p: number | null): boolean; state(): { t: number; handoffs: { p: number }[] } };
      type Mon = { p: number; px: number[] }[];
      const pin = (p: number | null): Promise<boolean> => h.page.evaluate((v) => (window as unknown as { __stage: Stg }).__stage.handoff("crossfade", v), p);
      await pin(0.4);
      await frames(h, 4);
      const before = await h.page.evaluate(() => {
        const w = window as unknown as { __fx: { px(x: number, y: number): number[]; log: { resizes: Record<string, number> } } };
        return { px: w.__fx.px(190, 140), sa: w.__fx.log.resizes["sa"] ?? 0, sb: w.__fx.log.resizes["sb"] ?? 0 };
      });
      expect(before.px[3]).toBe(255);
      // Sample the hand-off view's centre after every stage frame, from before the resize to well after it.
      await h.page.evaluate(() => {
        const w = window as unknown as { __stage: Stg; __fx: { px(x: number, y: number): number[] }; __mon: Mon };
        w.__mon = [];
        let last = w.__stage.state().t;
        const tick = (): void => {
          const s = w.__stage.state();
          if (s.t !== last) {
            last = s.t;
            w.__mon.push({ p: s.handoffs[0]?.p ?? -1, px: w.__fx.px(190, 140) });
          }
          requestAnimationFrame(tick); // motion-kit:not-motion
        };
        requestAnimationFrame(tick); // motion-kit:not-motion
      });
      await frames(h, 3);
      const held = await h.page.evaluate(() => (window as unknown as { __mon: Mon }).__mon.length);
      // A smaller window and a narrower hand-off view: both sides must re-layout.
      await h.page.setViewportSize({ width: 900, height: 320 });
      await h.page.evaluate(() => {
        (document.getElementById("h") as HTMLElement).style.width = "220px";
      });
      await frames(h, 6);
      const heldEnd = await h.page.evaluate(() => (window as unknown as { __mon: Mon }).__mon.length);
      await pin(null);
      await frames(h, 6);
      const out = await h.page.evaluate(() => {
        const w = window as unknown as { __mon: Mon; __fx: { log: { resizes: Record<string, number> } } };
        return { mon: w.__mon, sa: w.__fx.log.resizes["sa"] ?? 0, sb: w.__fx.log.resizes["sb"] ?? 0 };
      });
      expect(held).toBeGreaterThanOrEqual(3);
      expect(out.mon.length).toBeGreaterThan(heldEnd);
      // Held at 0.4 through the resize: p never moved or reset while pinned.
      expect(out.mon.slice(0, heldEnd).every((m) => m.p === 0.4)).toBe(true);
      // After the release it goes on from 0.4: forward, never back to 0, and by no more than the frames it ran
      // (dur 30 s, at most MAX_DT = 0.05 s a frame).
      const after = out.mon.slice(heldEnd).map((m) => m.p);
      expect(after.every((p, i) => p >= 0.4 && (i === 0 || p >= (after[i - 1] ?? 0)))).toBe(true);
      expect(Math.max(...after)).toBeLessThan(0.4 + (after.length * 0.05) / 30 + 1e-9);
      expect(Math.max(...after)).toBeGreaterThan(0.4);
      // No blank frame: every sample is opaque and not black.
      expect(out.mon.every((m) => m.px[3] === 255 && (m.px[0] ?? 0) + (m.px[1] ?? 0) + (m.px[2] ?? 0) > 0)).toBe(true);
      // While held, the centre of the picture did not change by more than the 1/255 rounding of the 8-bit canvas.
      for (const m of out.mon.slice(0, heldEnd)) for (let c = 0; c < 4; c++) expect(Math.abs((m.px[c] ?? 0) - (before.px[c] ?? 0))).toBeLessThanOrEqual(1);
      // Both sides were told the new box.
      expect(out.sa).toBeGreaterThan(before.sa);
      expect(out.sb).toBeGreaterThan(before.sb);
    } finally {
      await h.close();
    }
  });
});
