// The take's lens takes fewer samples when the stage's frames run slow (needs `pnpm build` and a graphics card: in software a frame of the take lasts
// longer than the 200 ms past which the stage reads it as a pause). take.ts hands the stage's `s.slow` to the lens in each of its draws.
import { describe, expect } from "vitest";
import { openPage } from "../../src/checks/harness.ts";
import { onCard, serveRepo } from "../../test/pages/rig.ts";
import { TAKE } from "./scene/take.ts";

const server = serveRepo();
/** A moment of the take, in seconds, for each draw: the room, one place seen through another's opening (the culvert's end), and one place alone. */
const MOMENTS = { room: 2, opening: 24, town: 12 };

describe("bar 02's lens under slow frames", () => {
  onCard("draws at the light level in every part of the take", async () => {
    // ?look=real: the same picture as with no ?look=, and no film, so the take plays live. ?live-sched: `s.slow` is always false under ?headless without it.
    const h = await openPage(`${server.url}/bars/02-letter/index.html?stage-test&headless&live-sched&look=real`, { viewport: { width: 640, height: 480 }, hardwareGl: true });
    try {
      await h.page.waitForFunction("window.__stage !== undefined && window.__stage.state().handoffs.length > 0 && window.__stage.state().pending.count === 0", undefined, { timeout: 60_000, polling: 100 });
      // Every frame misses its beat from here on: 30 ms of work in each, as the stage's own `s.slow` tests have.
      await h.page.evaluate(() => {
        const work = (): void => {
          const until = performance.now() + 30; // motion-kit:not-motion
          while (performance.now() < until) {
            // A slow frame, on purpose.
          }
          requestAnimationFrame(work); // motion-kit:not-motion
        };
        requestAnimationFrame(work); // motion-kit:not-motion
      });
      const seen: Record<string, unknown> = {};
      for (const [name, t] of Object.entries(MOMENTS)) {
        // Held there, the hand-off stays active, so the stage goes on drawing and its frames count as a move's.
        const from = await h.page.evaluate((p) => {
          const st = (window as unknown as { __stage: { handoff(id: string, p: number): boolean; frames(): number } }).__stage;
          if (!st.handoff("through", p)) throw new Error("the take has no hand-off to hold");
          return st.frames();
        }, t / TAKE);
        // A frame drawn at the new moment, with the stage slow: what its lens reported.
        const levels = await h.page.waitForFunction(
          (n) => {
            const st = (window as unknown as { __stage: { frames(): number; state(): { slow: boolean; views: { lens: { level: string }[] }[] } } }).__stage;
            const s = st.state();
            return st.frames() > n + 2 && s.slow ? s.views[0]!.lens.map((l) => l.level) : null;
          },
          from,
          { timeout: 30_000 },
        );
        seen[name] = await levels.jsonValue();
      }
      expect(seen).toEqual({ room: ["light"], opening: ["light"], town: ["light"] });
    } finally {
      await h.close();
    }
  }, 120_000);
});
