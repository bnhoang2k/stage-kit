import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeBrowser, openPage } from "../../src/checks/harness.ts";
import type { PageHandle } from "../../src/checks/harness.ts";
import { serve } from "../../src/checks/serve.ts";
import { PUMP } from "./pump.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
let server: Awaited<ReturnType<typeof serve>>;

beforeAll(async () => {
  server = await serve(ROOT);
});
afterAll(async () => {
  await closeBrowser();
  await server.close();
});

type Rect = { x: number; y: number; w: number; h: number };
type ViewState = { id: string; scene: string; beat: number; p: number[]; box: Rect | null; mode: string; target: { w: number; h: number } | null; format: { float: boolean; samples: number; depth: boolean } | null; side: number; restSince: number | null };
type State = { t: number; views: ViewState[]; actors: unknown[]; caps: { float: boolean; samples: number } };
type Fx = {
  px(x: number, y: number): number[];
  extent(axis: "x" | "y", fixed: number, from: number, to: number): [number, number] | null;
  make(el: HTMLElement, id: string, hex: string): unknown;
  log: { created: string[]; disposed: string[]; sideDisposed: string[]; autoClear: boolean[]; context: boolean[]; renders: Record<string, number> };
  errors: string[];
  canvas: HTMLCanvasElement;
};

const PAGE = "/test/pages/fixtures/two-views.html";
const BG = [32, 58, 90]; // the fixture's html background, rgb(32, 58, 90)
const RED = [192, 64, 32]; // scene a, #c04020
const BLUE = [32, 128, 192]; // scene b, #2080c0

