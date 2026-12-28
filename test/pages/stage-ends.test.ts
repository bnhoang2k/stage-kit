// How things end and start again: a film, a view, a warm-up, a seek, a still, a page change in the last frame, a lost graphics context.
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeBrowser, openPage } from "../../src/checks/harness.ts";
import type { PageHandle } from "../../src/checks/harness.ts";
import { serve } from "../../src/checks/serve.ts";
import { createRandom, seedOf } from "../../src/stage/random.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
let server: Awaited<ReturnType<typeof serve>>;

beforeAll(async () => {
  server = await serve(ROOT);
});
afterAll(async () => {
  await closeBrowser();
  await server.close();
});

type Line = { what: "create" | "update" | "warm" | "render" | "moment" | "reset"; scene: string; n: number };
type View = { id: string; p: number[]; warm: string; moments: string; cut: { opacity: number } | null };
type State = { t: number; asleep: boolean; views: View[]; lateBuilds: unknown[]; handoffs: { id: string; p: number; active: boolean; running: boolean }[] };

/** Names the renderer as a graphics card: under software drawing, which is all a test machine has, the stage draws no moment ahead of a first picture. */
const AS_CARD = `for (const P of [WebGL2RenderingContext.prototype]) { const real = P.getParameter; P.getParameter = function (p) { return p === 0x9246 || p === 0x1f01 ? "a graphics card" : real.call(this, p); }; }`;

async function run<T>(query: string, fn: (h: PageHandle) => Promise<T>, init: string[] = []): Promise<T> {
  const h = await openPage(`${server.url}/test/pages/fixtures/ends.html?${query}`, { viewport: { width: 480, height: 800 }, initScripts: init });
  try {
    await h.page.waitForFunction("window.__fx !== undefined", undefined, { timeout: 15_000, polling: 25 });
    return await fn(h);
  } finally {
    await h.close();
  }
}
const lines = (h: PageHandle): Promise<Line[]> => h.page.evaluate("window.__fx.log");
const state = (h: PageHandle): Promise<State> => h.stage<State>("state");
const until = (h: PageHandle, expr: string): Promise<unknown> => h.page.waitForFunction(expr, undefined, { timeout: 30_000, polling: 25 });
const scroll = (h: PageHandle, y: number): Promise<void> => h.page.evaluate((top) => scrollTo({ top, behavior: "instant" }), y);
/** Waits for `n` frames of the display, which come also when the stage runs none. */
const shown = (h: PageHandle, n: number): Promise<void> => h.page.evaluate(`(async () => { for (let i = 0; i < ${n}; i++) await new Promise((r) => requestAnimationFrame(r)); })()`);
/** The view's own target, before the finishing pass: a hash of every byte. */
const picture = (h: PageHandle, id = "a"): Promise<string> =>
  h.page.evaluate((view) => {
    const t = (window as unknown as { __stage: { target(id: string): { data: Float32Array } | null } }).__stage.target(view);
    if (!t) return "none";
    let x = 0x811c9dc5;
    for (const b of new Uint8Array(t.data.buffer, t.data.byteOffset, t.data.byteLength)) x = Math.imul(x ^ b, 0x01000193);
    return (x >>> 0).toString(16);
  }, id);
/** Loses the graphics context, waits `ms`, and with `back` brings it back. The way back is kept in `__ext`: a lost context hands out no extension. */
const lose = (h: PageHandle, ms: number, back = true): Promise<void> =>
  h.page.evaluate(
    async ([wait, restore]) => {
      const canvas = (window as unknown as { __fx: { stage: { renderer: { domElement: HTMLCanvasElement } } } }).__fx.stage.renderer.domElement;
      const ext = canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context");
      if (!ext) throw new Error("WEBGL_lose_context is missing");
      (window as unknown as { __ext: WEBGL_lose_context }).__ext = ext;
      const heard = (name: string): Promise<void> => new Promise((r) => canvas.addEventListener(name, () => r(), { once: true }));
      const gone = heard("webglcontextlost");
      ext.loseContext();
      await gone;
      await new Promise((r) => setTimeout(r, wait as number)); // motion-kit:not-motion
      if (!restore) return;
      const again = heard("webglcontextrestored");
      ext.restoreContext();
      await again;
    },
    [ms, back] as const,
  );

