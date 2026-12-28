import { describe, expect, it } from "vitest";
import { createGpuTimer, type LensTime } from "../../src/stage/gpu-timer.ts";

type Query = { ns: number; ended: boolean; freed: boolean; context: number };

/** A WebGL context with a timer and nothing else, as strict as the real one: a second query while one runs is an error. `work` is drawing that takes `ms`. */
function card(o: { timer?: boolean; bits?: number; software?: boolean } = {}) {
  let running: Query | null = null;
  const all: Query[] = [];
  /** The work the card has not finished, ms: it lands in the time of a query that starts beside it. And the query that ended with no wait since: later work lands in it. */
  let loose = 0;
  let open: Query | null = null;
  const s = { calls: 0, errors: 0, ready: true, disjoint: false, gone: false, pack: null as object | null, context: 0 };
  const [MASK, PACK] = [7, 8];
  const ext = { TIME_ELAPSED_EXT: 1, QUERY_COUNTER_BITS_EXT: 2, GPU_DISJOINT_EXT: 3 };
  const api: Record<string, (...a: never[]) => unknown> = {
    getExtension: () => (o.timer === false || s.gone ? null : ext),
    getQuery: (_: number, what: number) => (what === ext.QUERY_COUNTER_BITS_EXT ? (o.bits ?? 64) : running),
    getParameter: (what?: number) => {
      if (s.gone) return null;
      if (what === PACK) return s.pack;
      if (what !== ext.GPU_DISJOINT_EXT) return what === MASK ? [true, false, true, true] : null;
      const was = s.disjoint;
      s.disjoint = false;
      return was;
    },
    createQuery: () => {
      const q = { ns: 0, ended: false, freed: false, context: s.context };
      all.push(q);
      return q;
    },
    beginQuery: (_: number, q: Query) => void (running ? s.errors++ : (running = q, (q.ns += loose * 1e6))),
    endQuery: () => {
      if (!running) s.errors++;
      else running.ended = true;
      open = running;
      running = null;
    },
    // Silent while the context is lost; an error for a query of the context before a restore.
    deleteQuery: (q: Query) => void (s.gone ? undefined : q.context === s.context ? (q.freed = true) : s.errors++),
    getQueryParameter: (q: Query, what: number) => {
      if (s.gone || q.freed || !q.ended) return null;
      return what === 5 ? s.ready : q.ns;
    },
    // Into an array it is an error with a pack buffer bound, and then waits for nothing.
    readPixels: () => void (s.pack ? s.errors++ : ((loose = 0), (open = null))),
    bindBuffer: (_: number, b: object | null) => void (s.pack = b),
    ...Object.fromEntries(["flush", "isEnabled", "enable", "disable", "colorMask", "clearBufferfv", "createFramebuffer", "bindFramebuffer", "createRenderbuffer", "bindRenderbuffer", "renderbufferStorage", "framebufferRenderbuffer", "deleteFramebuffer", "deleteRenderbuffer"].map((k) => [k, () => undefined])),
    isContextLost: () => s.gone,
  };
  const counted = Object.fromEntries(Object.entries(api).map(([k, f]) => [k, (...a: never[]) => (s.calls++, f(...a))]));
  const gl = { ...counted, CURRENT_QUERY: 4, QUERY_RESULT_AVAILABLE: 5, QUERY_RESULT: 6, COLOR_WRITEMASK: MASK, PIXEL_PACK_BUFFER_BINDING: PACK } as unknown as WebGL2RenderingContext;
  let frames = 0;
  /** What happens while `times` waits, frame by frame. A wait that never ends is a failure, not a hang. */
  const during: (() => void)[] = [];
  const timer = createGpuTimer(gl, o.software ?? false, async () => {
    if (++frames > 50) throw new Error("times() still waits after 50 frames");
    during.shift()?.();
  });
  return { s, timer, during, work: (ms: number) => () => {
    if (!running) loose += ms;
    const q = running ?? open;
    if (q) q.ns += ms * 1e6;
  }, left: () => all.filter((q) => !q.freed).length, made: () => all.length };
}

/** Times of the one view these runs are timed for. */
const of = (...ms: number[]): LensTime[] => ms.map((x) => ({ view: "v", ms: x }));