/** Opens the fixture. The default viewport is tall enough to show both placeholders at once. */
async function open(query = "", viewport = { width: 1280, height: 1500 }): Promise<PageHandle> {
  const h = await openPage(`${server.url}${PAGE}?stage-test&headless${query}`, { viewport });
  await h.page.waitForFunction("window.__fx !== undefined && window.__stage !== undefined", undefined, { timeout: 15_000 });
  await frames(h, 4);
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
const px = (h: PageHandle, x: number, y: number): Promise<number[]> =>
  h.page.evaluate(([a, b]) => (window as unknown as { __fx: Fx }).__fx.px(a as number, b as number), [x, y] as const);
const view = (s: State, id: string): ViewState => {
  const v = s.views.find((x) => x.id === id);
  if (!v) throw new Error("no view " + id + " in state");
  return v;
};
const near = (got: number[], want: number[], tol: number): void => {
  for (let i = 0; i < want.length; i++) expect(Math.abs((got[i] ?? -999) - (want[i] ?? 0))).toBeLessThanOrEqual(tol);
};

/** A screenshot pixel of the composited page, decoded in the page (no PNG library needed). */
async function shot(h: PageHandle, x: number, y: number): Promise<number[]> {
  const b64 = (await h.page.screenshot({ type: "png" })).toString("base64");
  return h.page.evaluate(
    async ([data, px0, py0]) => {
      const blob = await (await fetch("data:image/png;base64," + data)).blob();
      const bmp = await createImageBitmap(blob);
      const c = new OffscreenCanvas(bmp.width, bmp.height);
      const g = c.getContext("2d");
      if (!g) throw new Error("no 2d context");
      g.drawImage(bmp, 0, 0);
      return Array.from(g.getImageData(px0 as number, py0 as number, 1, 1).data);
    },
    [b64, x, y] as const,
  );
}

describe("stage", () => {
  // margin 120 is a test value only (a test value): the shipped default is set from an iPhone's measured maxScrollStep.
  it.each([0, 120])("scene draws only in its box (margin %i)", async (margin) => {
    const h = await open(`&clip&margin=${margin}`);
    try {
      const s = await state(h);
      const a = view(s, "a").box;
      const b = view(s, "b").box;
      expect(a).toEqual({ x: 50, y: 100, w: 600, h: 400 });
      expect(b).toEqual({ x: 100, y: 700, w: 600, h: 400 });
      for (const [id, box, want] of [["a", a, RED], ["b", b, BLUE]] as const) {
        if (!box) throw new Error("no box for " + id);
        near(await px(h, box.x + box.w / 2, box.y + box.h / 2), [...want, 255], 2);
        // 2 px outside each edge reads alpha 0.
        expect((await px(h, box.x - 2, box.y + box.h / 2))[3]).toBe(0);
        expect((await px(h, box.x + box.w + 2, box.y + box.h / 2))[3]).toBe(0);
        expect((await px(h, box.x + box.w / 2, box.y - 2))[3]).toBe(0);
        expect((await px(h, box.x + box.w / 2, box.y + box.h + 2))[3]).toBe(0);
        // 2 px inside each edge reads the scene: the whole box is drawn, not a box moved by the margin.
        near(await px(h, box.x + box.w / 2, box.y + 2), [...want, 255], 2);
        near(await px(h, box.x + box.w / 2, box.y + box.h - 2), [...want, 255], 2);
        near(await px(h, box.x + 2, box.y + box.h / 2), [...want, 255], 2);
        near(await px(h, box.x + box.w - 2, box.y + box.h / 2), [...want, 255], 2);
      }
      // The third placeholder sits in a zero-height clip: nothing draws and no target exists.
      expect((await px(h, 350, 1400))[3]).toBe(0);
      expect(view(s, "c").target).toBeNull();
    } finally {
      await h.close();
    }
  });

  it("restSince is the first of an unbroken run of same or rest", async () => {
    // View a answers by update count: none, rest, rest, none, same, same. A seek of n steps makes n updates, and puts the count back to 0 first.
    const h = await open("&script=n,r,r,n,s,s");
    try {
      const since: (number | null)[] = [];
      for (let n = 1; n <= 6; n++) {
        await h.stage("seek", (n * 1000) / 60);
        since.push(view(await state(h), "a").restSince);
      }
      const [n1, r2, r3, n4, s5, s6] = since;
      expect(n1).toBeNull();
      expect(r2).not.toBeNull();
      expect(r3).toBe(r2);
      expect(n4).toBeNull();
      expect(s5).not.toBeNull();
      expect(s6).toBe(s5);
      expect(s5 as number).toBeGreaterThan(r2 as number);
      // A view with no answer never has a run, and a seek puts the run back.
      expect(view(await state(h), "b").restSince).toBeNull();
      await h.stage("seek", 0);
      expect(view(await state(h), "a").restSince).toBeNull();
    } finally {
      await h.close();
    }
  });

  it("keeps its views in the document order of their placeholders, whatever order they registered in", async () => {
    // The test registers the views against their document order (a, b, then c inside the clip).
    const h = await open("&clip&order=c,b,a");
    try {
      expect((await state(h)).views.map((v) => v.id)).toEqual(["a", "b", "c"]);
      // The order follows the document: a placeholder moved to the end of the page comes last.
      await h.page.evaluate(() => document.body.appendChild(document.getElementById("a") as HTMLElement));
      await frames(h, 2);
      expect((await state(h)).views.map((v) => v.id)).toEqual(["b", "c", "a"]);
    } finally {
      await h.close();
    }
  });

  it("page background shows", async () => {
    const h = await open();
    try {
      // Between the views the buffer is transparent, so the html background shows in the page screenshot.
      expect((await px(h, 400, 600))[3]).toBe(0);
      near(await shot(h, 400, 600), BG, 1);
      // Inside a view the screenshot reads the scene colour, so the finishing copy encodes sRGB.
      near(await shot(h, 350, 300), RED, 3);
    } finally {
      await h.close();
    }
  });

  it.each([0, 120])("swim: the drawn box equals a fresh placeholder box in the same frame, while scrolling (margin %i)", async (margin) => {
    const h = await open(`&margin=${margin}`, { width: 1280, height: 720 });
    try {
      const out = await h.page.evaluate(
        () =>
          new Promise<{ samples: { dBox: number; dEdge: number; moved: number }[]; scrolled: number }>((resolve) => {
            const w = window as unknown as { __stage: { state(): State }; __fx: Fx };
            const el = document.getElementById("b") as HTMLElement;
            const samples: { dBox: number; dEdge: number; moved: number }[] = [];
            let lastT = w.__stage.state().t;
            let lastY = scrollY;
            let ticks = 0;
            // Smooth-scroll down and back until 30 frames have been sampled mid-scroll, so a slow
            // machine that finishes one scroll in few frames still gives 30.
            let target = 2000;
            let still = 0;
            let maxScroll = 0;
            window.scrollTo({ top: target, behavior: "smooth" });
            const tick = (): void => {
              ticks++;
              maxScroll = Math.max(maxScroll, scrollY);
              still = scrollY === lastY ? still + 1 : 0;
              if (still >= 6) {
                target = target === 2000 ? 0 : 2000;
                still = 0;
                window.scrollTo({ top: target, behavior: "smooth" });
              }
              const s = w.__stage.state();
              if (s.t !== lastT) {
                lastT = s.t;
                // A fresh read, after the stage drew this frame.
                const r = el.getBoundingClientRect();
                const box = s.views.find((v) => v.id === "b")?.box;
                if (box && scrollY !== lastY) {
                  const dBox = Math.max(Math.abs(box.x - r.x), Math.abs(box.y - r.y), Math.abs(box.w - r.width), Math.abs(box.h - r.height));
                  // The drawn top edge, read from the buffer, when the box top is on screen.
                  // The column sits right of view a (which ends at x 650), so only b can draw in it.
                  const col = w.__fx.extent("y", r.x + r.width - 20, 0, innerHeight);
                  const onScreen = r.y > 2 && r.y < innerHeight - 2;
                  const dEdge = onScreen ? Math.abs((col ? col[0] : -9999) - r.y) : 0;
                  samples.push({ dBox, dEdge, moved: Math.abs(scrollY - lastY) });
                }
                lastY = scrollY;
              }
              if (samples.length >= 30 || ticks > 1500) resolve({ samples, scrolled: maxScroll });
              else requestAnimationFrame(tick); // motion-kit:not-motion
            };
            requestAnimationFrame(tick); // motion-kit:not-motion
          }),
      );
      expect(out.samples.length).toBeGreaterThanOrEqual(30);
      expect(out.scrolled).toBeGreaterThan(200);
      for (const s of out.samples) {
        expect(s.dBox).toBeLessThanOrEqual(1);
        expect(s.dEdge).toBeLessThanOrEqual(1);
      }
      // The scroll moved the box by more than the tolerance each frame, so a one-frame lag would show.
      expect(Math.max(...out.samples.map((s) => s.moved))).toBeGreaterThan(2);
    } finally {
      await h.close();
    }
  });

  it("rides the page: a scroll with no frame between carries the scene with its placeholder", async () => {
    // Viewport 720 tall, margin 120: the canvas spans window y -120 to 840. View a is at 100 to 500, view b at 700 to 1100.
    const h = await open("&margin=120", { width: 1280, height: 720 });
    try {
      const s = await h.stage<{ t: number; canvas: { w: number; h: number } }>("state");
      // The canvas is the window's width and the window's height plus a margin above and below (device ratio 1 here).
      expect(s.canvas).toEqual({ w: 1280, h: 720 + 2 * 120 });
      // A seek halts the live loop, so no stage frame runs between the scroll and the screenshot.
      await h.stage("seek", s.t * 1000);
      await h.page.evaluate(() => window.scrollTo(0, 200));
      expect(await h.page.evaluate(() => scrollY)).toBe(200);
      // View a now sits at -100 to 300. At y 50 its new box shows the scene; at y 400 (inside its old box) the page shows.
      near(await shot(h, 350, 50), RED, 3);
      near(await shot(h, 350, 400), BG, 1);
      // View b now sits at 500 to 900. Its rows 700 to 840 before the scroll were drawn in the margin below the window and now show at 500 to 640.
      near(await shot(h, 400, 600), BLUE, 3);
    } finally {
      await h.close();
    }
  });

  // Viewport 650 tall, margin 120: the canvas draws window y -120 to 770. View a (100 to 500) is in the window, view b (700 to 1100) in the
  // margin band below it only, for any scroll under 50 px.
  const MARGIN_PAGE = ["&margin=120", { width: 1280, height: 650 }] as const;
  const renders = (h: PageHandle): Promise<Record<string, number>> => h.page.evaluate(() => ({ ...(window as unknown as { __fx: Fx }).__fx.log.renders }));
  /** Page seconds the stage counts as scrolling after the last scroll (`SCROLL_SETTLE` in src/stage/stage.ts). */
  const SCROLL_SETTLE = 0.25;
  type Act = { scroll: number } | { top: [string, number] };
  /**
   * For each act, in the page: waits for a stage frame, does the act (a scroll, or a placeholder's CSS top), then waits for exactly the next stage
   * frame and returns how many times b rendered in it. A fix that draws a frame late renders 0 there. Also returns the page time at the end.
   */
  function onTheFrame(h: PageHandle, acts: Act[]): Promise<{ drawn: number[]; t: number }> {
    return h.page.evaluate(async (list) => {
      const w = window as unknown as { __fx: Fx; __stage: { state(): { t: number } } };
      const next = (): Promise<void> =>
        new Promise((resolve) => {
          const t0 = w.__stage.state().t;
          const tick = (): void => (w.__stage.state().t !== t0 ? resolve() : void requestAnimationFrame(tick)); // motion-kit:not-motion
          requestAnimationFrame(tick); // motion-kit:not-motion
        });
      const drawn: number[] = [];
      for (const act of list) {
        await next();
        const before = w.__fx.log.renders.b ?? 0;
        if ("scroll" in act) window.scrollTo(0, act.scroll);
        else (document.getElementById(act.top[0]) as HTMLElement).style.top = `${act.top[1]}px`;
        await next();
        drawn.push((w.__fx.log.renders.b ?? 0) - before);
      }
      return { drawn, t: w.__stage.state().t };
    }, acts);
  }
  /** Waits for stage frames until the page clock passes `t`. */
  async function until(h: PageHandle, t: number): Promise<void> {
    while ((await state(h)).t <= t) await frames(h, 1);
  }

  it("a view in the margin band only keeps its picture while the page is still, and still updates", async () => {
    const h = await open(...MARGIN_PAGE);
    try {
      const r0 = await renders(h);
      expect(r0.b, "b drew a picture to keep").toBeGreaterThanOrEqual(1);
      await frames(h, 20);
      const r1 = await renders(h);
      expect((r1.a ?? 0) - (r0.a ?? 0)).toBeGreaterThanOrEqual(20);
      expect(r1.b, "b drew while the page was still").toBe(r0.b);
      expect(view(await state(h), "b").mode).toBe("update");
      // the kept picture is still composited in the margin: a scroll with no stage frame between shows it (a seek halts the live loop)
      const s = await h.stage<{ t: number }>("state");
      await h.stage("seek", s.t * 1000);
      await h.page.evaluate(() => window.scrollTo(0, 200));
      // b now sits at 500 to 900: its rows 700 to 770 were in the margin and now show at 500 to 570
      near(await shot(h, 400, 530), BLUE, 3);
    } finally {
      await h.close();
    }
  });

  it("a view in the margin band only draws in every frame while the page scrolls, and stops once the page is still (a deliberate choice)", async () => {
    const h = await open(...MARGIN_PAGE);
    try {
      // Eight scrolls of 5 px: b stays in the margin band only (its top at 695 to 660, the window ends at 650). Each frame that reads one draws b.
      const run = await onTheFrame(h, [5, 10, 15, 20, 25, 30, 35, 40].map((y) => ({ scroll: y })));
      expect(run.drawn, "b drew in each frame that read a scroll").toEqual([1, 1, 1, 1, 1, 1, 1, 1]);
      // Still again: once the settle time has passed, b draws no more.
      await until(h, run.t + SCROLL_SETTLE + 0.05);
      const r1 = await renders(h);
      await frames(h, 20);
      expect((await renders(h)).b, "b drew after the page was still for the settle time").toBe(r1.b);
      expect(view(await state(h), "b").box?.y).toBe(660);
    } finally {
      await h.close();
    }
  });

  it("a view in the margin band only draws in the very frame that reads it in the window, by a scroll or a layout move", async () => {
    // A layout move with no scroll: b's top goes from 700 to 600, inside the window. Only `inWindow` makes it draw, in that frame.
    const h = await open(...MARGIN_PAGE);
    try {
      await frames(h, 20);
      const run = await onTheFrame(h, [{ top: ["b", 600] }]);
      expect(run.drawn, "b drew in the frame that read it in the window").toEqual([1]);
    } finally {
      await h.close();
    }
    // A scroll that brings b into the window.
    const g = await open(...MARGIN_PAGE);
    try {
      await frames(g, 20);
      const run = await onTheFrame(g, [{ scroll: 200 }]);
      expect(run.drawn, "b drew in the frame that read it in the window").toEqual([1]);
    } finally {
      await g.close();
    }
  });

  it("a seek and a seekScene draw a view in the margin band only, so the margin shows the seeked moment", async () => {
    const h = await open(...MARGIN_PAGE);
    try {
      await frames(h, 10);
      const r0 = await renders(h);
      const s = await h.stage<{ t: number }>("state");
      await h.stage("seek", s.t * 1000);
      const r1 = await renders(h);
      expect((r1.b ?? 0) - (r0.b ?? 0), "the seek drew b").toBe(1);
      await h.stage("seekScene", "b", 0, 0.5);
      expect(((await renders(h)).b ?? 0) - (r1.b ?? 0), "the seekScene drew b").toBe(1);
    } finally {
      await h.close();
    }
  });

  it("a seek back past the last scroll puts the scroll the margin draws follow back to the page's start", async () => {
    // Live play runs on the test clock (PUMP): each frame is one 1/60 s step, the seek's own step (STEP, src/clock/page-clock.ts). On the
    // real clock a loaded frame after a scroll often lasts 33 ms, so live play read the scroll one frame later than the seek's fixed step
    // did and the test failed by one frame (5 of 6 runs; every miss had a 33 ms live frame after the scroll's stamp).
    // Both runs read a scroll in the step after its stamp; only the live step's length differed.
    const h = await openPage(`${server.url}${PAGE}?stage-test&headless${MARGIN_PAGE[0]}`, { viewport: MARGIN_PAGE[1], initScripts: [PUMP] });
    try {
      await h.page.waitForFunction("window.__fx !== undefined && window.__stage !== undefined", undefined, { timeout: 15_000 });
      const liveState = await h.page.evaluate(async (ys) => {
        const w = window as unknown as { __pump(ms: number): void; __stage: { state(): { t: number; scrolledAt: number | null } } };
        let k = 0;
        const pump = (n: number): void => {
          for (const end = k + n; k < end; k++) w.__pump((k * 1000) / 60);
        };
        pump(11); // page time 10/60 s
        for (const y of ys) {
          // The stage's scroll listener, added before this one, logs the scroll at this step's time; the next step reads it.
          const heard = new Promise<void>((r) => window.addEventListener("scroll", () => r(), { once: true }));
          window.scrollTo(0, y);
          await heard;
          pump(1);
        }
        // Three still steps: the seek below then runs past the last read, so a scroll logged a step late is fed and read late, not dropped.
        pump(3);
        return w.__stage.state();
      }, [5, 10, 15]);
      const live = liveState.scrolledAt;
      expect(live, "live play read the last scroll in the step after its stamp (10/60 s + 3 steps)").toBeCloseTo(13 / 60, 9);
      // 50 ms is before every logged scroll: the replay feeds none, so it has seen no scroll, as live play had not at 50 ms
      await h.stage("seek", 50);
      const s = await h.stage<{ t: number; scrolledAt: number | null }>("state");
      expect(s.t).toBeCloseTo(0.05, 5);
      expect(s.scrolledAt, "the seek saw no scroll").toBeNull();
      // past the last scroll: the replay feeds every logged scroll, so it reads the last one where live play did. A fix that
      // stopped scroll reads during a replay would leave it null here.
      await h.stage("seek", liveState.t * 1000);
      const past = await h.stage<{ t: number; scrolledAt: number | null }>("state");
      expect(past.scrolledAt, "the seek past the scrolls read the last one").not.toBeNull();
      expect(past.scrolledAt as number, "where live play read it").toBeCloseTo(live as number, 9);
    } finally {
      await h.close();
    }
  });

  it("no scroll growth: the canvas never changes the page's scroll size, and never takes a pointer", async () => {
    const h = await open("&margin=120", { width: 1280, height: 720 });
    try {
      // At the bottom of the page the canvas's lower margin would hang past the end of the document if nothing contained it.
      const read = (): Promise<{ sh: number; sw: number; cw: number; y: number }> =>
        h.page.evaluate(() => ({
          sh: document.documentElement.scrollHeight,
          sw: document.documentElement.scrollWidth,
          cw: document.documentElement.clientWidth,
          y: scrollY,
        }));
      // Three rounds: a canvas that grew the page would let each round scroll further.
      for (let i = 0; i < 3; i++) {
        await h.page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        await frames(h, 4);
      }
      const withStage = await read();
      // The fixture's body is 3000 px tall and the window 720: the last scroll position is 2280.
      expect(withStage.sh).toBe(3000);
      expect(withStage.y).toBe(2280);
      expect(withStage.sw).toBe(withStage.cw);
      // At the centre of a view's box the page's own placeholder takes the pointer, not the canvas or its holder.
      await h.page.evaluate(() => window.scrollTo(0, 600));
      await frames(h, 2);
      const hit = await h.page.evaluate(() => {
        const r = (document.getElementById("b") as HTMLElement).getBoundingClientRect();
        return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.id ?? "";
      });
      expect(hit).toBe("b");
      await h.page.evaluate(() => {
        (window as unknown as { __fx: { stage: { dispose(): void } } }).__fx.stage.dispose();
        window.scrollTo(0, document.documentElement.scrollHeight);
      });
      const without = await read();
      expect(without.sh).toBe(withStage.sh);
      expect(without.sw).toBe(withStage.sw);
    } finally {
      await h.close();
    }
  });

  it("sizes from the larger of clientHeight and innerHeight, and draws the strip between them", async () => {
    // iOS Safari may keep clientHeight at the toolbar-shown height while innerHeight grows. Here innerHeight is made 160 px taller than the
    // 600 px client height; view b (700 to 1100) then starts inside the taller window and must draw there.
    const h = await open("", { width: 1280, height: 600 });
    try {
      await h.page.evaluate(() => Object.defineProperty(window, "innerHeight", { configurable: true, get: () => 760 }));
      await frames(h, 4);
      const s = await h.stage<{ margin: number; canvas: { w: number; h: number }; views: { id: string; drawn: boolean }[] }>("state");
      // The canvas is the larger window height plus the margin above and below it.
      expect(s.canvas).toEqual({ w: 1280, h: 760 + 2 * s.margin });
      expect(s.views.find((v) => v.id === "b")?.drawn).toBe(true);
      near(await px(h, 400, 730), [...BLUE, 255], 2);
    } finally {
      await h.close();
    }
  });

  it("a dpr-3 phone draws at its own ratio: the canvas is 3 buffer px per CSS px, margin and all (a deliberate choice: no cap at 2)", async () => {
    // 402 x 874 at dpr 3 with the default 240 px margin: the window is 3.16 M buffer px, under the 4.096 M cap; the canvas with its margin
    // (402 x 1354) would be 4.90 M, so a cap that counted the margin would hold the ratio to 2.74.
    const h = await openPage(`${server.url}${PAGE}?stage-test&headless`, { viewport: { width: 402, height: 874 }, deviceScaleFactor: 3 });
    try {
      await h.page.waitForFunction("window.__fx !== undefined && window.__stage !== undefined", undefined, { timeout: 15_000 });
      await frames(h, 4);
      const s = await h.stage<{ margin: number; canvas: { w: number; h: number } }>("state");
      expect(s.margin).toBe(240);
      expect(s.canvas).toEqual({ w: 402 * 3, h: (874 + 2 * 240) * 3 });
    } finally {
      await h.close();
    }
  });

  // A scene that declares maxRatio 2 draws its own picture at min(2, the device's
  // ratio), read as ctx.pixelRatio(); its view target stays at the stage's ratio, as every other view's (a dpr-3 phone's view target stays at 3x; a
  // dpr-2 desktop whose window cap holds the stage under 2 still gets 2, never the stage's lower ratio).
  for (const c of [
    { name: "a dpr-3 phone", vp: { width: 402, height: 874 }, dsf: 3 },
    { name: "a 1920 x 1080 dpr-2 desktop, the stage held under 2 by the window cap", vp: { width: 1920, height: 1080 }, dsf: 2 },
  ]) {
    it(`a view that declares maxRatio 2 on ${c.name}: its target is at the stage's ratio, and ctx.pixelRatio() is min(2, the device's)`, async () => {
      // View b declares maxRatio 2; view a declares none.
      const h = await openPage(`${server.url}${PAGE}?stage-test&headless&maxratio=b:2`, { viewport: c.vp, deviceScaleFactor: c.dsf });
      try {
        await h.page.waitForFunction("window.__fx !== undefined && window.__stage !== undefined", undefined, { timeout: 15_000 });
        await frames(h, 4);
        const s = await h.stage<State & { canvas: { w: number; h: number }; sched: { q: number } }>("state");
        expect(s.sched.q, "the render scale is 1 here").toBe(1);
        const ratio = await h.page.evaluate(() => (window as unknown as { __fx: { log: { ratio: Record<string, number> } } }).__fx.log.ratio);
        // a declares no maxRatio, so its ctx.pixelRatio() is the stage's own ratio, unrounded (the canvas's width is rounded)
        const pr = ratio["a"] as number;
        expect(Math.round(c.vp.width * pr), "a reads the stage's ratio").toBe(s.canvas.w);
        if (c.dsf === 3) expect(pr, "the phone's stage draws at its own 3").toBe(3);
        else expect(pr, "the window cap holds the stage under the device's 2").toBeLessThan(1.5);
        const side = (start: number, size: number, r: number): number => Math.round((start + size) * r) - Math.round(start * r);
        const margin = (await h.stage<{ margin: number }>("state")).margin;
        for (const id of ["a", "b"]) {
          const v = view(s, id);
          expect(v.box, `${id} has a box`).not.toBeNull();
          const b = v.box as Rect;
          // in canvas coordinates, as ensureTarget snaps it: the canvas starts `margin` above the window
          expect(v.target, `${id}'s target is its box times the stage's ${pr}`).toEqual({ w: side(b.x, b.w, pr), h: side(b.y + margin, b.h, pr) });
        }
        expect(ratio).toEqual({ a: pr, b: 2 });
      } finally {
        await h.close();
      }
    });
  }

  // The GPU's largest side holds the riding canvas, margin included (fit passes `canvasHeight: ch`, the
  // window plus the margin above and below). With the context reporting 2048, a 402 x 874 dpr-3 phone and its 240 px margins (1354 CSS px tall)
  // draws at 2048 / 1354; a fit that passed the window's 874 would draw at 2048 / 874 and make a 3172 px tall canvas.
  it("the GPU's largest side holds the canvas with its margin: a 2048 limit puts a 402 x 874 phone at 2048 / (874 + 2 x margin)", async () => {
    const h = await openPage(`${server.url}${PAGE}?stage-test&headless&gpumax=2048`, { viewport: { width: 402, height: 874 }, deviceScaleFactor: 3 });
    try {
      await h.page.waitForFunction("window.__fx !== undefined && window.__stage !== undefined", undefined, { timeout: 15_000 });
      await frames(h, 4);
      const s = await h.stage<State & { canvas: { w: number; h: number }; margin: number }>("state");
      const ratio = await h.page.evaluate(() => (window as unknown as { __fx: { log: { ratio: Record<string, number> } } }).__fx.log.ratio);
      const ch = 874 + 2 * s.margin;
      expect(s.margin, "the default margin").toBeGreaterThan(0);
      expect(ratio["a"], "the stage's ratio").toBeCloseTo(2048 / ch, 6);
      expect(s.canvas.h, "the canvas, margin included, within 2048").toBeLessThanOrEqual(2048);
    } finally {
      await h.close();
    }
  });

  // A view that declares resample only decodes a picture into its view target, so
  // on a float stage it is 8-bit sRGB, single-sample and depthless (src/stage/targets.ts viewFormat), and what the canvas shows is unchanged.
  it("a view that declares resample gets an 8-bit, single-sample target with no depth on a float stage, and the canvas shows the same pixels", async () => {
    const plain = await open();
    const h = await open("&resample=b");
    try {
      const s = await state(h);
      const caps = (await h.stage<{ caps: { float: boolean; samples: number } }>("state")).caps;
      expect(caps.float, "the test needs a float stage").toBe(true);
      expect(view(s, "b").format).toEqual({ float: false, samples: 0, depth: false });
      expect(view(s, "a").format, "a view that does not declare it keeps the stage's format").toEqual({ float: true, samples: caps.samples, depth: true });
      const b = view(s, "b").box as Rect;
      // the middle, the corner lit at 4.0 (it clamps to white in both), and 2 px inside each edge: within the dither's 2/255 of the plain page
      const at: [number, number][] = [
        [b.x + b.w / 2, b.y + b.h / 2], [b.x + 0.05 * b.w, b.y + 0.05 * b.h],
        [b.x + b.w / 2, b.y + 2], [b.x + b.w / 2, b.y + b.h - 2], [b.x + 2, b.y + b.h / 2], [b.x + b.w - 2, b.y + b.h / 2],
      ];
      for (const [x, y] of at) near(await px(h, x, y), await px(plain, x, y), 2);
      near(await px(h, b.x + b.w / 2, b.y + b.h / 2), [...BLUE, 255], 2);
      expect(await px(h, b.x + 0.05 * b.w, b.y + 0.05 * b.h)).toEqual([255, 255, 255, 255]);
    } finally {
      await h.close();
      await plain.close();
    }
  });

  it("a view that declares resample keeps the stage's format, depth included, on a stage without float targets", async () => {
    const h = await open("&resample=b&nofloat");
    try {
      const s = await state(h);
      expect(view(s, "b").format, "an 8-bit stage: the scene draws straight into its target").toEqual({ float: false, samples: 0, depth: true });
      expect(view(s, "a").format).toEqual({ float: false, samples: 0, depth: true });
    } finally {
      await h.close();
    }
  });

  it("a fixed placeholder taller than the window does not grow the page", async () => {
    const h = await open("&margin=120", { width: 1280, height: 720 });
    try {
      await h.page.evaluate(() => {
        const el = document.createElement("div");
        el.id = "f";
        el.style.cssText = "position:fixed;left:700px;top:0;width:200px;height:1500px";
        document.body.appendChild(el);
        (window as unknown as { __fx: { make(e: HTMLElement, id: string, hex: string): unknown } }).__fx.make(el, "f", "#40c040");
      });
      // Three rounds to the bottom: a shell that took the fixed box into its reach would grow the page a little more each round.
      for (let i = 0; i < 3; i++) {
        await h.page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        await frames(h, 4);
      }
      expect(await h.page.evaluate(() => document.documentElement.scrollHeight)).toBe(3000);
    } finally {
      await h.close();
    }
  });

  it("a margin over PARK_SCREENS window heights is a stage error, and the state names the margin", async () => {
    const h = await open("&margin=120", { width: 1280, height: 720 });
    try {
      expect((await h.stage<{ margin: number }>("state")).margin).toBe(120);
      // A string, so the test runner does not rewrite the page's dynamic import. PARK_SCREENS is 2 (src/stage/warm.ts): 2 x 720 = 1440 is
      // the bound, and the bound itself is allowed.
      const out = await h.page.evaluate(`(async () => {
        const mod = await import("/dist/src/index.js");
        const tryMargin = (m) => {
          try {
            mod.createStage({ margin: m }).dispose();
            return "ok";
          } catch (e) {
            return e.name;
          }
        };
        return { at: tryMargin(1440), over: tryMargin(1441) };
      })()`);
      expect(out).toEqual({ at: "ok", over: "RangeError" });
    } finally {
      await h.close();
    }
  });

  it("css moves the cutout", async () => {
    const h = await open();
    try {
      const out = await h.page.evaluate(
        () =>
          new Promise<{ widths: number[]; worst: number }>((resolve) => {
            const w = window as unknown as { __stage: { state(): State }; __fx: Fx };
            const el = document.getElementById("a") as HTMLElement;
            el.style.transition = "width 1s linear";
            const widths: number[] = [];
            let worst = 0;
            let lastT = w.__stage.state().t;
            let ticks = 0;
            el.style.width = "900px";
            const tick = (): void => {
              ticks++;
              const s = w.__stage.state();
              if (s.t !== lastT) {
                lastT = s.t;
                const r = el.getBoundingClientRect();
                const box = s.views.find((v) => v.id === "a")?.box;
                const drawn = w.__fx.extent("x", r.y + r.height / 2, 0, innerWidth);
                if (box && drawn) {
                  worst = Math.max(worst, Math.abs(box.w - r.width), Math.abs(drawn[1] - drawn[0] - r.width));
                  widths.push(r.width);
                }
              }
              if (widths.length >= 40 || ticks > 1500 || (widths.at(-1) ?? 0) >= 900) resolve({ widths, worst });
              else requestAnimationFrame(tick); // motion-kit:not-motion
            };
            requestAnimationFrame(tick); // motion-kit:not-motion
          }),
      );
      const mid = out.widths.filter((x) => x > 620 && x < 880);
      expect(mid.length).toBeGreaterThanOrEqual(3);
      expect(out.worst).toBeLessThanOrEqual(1.5);
    } finally {
      await h.close();
    }
  });

  it("hidden placeholder shows no scene", async () => {
    const h = await open();
    try {
      near(await px(h, 350, 300), [...RED, 255], 3);
      await h.page.evaluate(() => {
        (document.getElementById("a") as HTMLElement).style.visibility = "hidden";
      });
      await frames(h, 3);
      expect((await px(h, 350, 300))[3]).toBe(0);
      near(await px(h, 400, 900), [...BLUE, 255], 3);
      await h.page.evaluate(() => {
        (document.getElementById("a") as HTMLElement).style.visibility = "visible";
      });
      await frames(h, 3);
      near(await px(h, 350, 300), [...RED, 255], 3);
    } finally {
      await h.close();
    }
  });

  it("opacity keeps colour: half alpha keeps the hue", async () => {
    const h = await open();
    try {
      await h.page.evaluate(() => {
        (document.getElementById("a") as HTMLElement).style.opacity = "0.5";
      });
      await frames(h, 3);
      // The buffer is premultiplied: half alpha, half of the sRGB colour.
      near(await px(h, 350, 300), [RED[0]! / 2, RED[1]! / 2, RED[2]! / 2, 128], 3);
    } finally {
      await h.close();
    }
  });

  it("held view keeps its image when its placeholder resizes", async () => {
    const h = await open("&hold");
    try {
      await h.page.evaluate(() => (window as unknown as { __fx: { stage: { setFlag(n: string, v: boolean): void } } }).__fx.stage.setFlag("freeze", true));
      await frames(h, 3);
      expect(view(await state(h), "a").mode).toBe("hold");
      await h.page.evaluate(() => {
        (document.getElementById("a") as HTMLElement).style.width = "900px";
      });
      await frames(h, 2);
      // The new box is 50..950 wide. A pixel in the grown part still shows the scene, not a blank.
      near(await px(h, 800, 300), [...RED, 255], 3);
      const a = view(await state(h), "a");
      expect(a.box?.w).toBe(900);
      expect(a.mode).toBe("hold");
    } finally {
      await h.close();
    }
  });

  it("a zero-size box keeps the scene's side targets", async () => {
    const h = await open();
    try {
      expect(view(await state(h), "a").side).toBe(1);
      await h.page.evaluate(() => {
        (document.getElementById("a") as HTMLElement).style.width = "0px";
      });
      await frames(h, 3);
      expect(view(await state(h), "a").target).toBeNull();
      await h.page.evaluate(() => {
        (document.getElementById("a") as HTMLElement).style.width = "600px";
      });
      await frames(h, 3);
      const fx = await h.page.evaluate(() => (window as unknown as { __fx: Fx }).__fx.log.sideDisposed);
      expect(fx).toEqual([]);
      expect(view(await state(h), "a").side).toBe(1);
      near(await px(h, 350, 300), [...RED, 255], 3);
    } finally {
      await h.close();
    }
  });

  it("the stage leaves renderer.autoClear at three's default for each scene", async () => {
    const h = await open();
    try {
      await frames(h, 8);
      const seen = await h.page.evaluate(() => (window as unknown as { __fx: Fx }).__fx.log.autoClear);
      expect(seen.length).toBeGreaterThanOrEqual(5);
      expect(seen[0]).toBe(true);
      expect(seen[4]).toBe(true);
    } finally {
      await h.close();
    }
  });

  it("zero-size placeholder draws nothing", async () => {
    const h = await open();
    try {
      await h.page.evaluate(() => {
        const el = document.createElement("div");
        el.id = "z";
        el.style.cssText = "position:absolute;left:800px;top:100px;width:0;height:400px";
        document.body.appendChild(el);
        (window as unknown as { __fx: Fx }).__fx.make(el, "z", "#ffffff");
      });
      await frames(h, 3);
      const s = await state(h);
      expect(view(s, "z").target).toBeNull();
      expect((await px(h, 800, 300))[3]).toBe(0);
      // Give it a width and it gets a target and draws.
      await h.page.evaluate(() => {
        (document.getElementById("z") as HTMLElement).style.width = "200px";
      });
      await frames(h, 3);
      expect(view(await state(h), "z").target).not.toBeNull();
      near(await px(h, 900, 300), [255, 255, 255, 255], 2);
    } finally {
      await h.close();
    }
  });

  it("removed placeholder disposes its view", async () => {
    const h = await open();
    try {
      expect((await state(h)).views.map((v) => v.id).sort()).toEqual(["a", "b"]);
      await h.page.evaluate(() => {
        (document.getElementById("b") as HTMLElement).remove();
      });
      await frames(h, 2);
      const s = await state(h);
      expect(s.views.map((v) => v.id)).toEqual(["a"]);
      near(await px(h, 350, 300), [...RED, 255], 3);
      expect(await h.page.evaluate(() => (window as unknown as { __fx: Fx }).__fx.log.disposed)).toContain("b");
    } finally {
      await h.close();
    }
  });

  it("no float buffers: the page still draws", async () => {
    const h = await open("&nofloat");
    try {
      const s = await state(h);
      expect(s.caps.float).toBe(false);
      expect(s.caps.samples).toBe(0);
      const p = await px(h, 350, 300);
      // The fixture colour #c04020, not the darker linear value: 8-bit targets store sRGB.
      near(p, [...RED, 255], 2);
      // Dark tones are what sRGB storage buys: 8-bit linear storage would round #080808 to 1/255
      // and re-encode it far from 8.
      await h.page.evaluate(() => {
        const el = document.createElement("div");
        el.style.cssText = "position:absolute;left:800px;top:100px;width:200px;height:200px";
        document.body.appendChild(el);
        (window as unknown as { __fx: Fx }).__fx.make(el, "dark", "#080808");
      });
      await frames(h, 3);
      const dark = await px(h, 900, 200);
      console.log("dark centre reads", JSON.stringify(dark));
      near(dark, [8, 8, 8, 255], 2);
      expect((await px(h, 400, 600))[3]).toBe(0);
    } finally {
      await h.close();
    }
  });

  it("context comes back", async () => {
    const h = await open();
    try {
      const before = await h.page.evaluate(() => (window as unknown as { __fx: Fx }).__fx.log.created.length);
      const out = await h.page.evaluate(
        () =>
          new Promise<{ firstDrawnFrame: number }>((resolve, reject) => {
            const w = window as unknown as { __stage: { state(): State }; __fx: Fx };
            const canvas = w.__fx.canvas;
            const gl = canvas.getContext("webgl2") as WebGL2RenderingContext;
            const ext = gl.getExtension("WEBGL_lose_context");
            if (!ext) {
              reject(new Error("WEBGL_lose_context is missing"));
              return;
            }
            // The browser allows restoreContext only after the lost event has finished dispatching.
            canvas.addEventListener("webglcontextlost", () => setTimeout(() => ext.restoreContext(), 0), { once: true }); // motion-kit:not-motion
            canvas.addEventListener(
              "webglcontextrestored",
              () => {
                let lastT = w.__stage.state().t;
                let frame = 0;
                const tick = (): void => {
                  const t = w.__stage.state().t;
                  if (t !== lastT) {
                    lastT = t;
                    frame++;
                    const a = w.__fx.px(350, 300);
                    const b = w.__fx.px(400, 900);
                    if ((a[3] ?? 0) === 255 && (b[3] ?? 0) === 255) {
                      resolve({ firstDrawnFrame: frame });
                      return;
                    }
                  }
                  if (frame > 10) resolve({ firstDrawnFrame: -1 });
                  else requestAnimationFrame(tick); // motion-kit:not-motion
                };
                requestAnimationFrame(tick); // motion-kit:not-motion
              },
              { once: true },
            );
            ext.loseContext();
          }),
      );
      expect(out.firstDrawnFrame).toBeGreaterThan(0);
      expect(out.firstDrawnFrame).toBeLessThanOrEqual(10);
      // Every scene instance was rebuilt: the old ones disposed, create called again.
      const log = await h.page.evaluate(() => (window as unknown as { __fx: Fx }).__fx.log);
      expect(log.created.length - before).toBe(2);
      expect(log.disposed.sort()).toEqual(["a", "b"]);
      // the loss signal: page code heard the loss, then the restore (onContext)
      expect(log.context).toEqual([true, false]);
      near(await px(h, 350, 300), [...RED, 255], 3);
      near(await px(h, 400, 900), [...BLUE, 255], 3);
    } finally {
      await h.close();
    }
  });

  it("failed scene leaves others running", async () => {
    const h = await open("&fail=b");
    try {
      await frames(h, 4);
      const errs = await h.page.evaluate(() => (window as unknown as { __fx: Fx }).__fx.errors);
      expect(errs.length).toBe(1);
      expect(errs[0]).toContain("b");
      // b's box shows the page background: alpha 0 in the buffer, the html colour in the screenshot.
      expect((await px(h, 400, 900))[3]).toBe(0);
      near(await shot(h, 400, 900), BG, 1);
      // a keeps drawing.
      near(await px(h, 350, 300), [...RED, 255], 3);
      const s = await state(h);
      expect(view(s, "b").target).toBeNull();
      expect(view(s, "a").target).not.toBeNull();
    } finally {
      await h.close();
    }
  });
});