describe("a film", () => {
  for (const [name, query] of [["with WebGL2", ""], ["with no WebGL2", "nofilm"]] as const) {
    it(`a second film plays once the first is disposed, ${name}`, async () => {
      await run(query, async (h) => {
        const said = await h.page.evaluate(async () => {
          const fx = (window as unknown as { __fx: { stage: { film(el: Element, o: unknown): { state(): string; dispose(): void } }; el: Element; filmOf(): Promise<unknown>; second?: unknown } }).__fx;
          const opts = await fx.filmOf();
          fx.stage.film(fx.el, opts).dispose();
          const second = fx.stage.film(fx.el, opts);
          fx.second = second;
          return second.state();
        });
        expect(said).toBe("video");
        // It plays: with WebGL2 the live scene takes over from it, without it the video's own time moves.
        await until(h, query === "" ? "window.__fx.second.state() === 'live'" : "(window.__fx.el.querySelector('video')?.currentTime ?? 0) > 0.1");
        expect(await h.page.evaluate("window.__fx.el.querySelectorAll('video').length")).toBe(1);
      });
    });
  }
});

describe("a scene back at its start", () => {
  /** What the scene drew from its random stream last: in `create`, and in the first update after it (or after a reset). */
  const drew = (l: Line[], what: "create" | "update"): number | undefined => l.filter((x) => x.scene === "a" && x.what === what).at(-1)?.n;

  it("draws the same numbers live, after a warm-up, after its moments, after a seek and after a lost context", async () => {
    const seen: Record<string, { create: number | undefined; update: number | undefined }> = {};
    const read = async (h: PageHandle): Promise<{ create: number | undefined; update: number | undefined }> => {
      const l = await lines(h);
      return { create: drew(l, "create"), update: drew(l, "update") };
    };
    const updated = "window.__fx.log.some((l) => l.what === 'update')";
    await run("stage-test&headless", async (h) => {
      await until(h, updated);
      seen["live"] = await read(h);
      await h.stage("seek", 200);
      seen["seek"] = await read(h);
      await h.stage("seekScene", "a", 0, 0.1);
      seen["still"] = await read(h);
    });
    await run("stage-test&headless", async (h) => {
      await until(h, updated);
      await lose(h, 50);
      await until(h, "(() => { const l = window.__fx.log.map((x) => x.what); return l.lastIndexOf('update') > l.lastIndexOf('create') && l.filter((x) => x === 'create').length === 2; })()");
      seen["lost context"] = await read(h);
    });
    await run("stage-test&headless&live-sched&far", async (h) => {
      await until(h, "window.__stage.state().views[0].warm === 'done'");
      expect((await lines(h)).filter((l) => l.what === "warm").length, "the warm-up drew").toBeGreaterThan(0);
      await scroll(h, 1000);
      await until(h, updated);
      seen["warm-up"] = await read(h);
    });
    await run(
      "stage-test&moments=1",
      async (h) => {
        await until(h, updated);
        expect((await lines(h)).filter((l) => l.what === "moment")).toHaveLength(1);
        seen["moments"] = await read(h);
      },
      [AS_CARD],
    );
    expect(seen["live"]!.update).toBeTypeOf("number");
    expect(seen).toEqual(Object.fromEntries(Object.keys(seen).map((way) => [way, seen["live"]])));
  });

  it("draws the same numbers when a side of its hand-off draws one in `reset`", async () => {
    await run("stage-test&headless&handoff=60&dice", async (h) => {
      const first = "window.__fx.log.find((l) => l.what === 'update')";
      await until(h, first);
      const live = await h.page.evaluate<Line>(first);
      await h.stage("seek", 100);
      const l = await lines(h);
      const back = l.findLastIndex((x) => x.what === "reset");
      expect(l.slice(back).find((x) => x.what === "update")).toEqual(live);
    });
  });

  it("a seek while an async create runs leaves the numbers that create draws alone", async () => {
    const created = async (seek: boolean): Promise<number[]> =>
      run("stage-test&headless&async", async (h) => {
        if (seek) await h.stage("seek", 100);
        await until(h, "window.__fx.log.filter((l) => l.what === 'create').length === 2");
        return (await lines(h)).filter((l) => l.what === "create").map((l) => l.n);
      });
    const calm = await created(false);
    expect(calm[0]).not.toBe(calm[1]);
    expect(await created(true)).toEqual(calm);
  });

  it("seekScene draws one picture for one beat and time, however long the page ran before", async () => {
    const after = async (ms: number): Promise<string> =>
      run("stage-test&headless", async (h) => {
        await until(h, "window.__fx.log.some((l) => l.what === 'render')");
        await h.page.waitForTimeout(ms);
        await h.stage("seekScene", "a", 0, 0.25);
        return picture(h);
      });
    const early = await after(100);
    expect(early).not.toBe("none");
    expect(await after(1300)).toBe(early);
  });
});

