import { describe, expect, it } from "vitest";
import { waitFrames as frames } from "../../src/checks/check.ts";
import type { PageHandle } from "../../src/checks/harness.ts";
import { openReady, serveRepo } from "./rig.ts";

const server = serveRepo();

type Rect = { x: number; y: number; w: number; h: number };
type State = { t: number; reduced: boolean; views: { id: string; beat: number; p: number[]; box: Rect | null }[] };

const PAGE = "/test/pages/fixtures/page.html";

const open = (query = ""): Promise<PageHandle> =>
  openReady(`${server.url}${PAGE}?stage-test&headless${query}`, { viewport: { width: 1200, height: 520 }, frames: 4 });

/**
 * Evaluates the JS expression `expr` in the page right after each of n new stage frames, in the same task as the frame, and returns the n results.
 * The stage's loop is registered first, so its frame has finished when this callback runs.
 */
function sample<T>(h: PageHandle, n: number, expr: string): Promise<T[]> {
  return h.page.evaluate(
    ([count, code]) =>
      new Promise<unknown[]>((resolve) => {
        const st = (window as unknown as { __stage: { state(): { t: number } } }).__stage;
        const read = new Function(`return (${code as string});`) as () => unknown;
        const out: unknown[] = [];
        let last = st.state().t;
        const tick = (): void => {
          const t = st.state().t;
          if (t !== last) {
            last = t;
            out.push(read());
          }
          if (out.length >= (count as number)) resolve(out);
          else requestAnimationFrame(tick); // motion-kit:not-motion
        };
        requestAnimationFrame(tick); // motion-kit:not-motion
      }),
    [n, expr] as const,
  ) as Promise<T[]>;
}

const state = (h: PageHandle): Promise<State> => h.stage<State>("state");
const setReduced = (h: PageHandle, on: boolean): Promise<void> =>
  h.page.evaluate((v) => {
    if (v) document.documentElement.dataset["motion"] = "reduced";
    else delete document.documentElement.dataset["motion"];
  }, on);

describe("page bindings", () => {
  it("a caption bound to a cue shows the same opacity as the scene's k in the same frame", async () => {
    const h = await open("&long&bind");
    try {
      const rows = await sample<[string, number]>(h, 12, "[document.getElementById('cap').style.opacity, __fx.log.k.a]");
      // The style string is the number rounded by the browser; one frame of lag is a whole step of the cue, far above this tolerance.
      for (const [opacity, k] of rows) expect(Math.abs(Number(opacity) - k)).toBeLessThan(1e-6);
      // The cue is moving, so this is not 0 equals 0.
      expect(rows[rows.length - 1]?.[1] ?? 0).toBeGreaterThan(rows[0]?.[1] ?? 1);
    } finally {
      await h.close();
    }
  });

  it("binding moves the box: the drawn box equals the scaled placeholder box in the same frame", async () => {
    const h = await open("&long&bind");
    try {
      const rows = await sample<[Rect, Rect, number]>(
        h,
        12,
        "(() => { const r = document.getElementById('b').getBoundingClientRect(); return [__stage.state().views.find(v => v.id === 'b').box, { x: r.x, y: r.y, w: r.width, h: r.height }, __fx.log.k.a]; })()",
      );
      for (const [drawn, fresh, k] of rows) {
        expect(Math.abs(drawn.x - fresh.x)).toBeLessThan(0.01);
        expect(Math.abs(drawn.y - fresh.y)).toBeLessThan(0.01);
        expect(Math.abs(drawn.w - fresh.w)).toBeLessThan(0.01);
        expect(Math.abs(drawn.h - fresh.h)).toBeLessThan(0.01);
        // The binding scales by 1 + 0.5 k, and k is the value the stage stepped to this frame, whatever the frame rate.
        expect(Math.abs(drawn.w - 300 * (1 + 0.5 * k))).toBeLessThan(0.01);
      }
      // The cue is moving, so the box grew: this is not a test of a box that never changes.
      expect(rows[rows.length - 1]?.[2] ?? 0).toBeGreaterThan(rows[0]?.[2] ?? 1);
    } finally {
      await h.close();
    }
  });

  it("a CSS animation under bindAnimations sits at the cue's time, not wall time", async () => {
    const h = await open("&long");
    try {
      const wall0 = await h.page.evaluate(() => performance.now()); // motion-kit:not-motion
      const rows = await sample<{ ct: number; k: number; playState: string }>(
        h,
        20,
        "(() => { const a = document.getElementById('anim').getAnimations()[0]; return { ct: Number(a.currentTime), k: __fx.film.clock.k('slide'), playState: a.playState }; })()",
      );
      const wall = (await h.page.evaluate(() => performance.now())) - wall0; // motion-kit:not-motion
      for (const r of rows) {
        expect(r.playState).toBe("paused");
        // The animation is 1000 ms long and linear: its time is k of that.
        expect(Math.abs(r.ct - r.k * 1000)).toBeLessThan(0.05);
      }
      // The cue is 100 s long, so after 20 frames the animation is a few ms in. Wall time would put it at wall ms.
      const last = rows[rows.length - 1];
      expect(last?.ct ?? 1e9).toBeLessThan(50);
      expect(last?.ct ?? 0).toBeGreaterThan(0);
      expect(wall).toBeGreaterThan(100);
    } finally {
      await h.close();
    }
  });
});

