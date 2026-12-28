import type { Check } from "./check.js";
import { apart } from "./check.js";
import { DEFAULT_HOLD, DRAIN, beatDurations, beatParents, nextBeat, onBeatPath } from "../clock/beat-clock.js";
import type { InputEvent } from "../stage/input-log.js";
import type { PageHandle } from "./harness.js";
import type { ScrubPlan } from "./moments.js";
import type { GateWindow } from "./page-driver.js";
import type { Look } from "./pictures.js";
import { REST_CAP, REST_FRAMES, restFailure, restTime, scrubPlan, tripFrom } from "./moments.js";
import { openToSeek, unpictured } from "./view-page.js";

/** The two runs should be equal; `test/pages/seek.test.ts` `scrub-symmetry` allows 1 of 255 per channel. */
const TOLERANCE = 1 / 255;

type Out = { max: number; x: number; y: number; ref: number[]; got: number[]; refBeat: number; gotBeat: number; looks: [Look, Look] } | { held: string };

/**
 * Passes when a view that steps into its second beat and is then drained back (`back`) equals a fresh run that holds at the end of its first
 * beat, within 1/255 in the view's target (read before the finishing pass, so grain does not count). For each view with two beats that play on
 * their own (`moments.ts` `scrubPlan` times the trip), the page seeks to the same page time twice. The fresh run goes first: a scene that keeps
 * state a seek does not reset (a tween of its own) would otherwise carry it into the fresh run and hide itself. The page clock is the same in both,
 * so an idle loop on `t` cannot tell them apart. The view is in the window in both (`openToSeek`), and one the scheduler does not update there is untested.
 * With no such view the check is `n/a`.
 *
 * A second beat of length 0 (a cut, as a rail of step beats has) is scrubbed too: the run cuts into it, stays two frames, cuts back, and is
 * compared once the view says it rests (`restSince`, an unbroken run of `same` or `rest` answers, `REST_FRAMES` long), not after a fixed time: a view that
 * has not rested within `REST_CAP` seconds of the cut back fails, named (`moments.ts` `tripFrom`, `restTime`). The page that finds that moment is a
 * page of its own, so the compared runs stay fresh first.
 *
 * With `--log`, the views are the ones the log reaches or opens (`GateCtx.listed`), and the trip starts at the first logged `step`
 * of the view at which its beat has landed (every beat up to it at 1, every later one at 0): both runs replay the log before that step, and the
 * scrubbed run adds the step and a back, timed as `tripFrom` times them from that beat.
 */