describe("the last frame before sleep", () => {
  it("a page change that commit makes in it is still drawn", async () => {
    await run("stage-test&headless&still&player=0.5&late", async (h) => {
      await until(h, "window.__stage.state().asleep");
      expect(await h.page.evaluate("getComputedStyle(window.__fx.el).opacity"), "the page").toBe("0.5");
      expect((await state(h)).views[0]?.cut?.opacity, "the picture").toBe(0.5);
    });
  });
});

describe("a still taken while a seek waits", () => {
  for (const [name, query, still] of [
    ["a scene's", "stage-test&headless", ["seekScene", "a", 0, 0.1]],
    ["a hand-off's", "stage-test&headless&handoff", ["handoffStill", "cut", 0.25, false, null]],
  ] as const) {
    it(`${name} still stays when the work the seek waited on settles`, async () => {
      await run(query, async (h) => {
        await until(h, "window.__fx.log.some((l) => l.what === 'render')");
        await h.page.evaluate("(window.__fx.wait(), void (window.__seek1 = window.__stage.seek(1000)))");
        await h.stage(still[0], ...still.slice(1));
        const want = { picture: await picture(h), p: (await state(h)).views[0]?.p, handoffs: (await state(h)).handoffs };
        await h.page.evaluate("(window.__fx.free(), window.__seek1)");
        await shown(h, 3);
        expect({ picture: await picture(h), p: (await state(h)).views[0]?.p, handoffs: (await state(h)).handoffs }).toEqual(want);
      });
    });
  }
});

describe("a disposed view", () => {
  it("gives the cursor and the pointer back to the page", async () => {
    await run("stage-test&headless", async (h) => {
      await until(h, "window.__fx.log.some((l) => l.what === 'render')");
      await h.page.evaluate("window.__fx.el.addEventListener('pointerdown', (e) => (window.__id = e.pointerId))");
      await h.page.mouse.move(60, 60);
      await h.page.mouse.down();
      const held = "({ cursor: window.__fx.el.style.cursor, captured: window.__fx.el.hasPointerCapture(window.__id) })";
      expect(await h.page.evaluate(held)).toEqual({ cursor: "grabbing", captured: true });
      await h.page.evaluate("window.__fx.a.dispose()");
      expect(await h.page.evaluate(held)).toEqual({ cursor: "", captured: false });
    });
  });

  it("leaves a cursor the page itself put on the element", async () => {
    await run("stage-test&headless", async (h) => {
      await until(h, "window.__fx.log.some((l) => l.what === 'render')");
      await h.page.evaluate("((window.__fx.el.style.cursor = 'help'), window.__fx.a.dispose())");
      expect(await h.page.evaluate("window.__fx.el.style.cursor")).toBe("help");
    });
  });

  it("leaves no beat times: a view made again under its id starts its own", async () => {
    // Under ?seek the clock moves by seeks alone, so the page stands at exactly 1 s when the view is made again.
    await run("stage-test&headless&seek", async (h) => {
      type Events = Record<string, number>;
      const events = (): Promise<Events> => h.page.evaluate("window.__state().events");
      await h.page.evaluate("window.__seek(1000)");
      expect(await events()).toEqual({ "a.only": 0 });
      await h.page.evaluate("window.__fx.a.dispose()");
      expect(await events(), "a view that is gone").toEqual({});
      await h.page.evaluate("void window.__fx.view()");
      const again = await events();
      expect(Object.keys(again)).toEqual(["a.only"]);
      expect(again["a.only"]).toBeCloseTo(1000, 6);
    });
  });
});