describe("clocks and animation fill", () => {
  it("an animation with no fill holds its end state under reduced motion", async () => {
    const h = await open("&long");
    try {
      const before = await h.page.evaluate(() => getComputedStyle(document.getElementById("nofill") as HTMLElement).transform);
      expect(before).not.toBe("none");
      expect(before).not.toBe("matrix(1, 0, 0, 1, 100, 0)");
      await setReduced(h, true);
      await frames(h, 3);
      // The cue is at its end (k = 1), so the animation sits at its end: translateX(100px), not its base style.
      expect(await h.page.evaluate(() => getComputedStyle(document.getElementById("nofill") as HTMLElement).transform)).toBe("matrix(1, 0, 0, 1, 100, 0)");
    } finally {
      await h.close();
    }
  });

  it("a held view's beat clock steps zero times in the frame the hold begins", async () => {
    const h = await open("&long&hold");
    try {
      const r = await h.page.evaluate(
        () =>
          new Promise<{ before: number; after: number; other: number[] }>((resolve) => {
            const w = window as unknown as { __stage: { state(): { t: number; views: { id: string; p: number[] }[] } }; __fx: { stage: { setFlag(n: string, v: boolean): void } } };
            const p0 = (id: string): number => w.__stage.state().views.find((v) => v.id === id)?.p[0] ?? -1;
            let last = w.__stage.state().t;
            let phase = 0;
            let before = 0;
            const bOld = p0("b");
            const tick = (): void => {
              const t = w.__stage.state().t;
              if (t !== last) {
                last = t;
                if (phase === 0) {
                  // Right after a frame: the flag goes up before the next one.
                  before = p0("a");
                  w.__fx.stage.setFlag("freeze", true);
                  phase = 1;
                } else {
                  resolve({ before, after: p0("a"), other: [bOld, p0("b")] });
                  return;
                }
              }
              requestAnimationFrame(tick); // motion-kit:not-motion
            };
            requestAnimationFrame(tick); // motion-kit:not-motion
          }),
      );
      expect(r.after).toBe(r.before);
      // The view that is not held went on: the clock was not simply stopped.
      expect(r.other[1]).toBeGreaterThan(r.other[0] ?? 1);
    } finally {
      await h.close();
    }
  });
});

describe("pointer routing", () => {
  const A = { x: 40, y: 40 };

  it("move reaches the scene in the view's own coordinates", async () => {
    const h = await open();
    try {
      await h.page.mouse.move(A.x + 50, A.y + 60);
      await h.page.mouse.move(A.x + 80, A.y + 90);
      const log = await h.page.evaluate(() => (window as unknown as { __fx: { log: { pointer: { id: string; e: { kind: string; x: number; y: number } }[] } } }).__fx.log.pointer);
      const last = [...log].reverse().find((r) => r.e.kind === "move");
      expect(last?.id).toBe("a");
      expect(last?.e.x).toBeCloseTo(80, 0);
      expect(last?.e.y).toBeCloseTo(90, 0);
    } finally {
      await h.close();
    }
  });

  it("leave reaches the scene", async () => {
    const h = await open();
    try {
      await h.page.mouse.move(A.x + 50, A.y + 60);
      await h.page.mouse.move(A.x + 80, A.y + 90);
      await h.page.mouse.move(900, 450);
      const kinds = await h.page.evaluate(() => (window as unknown as { __fx: { log: { pointer: { id: string; e: { kind: string } }[] } } }).__fx.log.pointer.filter((r) => r.id === "a").map((r) => r.e.kind));
      expect(kinds).toContain("leave");
      expect(kinds.indexOf("leave")).toBeGreaterThan(kinds.indexOf("move"));
    } finally {
      await h.close();
    }
  });

  it("cursor is applied", async () => {
    const h = await open();
    try {
      await h.page.mouse.move(A.x + 50, A.y + 60);
      await h.page.mouse.move(A.x + 80, A.y + 90);
      expect(await h.page.evaluate(() => getComputedStyle(document.getElementById("a") as HTMLElement).cursor)).toBe("grab");
      await h.page.mouse.move(900, 450);
      expect(await h.page.evaluate(() => getComputedStyle(document.getElementById("a") as HTMLElement).cursor)).toBe("auto");
    } finally {
      await h.close();
    }
  });

  it("page scroll over a placeholder with touch-action: pan-y still scrolls", async () => {
    const h = await open();
    try {
      // The stage leaves the page's own touch-action alone.
      expect(await h.page.evaluate(() => getComputedStyle(document.getElementById("a") as HTMLElement).touchAction)).toBe("pan-y pinch-zoom");
      // A finger goes down on the placeholder and moves 200 px up. Chromium's own scroll gesture moves nothing in a headless window on Linux.
      const cdp = await h.page.context().newCDPSession(h.page);
      await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
      const swipe = async (): Promise<void> => {
        const at = (y: number): { x: number; y: number }[] => [{ x: A.x + 150, y: A.y + y }];
        await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(190) });
        for (let y = 170; y >= -10; y -= 20) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(y) });
        await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      };
      // The control: a page that forbids the pan does not scroll under the same finger.
      const allow = (touchAction: string): Promise<void> => h.page.evaluate((v) => void ((document.getElementById("a") as HTMLElement).style.touchAction = v), touchAction);
      await allow("none");
      await swipe();
      await frames(h, 5);
      expect(await h.page.evaluate(() => window.scrollY)).toBe(0);
      await allow("");
      await swipe();
      // The touch ends before the page has taken its last move: wait for the scroll itself, not for a number of frames.
      await h.page.waitForFunction(() => window.scrollY > 100, undefined, { timeout: 10_000, polling: 50 });
    } finally {
      await h.close();
    }
  });
});