describe("gpu timer", () => {
  it("each time carries the view whose run it was, and a run inside another takes the outer one's", async () => {
    const c = card();
    c.timer.on(true);
    c.timer.timed("a", c.work(3));
    c.timer.timed("b", () => {
      c.work(1)();
      c.timer.timed("a", c.work(4));
    });
    expect(await c.timer.times()).toEqual([
      { view: "a", ms: 3 },
      { view: "b", ms: 5 },
    ]);
  });

  it("the work before a run is not in its time", async () => {
    const c = card();
    c.timer.on(true);
    c.work(20)();
    c.timer.timed("v", c.work(3));
    c.work(20)();
    c.timer.timed("v", c.work(4));
    expect(await c.timer.times()).toEqual(of(3, 4));
  });

  it("the work after a run is not in its time", async () => {
    const c = card();
    c.timer.on(true);
    c.timer.timed("v", c.work(3));
    c.work(20)();
    expect(await c.timer.times()).toEqual(of(3));
  });

  it("with a pack buffer bound it still waits for the card, and leaves the buffer bound", async () => {
    const c = card();
    const buffer = {};
    c.s.pack = buffer;
    c.timer.on(true);
    c.work(20)();
    c.timer.timed("v", c.work(3));
    c.work(20)();
    expect(await c.timer.times()).toEqual(of(3));
    expect(c.s.pack).toBe(buffer);
    expect(c.s.errors).toBe(0);
  });

  it("off, it runs the drawing and does not touch the context", async () => {
    const c = card();
    let ran = 0;
    c.timer.timed("v", () => void ran++);
    expect(ran).toBe(1);
    expect(c.s.calls).toBe(0);
  });

  it("gives each run its own time, in order, once, and frees the queries", async () => {
    const c = card();
    expect(c.timer.on(true)).toBe(true);
    c.timer.timed("v", c.work(3));
    c.timer.timed("v", c.work(1.5));
    c.s.ready = false;
    c.during.push(() => undefined, () => void (c.s.ready = true));
    expect(await c.timer.times()).toEqual(of(3, 1.5));
    expect(c.left()).toBe(0);
    expect(await c.timer.times()).toEqual([]);
    expect(c.s.errors).toBe(0);
  });

  it("a run inside another is part of the outer one's time", async () => {
    const c = card();
    c.timer.on(true);
    c.timer.timed("v", () => {
      c.work(2)();
      c.timer.timed("v", c.work(4));
      c.work(1)();
    });
    expect(c.s.errors).toBe(0);
    expect(await c.timer.times()).toEqual(of(7));
  });

  it("a run that throws ends its query, gives no time, and the next run is timed", async () => {
    const c = card();
    c.timer.on(true);
    expect(() =>
      c.timer.timed("v", () => {
        c.work(9)();
        throw new Error("no such layer");
      }),
    ).toThrow("no such layer");
    c.timer.timed("v", c.work(2));
    expect(c.s.errors).toBe(0);
    expect(await c.timer.times()).toEqual(of(2));
    expect(c.left()).toBe(0);
  });

  it("drops the runs the driver marks, and those alone", async () => {
    const c = card();
    // A mark from before the timing went on says nothing of these runs.
    c.s.disjoint = true;
    c.timer.on(true);
    c.timer.timed("v", c.work(1));
    expect(await c.timer.times()).toEqual(of(1));
    c.timer.timed("v", c.work(2));
    c.s.disjoint = true;
    expect(await c.timer.times()).toEqual([]);
    expect(c.left()).toBe(0);
    c.timer.timed("v", c.work(3));
    expect(await c.timer.times()).toEqual(of(3));
  });

  it("a mark read by one call drops the marked runs of another", async () => {
    const c = card();
    c.timer.on(true);
    c.timer.timed("v", c.work(1));
    c.s.ready = false;
    let second: Promise<LensTime[]> | undefined;
    c.during.push(() => {
      c.timer.timed("v", c.work(2));
      c.s.disjoint = true;
      c.s.ready = true;
      second = c.timer.times();
    });
    expect(await c.timer.times()).toEqual([]);
    expect(await second).toEqual([]);
  });

  it("a context lost while it waits ends the wait, and the restored one is timed", async () => {
    // The loss is seen while it lasts, or, when it is over before the next look, only by the stage's own word.
    for (const seen of [true, false]) {
      const c = card();
      c.timer.on(true);
      c.timer.timed("v", c.work(1));
      c.s.ready = false;
      c.during.push(() => {
        c.s.gone = seen;
        if (!seen) c.timer.lost();
      });
      expect(await c.timer.times(), `seen: ${seen}`).toEqual([]);
      if (seen) c.timer.lost();
      Object.assign(c.s, { gone: false, ready: true });
      c.timer.timed("v", c.work(2));
      expect(await c.timer.times(), `seen: ${seen}`).toEqual(of(2));
    }
  });

  it("a context lost inside a run is no error of the run, and gives no time", async () => {
    const c = card();
    c.timer.on(true);
    expect(() => c.timer.timed("v", () => void (c.s.gone = true))).not.toThrow();
    expect(await c.timer.times()).toEqual([]);
  });

  it("after a restore it leaves the queries of the lost context alone", async () => {
    const c = card();
    c.timer.on(true);
    c.timer.timed("v", c.work(1));
    c.s.ready = false;
    // Lost and restored between two looks.
    c.during.push(() => {
      c.timer.lost();
      c.s.context++;
    });
    expect(await c.timer.times()).toEqual([]);
    expect(c.s.errors).toBe(0);
  });

  it("a mark read when the timing goes on drops the runs a call still waits for", async () => {
    const c = card();
    c.timer.on(true);
    c.timer.timed("v", c.work(1));
    c.s.ready = false;
    c.during.push(() => {
      c.s.disjoint = true;
      c.timer.on(false);
      c.timer.on(true);
      c.s.ready = true;
    });
    expect(await c.timer.times()).toEqual([]);
    expect(c.left()).toBe(0);
  });

  it("switched off, it frees what nobody read", async () => {
    const c = card();
    c.timer.on(true);
    c.timer.timed("v", c.work(1));
    expect(c.timer.on(false)).toBe(true);
    expect(c.left()).toBe(0);
    c.timer.timed("v", c.work(2));
    expect(c.made()).toBe(1);
    expect(await c.timer.times()).toEqual([]);
  });

  it.each([["no timer", { timer: false }], ["a timer of 0 bits", { bits: 0 }], ["software drawing", { software: true }]])("with %s it says so, and still runs the drawing", async (_, o) => {
    const c = card(o);
    expect(c.timer.on(true)).toBe(false);
    let ran = 0;
    c.timer.timed("v", () => void ran++);
    expect(ran).toBe(1);
    expect(c.made()).toBe(0);
    expect(await c.timer.times()).toEqual([]);
  });
});