export const check: Check = {
  name: "scrub-symmetry",
  subject: "view",
  lists: true,
  async run(ctx) {
    const views = (await ctx.listed()).views;
    const warnings: string[] = [];
    const none: Record<string, string> = {};
    const subjects = views.flatMap((o) => {
      const v = o.view;
      if (!ctx.wants(v.id)) return [];
      if (v.sheet.beats.length < 2) {
        none[v.id] = "its sheet has one beat";
        return [];
      }
      const plan = scrubPlan(v.sheet as never, DRAIN);
      if (!plan) warnings.push(`scrub-symmetry: view "${v.id}" has ${v.sheet.beats.length} beats but its first beat is not driven by time or step, or the trip into its second does not fit in the first one's hold, so it was not scrubbed`);
      return plan ? [{ o, id: v.id, plan }] : [];
    });
    if (subjects.length === 0) return { failures: [], warnings, tested: [], none, na: "no view has two beats that play on their own, so there is nothing to scrub" };
    const failures: string[] = [];
    const tested: string[] = [];
    const untested: string[] = [];
    for (const { o, id, plan: own } of subjects) {
      let plan: ScrubPlan = own;
      const page = await openToSeek(ctx, [o]);
      const { h } = page;
      try {
        let prefix: InputEvent[];
        if (ctx.log) {
          const found = await fromLog(h, id, o.view.sheet as never, ctx.log);
          if (!found) {
            warnings.push(`scrub-symmetry: view "${id}": the log has no step on it at which its beat had landed, so it was not scrubbed`);
            continue;
          }
          ({ plan, prefix } = found);
        } else prefix = await page.input(id);
        let end = plan.end;
        if (end === undefined) {
          // A cut trip: a page of its own plays the trip to `back + REST_CAP` and reads when the view began to rest.
          const { h: d } = await openToSeek(ctx, [o]);
          const wait = plan.wait ?? REST_CAP;
          let since: number | null;
          try {
            since = await d.page.evaluate(
              async ({ id, plan, prefix, cap }) => {
                type St = { views: { id: string; restSince: number | null }[] };
                const stage = (window as unknown as { __stage: { input(e: unknown[]): void; seek(ms: number): Promise<void>; state(): St } }).__stage;
                stage.input([...prefix, { t: plan.step, kind: "step", owner: id }, { t: plan.back, kind: "back", owner: id }]);
                await stage.seek(Math.round((plan.back + cap) * 1000));
                return stage.state().views.find((x) => x.id === id)?.restSince ?? null;
              },
              { id, plan, prefix, cap: wait },
            );
          } finally {
            await d.close();
          }
          const at = restTime(plan.back, since, wait);
          if (at === null) {
            failures.push(restFailure(id, wait));
            tested.push(id);
            continue;
          }
          end = Math.ceil(at * 1000 - 1e-6) / 1000;
        }
        const r = await h.page.evaluate(
          async ({ id, plan, prefix, end }) => {
            type Read = { w: number; h: number; data: Float32Array };
            type St = { views: { id: string; beat: number; p: number[]; mode: string; target: unknown }[] };
            const stage = (window as unknown as { __stage: { input(e: unknown[]): void; seek(ms: number): Promise<void>; target(i: string): Read | null; state(): St } }).__stage;
            const at = (): { read: Read | null; beat: number; p: number[]; mode: string } => {
              const v = stage.state().views.find((x) => x.id === id) as St["views"][number];
              // `pictured` (view-page.ts), written out for the page: the target of a view held then has an old picture.
              const read = v.mode === "update" && v.target !== null ? stage.target(id) : null;
              return { read: read && { w: read.w, h: read.h, data: new Float32Array(read.data) }, beat: v.beat, p: [...v.p], mode: v.mode };
            };
            // The fresh run: no input.
            stage.input([...prefix]);
            // Each seek awaited: one held at the pending barrier draws later, and a second seek started before it drew would overtake it.
            await stage.seek(end * 1000);
            const fresh = at();
            // The way there and back: a step into beat 1, then back.
            stage.input([
              ...prefix,
              { t: plan.step, kind: "step", owner: id },
              { t: plan.back, kind: "back", owner: id },
            ]);
            await stage.seek(end * 1000);
            const scrubbed = at();
            if (!fresh.read || !scrubbed.read) return { held: fresh.read ? scrubbed.mode : fresh.mode } as Out;
            const gate = (window as unknown as GateWindow).__gate;
            return { ...gate.compare(fresh.read, scrubbed.read), looks: [gate.look(fresh.read), gate.look(scrubbed.read)], ref: fresh.p, got: scrubbed.p, refBeat: fresh.beat, gotBeat: scrubbed.beat } as Out;
          },
          { id, plan, prefix, end },
        );
        if ("held" in r) {
          untested.push(unpictured(id, r.held));
          continue;
        }
        for (const l of r.looks) ctx.pictures.note(id, "scrub-symmetry", "at the end of its first beat", l);
        const sameClock = r.refBeat === r.gotBeat && r.ref.every((x, i) => Math.abs(x - (r.got[i] ?? NaN)) < 1e-9);
        if (!sameClock) {
          failures.push(`scrub-symmetry: view "${id}" did not drain back: its beats stand at beat ${r.gotBeat}, progress [${r.got.map((x) => x.toFixed(3)).join(", ")}], where a fresh run is at beat ${r.refBeat}, [${r.ref.map((x) => x.toFixed(3)).join(", ")}]`);
        } else if (!(r.max <= TOLERANCE)) {
          failures.push(`scrub-symmetry: view "${id}" drained back to the end of its first beat differs from a fresh run there by ${apart(r.max)} at (${r.x}, ${r.y}); most allowed 1/255`);
        }
        tested.push(id);
      } finally {
        await h.close();
      }
    }
    return { failures, warnings, untested, tested, none };
  },
};

type Sheet = { beats: { id: string; drive: string; delay?: number; hold?: number; after?: string }[] };

/**
 * The first logged `step` of view `id` at which its beat has landed, as a scrub plan from that moment and the log before it. The trip into the next
 * beat is `tripFrom`'s, with the landed beat's hold as the room when that beat is driven by time.
 */
async function fromLog(h: PageHandle, id: string, sheet: Sheet, log: readonly InputEvent[]): Promise<{ plan: ScrubPlan; prefix: InputEvent[] } | null> {
  const sorted = [...log].sort((a, b) => a.t - b.t);
  const durs = beatDurations(sheet as never);
  const parents = beatParents(sheet);
  for (const e of sorted) {
    if (!("kind" in e) || e.kind !== "step" || e.owner !== id) continue;
    const prefix = sorted.filter((x) => x.t < e.t);
    const at = await h.page.evaluate(
      async ({ id, prefix, ms }) => {
        type St = { views: { id: string; beat: number; p: number[] }[] };
        const stage = (window as unknown as { __stage: { input(e: unknown[]): void; seek(ms: number): Promise<void>; state(): St } }).__stage;
        stage.input(prefix);
        await stage.seek(ms);
        const v = stage.state().views.find((x) => x.id === id);
        return v ? { beat: v.beat, p: [...v.p] } : null;
      },
      { id, prefix, ms: e.t * 1000 },
    );
    // Landed: the beats that lead to the beat are built and every other beat is empty.
    if (!at || !at.p.every((x, k) => (onBeatPath(parents, at.beat, k) ? x === 1 : x === 0))) continue;
    const b0 = sheet.beats[at.beat];
    const next = nextBeat(parents, at.beat); // the beat a step from here goes into
    if (!b0 || next < 0) continue;
    const room = b0.drive === "time" ? (b0.hold ?? DEFAULT_HOLD) : Infinity;
    const plan = tripFrom(e.t, room, durs[next] ?? 0, DRAIN);
    if (plan) return { plan, prefix };
  }
  return null;
}
