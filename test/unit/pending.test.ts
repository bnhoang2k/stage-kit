// The pending barrier's hang guard: work that never settles is dropped after `limitFrames` held frames, so a replay goes on and says so.
import { afterEach, describe, expect, it, vi } from "vitest";
import { createPending } from "../../src/stage/pending.ts";

const never = new Promise<void>(() => undefined);

/** Frames in the test's hand: `next` runs the callbacks asked for so far, and lets the promises they settle run. */
function frames(): { frame(cb: () => void): void; next(): Promise<void>; asked(): number } {
  let queue: (() => void)[] = [];
  return {
    frame: (cb) => void queue.push(cb),
    async next() {
      const run = queue;
      queue = [];
      for (const cb of run) cb();
      await new Promise((r) => setTimeout(r));
    },
    asked: () => queue.length,
  };
}

afterEach(() => vi.restoreAllMocks());

describe("work that never settles", () => {
  it("is dropped on the last frame of the limit and not before: logged once, listed as late, and the drain resolves two frames on", async () => {
    const said = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const f = frames();
    const p = createPending({ frame: f.frame, limitFrames: 3 });
    p.add(never, "the engine");
    let done = false;
    void p.drain()!.then(() => (done = true));

    for (let k = 1; k <= 2; k++) await f.next();
    expect({ count: p.count(), labels: p.labels(), late: p.late(), said: said.mock.calls }).toEqual({ count: 1, labels: ["the engine"], late: [], said: [] });

    await f.next();
    expect({ count: p.count(), labels: p.labels(), late: p.late(), done }).toEqual({ count: 0, labels: [], late: ["the engine"], done: false });
    expect(said.mock.calls).toEqual([['stage-kit: pending work "the engine" did not settle in 3 held frames; a replay goes on without it']]);

    // The drop is the first clear frame; the drain wants two, and then asks for no more.
    await f.next();
    expect({ done, asked: f.asked() }).toEqual({ done: true, asked: 0 });
    expect(p.drain(), "nothing holds the next replay").toBeNull();
    expect(said).toHaveBeenCalledTimes(1);
  });

  it("does not take work that settles, or work registered later, with it", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const f = frames();
    const p = createPending({ frame: f.frame, limitFrames: 3 });
    p.add(never, "stuck");
    p.add(Promise.reject(new Error("no engine")), "failed");
    void p.drain();
    await f.next();
    expect(p.labels(), "a work that fails has settled too").toEqual(["stuck"]);
    p.add(never, "second");
    await f.next();
    await f.next();
    // "stuck" has had its three frames and "second" two of them.
    expect({ labels: p.labels(), late: p.late() }).toEqual({ labels: ["second"], late: ["stuck"] });
    await f.next();
    expect({ labels: p.labels(), late: p.late() }).toEqual({ labels: [], late: ["stuck", "second"] });
  });
});