describe("reduced motion", () => {
  it("reduced mid-page: every scene shows its end state on the next frame", async () => {
    const h = await open("&long");
    try {
      await frames(h, 5);
      const before = await state(h);
      // Mid-beat: the first beat has run a few frames of its 20 s.
      expect(before.reduced).toBe(false);
      for (const v of before.views) expect(v.p[0]).toBeLessThan(0.1);
      await setReduced(h, true);
      const rows = await sample<{ reduced: boolean; k: Record<string, number>; late: Record<string, number>; r: Record<string, boolean> }>(
        h,
        1,
        "({ reduced: __stage.state().reduced, k: { ...__fx.log.k }, late: { ...__fx.log.late }, r: { ...__fx.log.reduced } })",
      );
      const row = rows[0];
      expect(row?.reduced).toBe(true);
      for (const id of ["a", "b"]) {
        expect(row?.r[id]).toBe(true);
        expect(row?.k[id]).toBe(1); // the beat in view is at its end
        expect(row?.late[id]).toBe(0); // the next beat has not begun
      }
      const after = await state(h);
      for (const v of after.views) expect(v.p).toEqual([1, 0]);
      // And back: turning it off lets the beats move again from where they are.
      await setReduced(h, false);
      await frames(h, 3);
      expect((await state(h)).reduced).toBe(false);
    } finally {
      await h.close();
    }
  });

  it("reduced-collapse: after a beat lands under reduced, two frames 0.5 s apart differ only in opacity", async () => {
    const h = await open("&pulse");
    try {
      await setReduced(h, true);
      // The beats are 0.4 s with a 0.1 s hold: the second beat lands about half a second of page time later.
      await h.page.waitForFunction("window.__stage.state().views.every(v => v.beat === 1)", undefined, { timeout: 15_000 });
      await frames(h, 3);
      const pair = await h.page.evaluate(
        () =>
          new Promise<{ t: number; px: number[] }[]>((resolve) => {
            const fx = (window as unknown as { __fx: { px(x: number, y: number): number[] } }).__fx;
            const st = (window as unknown as { __stage: { state(): { t: number } } }).__stage;
            const out: { t: number; px: number[] }[] = [];
            let last = st.state().t;
            const tick = (): void => {
              const t = st.state().t;
              if (t !== last) {
                last = t;
                if (out.length === 0 || t - (out[0]?.t ?? 0) >= 0.5) out.push({ t, px: fx.px(190, 140) });
              }
              if (out.length >= 2) resolve(out);
              else requestAnimationFrame(tick); // motion-kit:not-motion
            };
            requestAnimationFrame(tick); // motion-kit:not-motion
          }),
      );
      const [f1, f2] = pair;
      expect((f2?.t ?? 0) - (f1?.t ?? 0)).toBeGreaterThanOrEqual(0.5);
      // The canvas is premultiplied: divide by alpha to get the colour. Opacity may differ (the page pulses it); colour may not.
      const colour = (px: number[]): number[] => [0, 1, 2].map((i) => ((px[i] ?? 0) / Math.max(1, px[3] ?? 1)) * 255);
      const c1 = colour(f1?.px ?? []);
      const c2 = colour(f2?.px ?? []);
      for (let i = 0; i < 3; i++) expect(Math.abs((c1[i] ?? 0) - (c2[i] ?? 0))).toBeLessThan(6);
      // The test sees the pulse: the opacity did change, so "differ only in opacity" is not "do not differ".
      expect(Math.abs((f1?.px[3] ?? 0) - (f2?.px[3] ?? 0))).toBeGreaterThan(3);
    } finally {
      await h.close();
    }
  });
});