describe("a warm-up cut short", () => {
  it("the moments it did not reach are drawn before the first picture, and nothing is built in play", async () => {
    await run(
      "stage-test&far&moments=4&dash",
      async (h) => {
        // One draw a frame: the beat's two, then the moments. The view comes in after the first of them.
        await until(h, "window.__fx.log.some((l) => l.what === 'render' && window.__stage.state().views[0].p[0] > 0)");
        await h.page.evaluate("window.__fx.show(4)");
        await shown(h, 4);
        const l = await lines(h);
        const first = l.findIndex((x) => x.what === "update");
        expect(l.slice(0, first).filter((x) => x.what === "moment").map((x) => x.n), "each moment once, before the first live update").toEqual([0, 1, 2, 3]);
        expect(l.slice(first).filter((x) => x.what === "moment")).toEqual([]);
        const s = await state(h);
        expect(s.views[0]?.moments).toBe("settled");
        expect(s.lateBuilds).toEqual([]);
      },
      [AS_CARD],
    );
  });

  it("a seek ends it first: a scene that a hand-off shows in the seeked picture is not put back to its start a frame later", async () => {
    // View "a" is off the window and warms for 200 frames. Its scene is the start of the hand-off in view "b", which the window shows.
    await run("stage-test&headless&live-sched&far&beats=100", async (h) => {
      await until(h, "window.__fx.log.some((l) => l.what === 'warm')");
      await h.page.evaluate("window.__fx.outOfA()");
      await until(h, "window.__fx.log.some((l) => l.scene === 'to' && l.what === 'render')");
      expect((await state(h)).views.find((v) => v.id === "a")?.warm).toBe("running");
      // Read in the task of the seek: the fault comes one frame of the display later.
      await h.page.evaluate("(window.__stage.seek(200), void (window.__n = window.__fx.log.length))");
      await shown(h, 5);
      const [l, n] = [await lines(h), await h.page.evaluate<number>("window.__n")];
      expect(l.slice(0, n).filter((x) => x.scene === "a").at(-1)?.what, "the seek drew the scene").toBe("render");
      expect(l.slice(n)).toEqual([]);
    });
  });

  it.each([
    ["the view's own", "a"],
    ["one a later hand-off brought in, whose moments were never drawn", "x"],
  ])("a hand-off out of a scene another view shows draws no moment of it and does not put it back: %s", async (_which, scene) => {
    await run(
      "stage-test&moments=1",
      async (h) => {
        await until(h, "window.__fx.log.filter((l) => l.what === 'render').length > 3");
        if (scene === "x") await h.page.evaluate("window.__fx.intoX()");
        await until(h, `window.__fx.log.filter((l) => l.scene === '${scene}' && l.what === 'render').length > 3`);
        const n = (await lines(h)).length;
        await h.page.evaluate("window.__fx.outOfA()");
        await until(h, "window.__fx.log.some((l) => l.scene === 'to' && l.what === 'render')");
        const since = (await lines(h)).slice(n).filter((x) => x.scene === scene).map((x) => x.what);
        expect(since).toContain("render");
        expect(since).not.toContain("moment");
        expect(since).not.toContain("reset");
      },
      [AS_CARD],
    );
  });
});

