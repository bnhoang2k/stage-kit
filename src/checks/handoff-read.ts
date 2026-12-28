import type { PageHandle } from "./harness.js";
import type { Diff, GateCtx, GateState } from "./check.js";
import { oncePerRun } from "./check.js";
import type { GateWindow, Picture } from "./page-driver.js";
import { openAtView, pictured, unpictured } from "./view-page.js";

/** One still of a hand-off: held at progress `p` (a reverse run at its own progress `p`), with side 0 (A) or 1 (B) copied through, or its own render (null). */
type Still = { p: number; reverse: boolean; solo: 0 | 1 | null };

/**
 * Draws hand-off `id` as `a`, then as `b`, and returns the largest difference between the two pictures of the view's target and where it is.
 * The target is read before the finishing pass, so no grain or dither lies between two equal pictures. It runs in the page, so the pictures never cross to the gate.
 * The caller scrolls the view into the window first (`openAtView`): the first still stops the stage's live loop, so a frame wait after it would never end.
 */
async function compareStills(ctx: GateCtx, h: PageHandle, id: string, at: string, a: Still, b: Still): Promise<Diff> {
  const { looks, d } = await h.page.evaluate(
    ({ id, at, a, b }) => {
      const { __stage: stage, __gate: gate } = window as unknown as GateWindow;
      const there = (): boolean => stage.state().handoffs.some((x) => x.id === id);
      const take = (s: Still): Picture => {
        // A hand-off that throws as it draws the still is dropped, and the view's own scene would be compared with itself.
        if (!stage.handoffStill(id, s.p, s.reverse, s.solo) || !there()) throw new Error(`the page has no hand-off "${id}" at p = ${s.p}`);
        const r = stage.target(at);
        if (!r) throw new Error(`view "${at}" has no target to read`);
        return r;
      };
      const x = take(a);
      const y = take(b);
      return { looks: [gate.look(x), gate.look(y)] as const, d: gate.compare(x, y) };
    },
    { id, at, a, b },
  );
  ctx.pictures.note(at, "hand-off", `at p = ${a.p} of hand-off "${id}"`, looks[0]);
  ctx.pictures.note(at, "hand-off", `at p = ${b.p} of hand-off "${id}"`, looks[1]);
  return d;
}

/** src: `test/pages/handoff.test.ts` `reverse-mirror` (0.3 and 0.7). Not 0.5: there a reverse and a forward run are the same picture with no mirror at all. */
const MIRROR = [0.3, 0.7] as const;

/** What one hand-off's stills showed, for the checks asked. A still that threw is `threw`, for the check it was drawn for to report. */
type HandoffRead = {
  id: string;
  /** The view that shows it. */
  at: string;
  /** Why it was not read: its view was not drawn, or a later hand-off had taken its place when its page was opened again. */
  missed?: string;
  /** At p = 0 and 1, the hand-off's own render against the side alone. */
  ends: { p: 0 | 1; side: "A" | "B"; d: Diff }[] | { threw: unknown };
  /** The forward pictures at 0.3 and 0.7 against each other, then each reversed at `p` against forward at 1 - p. */
  mirror: { apart: Diff; pairs: { p: number; d: Diff }[] } | { threw: unknown };
};

/** Why a check of hand-offs had nothing to test. */
export const NO_HANDOFF = "no hand-off exists at load or on the walk";

const caught = <T>(work: Promise<T>): Promise<T | { threw: unknown }> => work.catch((threw: unknown) => ({ threw }));

/**
 * What `endpoint-identity` and `reverse-mirror` judge, read once for the two: every hand-off of a wanted view (`GateCtx.listed`: at load, on the walk,
 * or made by an input of the log), each on one page of its own, with its view in the window.
 */
export const handoffReads = oncePerRun(async (ctx: GateCtx): Promise<HandoffRead[]> => {
  const out: HandoffRead[] = [];
  const { views, handoffs: runs } = await ctx.listed();
  for (const { id, at, y, fed } of runs) {
    if (!ctx.wants(at)) continue;
    // With a log, a view may be listed long before an input opens it: until then it is held, and its hand-off with it.
    const { h, view } = await openAtView(ctx, at, { y, fed: Math.max(fed, views.find((o) => o.view.id === at)?.active ?? 0) });
    try {
      const still = (p: number, reverse = false, solo: Still["solo"] = null): Still => ({ p, reverse, solo });
      const { handoffs } = await h.stage<GateState>("state");
      const r: HandoffRead = { id, at, ends: [], mirror: { threw: new Error("not asked") } };
      out.push(r);
      if (!pictured(view)) {
        r.missed = unpictured(at, view?.mode);
        continue;
      }
      if (!handoffs.some((x) => x.id === id && x.at === at) && handoffs.some((x) => x.at === at)) {
        r.missed = `a later hand-off of view "${at}" had taken its place`;
        continue;
      }
      if (ctx.asks("endpoint-identity")) {
        r.ends = await caught(
          (async () => [
            { p: 0 as const, side: "A" as const, d: await compareStills(ctx, h, id, at, still(0), still(0, false, 0)) },
            { p: 1 as const, side: "B" as const, d: await compareStills(ctx, h, id, at, still(1), still(1, false, 1)) },
          ])(),
        );
      }
      if (ctx.asks("reverse-mirror")) {
        r.mirror = await caught(
          (async () => {
            const apart = await compareStills(ctx, h, id, at, still(MIRROR[0]), still(MIRROR[1]));
            const pairs = [];
            for (const p of MIRROR) pairs.push({ p, d: await compareStills(ctx, h, id, at, still(p, true), still(1 - p)) });
            return { apart, pairs };
          })(),
        );
      }
    } finally {
      await h.close();
    }
  }
  return out;
});