describe("a hand-off that waits below the window", () => {
  it.each(["", "&arriving"])("lets the page sleep%s", async (query) => {
    await run(`stage-test&headless&live-sched&still&far&handoff=1${query}`, async (h) => {
      await until(h, "window.__stage.state().asleep");
      expect((await state(h)).handoffs[0]).toMatchObject({ p: 0, active: true });
    });
  });
});

describe("a second seek", () => {
  it("steps a view let go from a hold in the same frame step as the first, so its binding reads the same", async () => {
    await run("stage-test&headless&held", async (h) => {
      const go = [{ t: 0.1, kind: "flag", name: "go", v: true }];
      await h.stage("input", go);
      const read = async (): Promise<string> => {
        // The step that starts at 0.1 s is the one that lets the view go; the seek ends with it.
        await h.stage("seek", 100 + 1000 / 60);
        return h.page.evaluate("getComputedStyle(document.getElementById('cap')).opacity");
      };
      const first = await read();
      const second = await read();
      expect(second).toBe(first);
      expect(Number(first)).toBeGreaterThan(0);
    });
  });
});

describe("a hand-off and a lost graphics context", () => {
  const restore = (h: PageHandle): Promise<void> => h.page.evaluate("window.__ext.restoreContext()");

  it("waits while the context is lost, says so, and goes on from where it stood", async () => {
    await run("stage-test&headless&handoff=60", async (h) => {
      const now = async () => (await state(h)).handoffs[0]!;
      await until(h, "window.__stage.state().handoffs[0].p > 0");
      expect(await now()).toMatchObject({ active: true, running: true });
      await lose(h, 0, false);
      await shown(h, 3);
      const before = await now();
      await h.page.waitForTimeout(300);
      expect(before, "it has not ended, and it does not move").toMatchObject({ active: true, running: false });
      expect((await now()).p).toBe(before.p);
      await restore(h);
      await until(h, "window.__stage.state().handoffs[0].running");
      // A frame moves the clock 0.05 s at most: far less of the 60 s than the time it was lost.
      expect((await now()).p - before.p).toBeLessThan(0.25 / 60);
    });
  });

  it("its scenes draw their next numbers after the context came back, not their first ones again", async () => {
    await run("stage-test&headless&handoff=60&swarm", async (h) => {
      const updates = "window.__fx.log.filter((l) => l.what === 'update').length";
      await until(h, `${updates} >= 6`);
      await lose(h, 50);
      const had = await h.page.evaluate<number>(updates);
      await until(h, `${updates} >= ${had + 6}`);
      const l = await lines(h);
      expect(l.filter((x) => x.what === "create"), "the scene is the one it was").toHaveLength(1);
      const stream = createRandom(seedOf("a"));
      const got = l.filter((x) => x.what === "update").map((x) => x.n);
      expect(got).toEqual(got.map(() => stream()));
    });
  });

  it.each<[string, string, number, number]>([
    ["in the window, with a moment of its own", "stage-test&handoff=60&swarm&moments=1", 0, 0],
    ["scrolled away, its entry declared", "stage-test&handoff=60&swarm&far&arriving", 1000, 0],
  ])("a scene in the middle of its play goes on from where it stood: %s", async (_where, query, at, away) => {
    await run(
      query,
      async (h) => {
        const updates = "window.__fx.log.filter((l) => l.what === 'update').length";
        await until(h, "window.__stage.state().views[0].warm === 'done' || window.__stage.state().views[0].drawn");
        await scroll(h, at);
        await until(h, `${updates} >= 6`);
        await scroll(h, away);
        await shown(h, 3);
        await lose(h, 50);
        const n = await h.page.evaluate<number>("window.__fx.log.length");
        // Long enough for a warm-up to run and end.
        await shown(h, 40);
        await scroll(h, at);
        const had = await h.page.evaluate<number>(updates);
        await until(h, `${updates} >= ${had + 6}`);
        const l = await lines(h);
        expect(l.slice(n).filter((x) => x.what !== "update" && x.what !== "render")).toEqual([]);
        const stream = createRandom(seedOf("a"));
        const got = l.filter((x) => x.what === "update").map((x) => x.n);
        expect(got).toEqual(got.map(() => stream()));
      },
      [AS_CARD],
    );
  });

  it("every clock of the page waits with it, so a seek to the time it shows then gives the same", async () => {
    await run("stage-test&headless&player=20&beats=1", async (h) => {
      const now = (): Promise<{ t: number; view: number; player: number }> =>
        h.page.evaluate("(() => { const s = window.__stage.state(); return { t: s.t, view: s.views[0].p[0] * 100, player: Number(document.getElementById('cap').style.opacity) * 20 }; })()");
      await until(h, "window.__fx.log.filter((l) => l.what === 'render').length >= 6");
      await lose(h, 0, false);
      const before = await now();
      await h.page.waitForTimeout(400);
      expect(await now()).toEqual(before);
      await restore(h);
      await until(h, `window.__stage.state().t > ${before.t}`);
      const live = await now();
      await h.stage("seek", live.t * 1000);
      const sought = await now();
      expect(sought.view).toBeCloseTo(live.view, 1);
      expect(sought.player).toBeCloseTo(live.player, 1);
    });
  });

  it("a film that goes off after the context was lost behind its video leaves the scene its moments", async () => {
    await run(
      "moments=1&handoff=60",
      async (h) => {
        // The view draws 600 moments behind the video, one a frame: the video shows all the while.
        await h.page.evaluate("(async () => void (window.__film = window.__fx.stage.film(window.__fx.el, await window.__fx.filmOf(Array.from({ length: 600 }, (_, i) => i / 100)))))()");
        const n = await h.page.evaluate<number>("window.__fx.log.length");
        await until(h, `window.__fx.log.slice(${n}).filter((l) => l.what === 'render').length > 3`);
        expect(await h.page.evaluate("window.__film.state()")).toBe("video");
        await lose(h, 50);
        const back = await h.page.evaluate<number>("(window.__film.dispose(), window.__fx.log.length)");
        await until(h, `window.__fx.log.slice(${back}).filter((l) => l.what === 'update').length > 3`);
        const l = (await lines(h)).slice(back).map((x) => x.what);
        expect(l.indexOf("moment"), "the moment is drawn").toBeGreaterThanOrEqual(0);
        expect(l.indexOf("moment"), "before the first update").toBeLessThan(l.indexOf("update"));
      },
      [AS_CARD],
    );
  });

  it("a scene it keeps goes back to its start when the loss cuts its warm-up short", async () => {
    await run("stage-test&headless&live-sched&far&beats=60", async (h) => {
      // View "b" shows the scene of "a" in a hand-off of its own, and is too far away to begin.
      await h.page.evaluate("(document.getElementById('b').style.top = '5000px', window.__fx.outOfA())");
      await until(h, "window.__fx.log.filter((l) => l.scene === 'a' && l.what === 'warm').length > 3");
      await lose(h, 0, false);
      await scroll(h, 1000);
      await restore(h);
      await until(h, "window.__fx.log.some((l) => l.scene === 'a' && l.what === 'update')");
      const l = (await lines(h)).filter((x) => x.scene === "a").map((x) => x.what);
      expect(l.filter((x) => x === "create"), "the scene is the one it was").toHaveLength(1);
      expect(l.filter((x) => x === "warm").length, "the warm-up was cut: it has 120 draws").toBeLessThan(120);
      expect(l.slice(l.lastIndexOf("warm"), l.indexOf("update"))).toContain("reset");
    });
  });
});

describe("the flag `reduced`", () => {
  it("is the stage's own: a page that sets it is told so, and nothing changes", async () => {
    await run("stage-test&headless", async (h) => {
      const said = await h.page.evaluate("(() => { try { window.__fx.stage.setFlag('reduced', true); return 'taken'; } catch (e) { return String(e); } })()");
      expect(said).toContain("reduced");
      expect(said).not.toBe("taken");
      expect((await h.stage<{ scheduler: { flags: Record<string, boolean> } }>("state")).scheduler.flags["reduced"] ?? false).toBe(false);
    });
  });
});
