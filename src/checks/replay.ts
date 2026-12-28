import { DEFAULT_HOLD, beatDurations, beatParents, mainLine } from "../clock/beat-clock.js";
import type { CueSheet } from "../types.js";
import type { GateCtx, Place } from "./check.js";
import { inputMoments } from "./check.js";
import { openToSeek, pictured } from "./view-page.js";

/** How many moments of a beat the replay looks at, and how many in all: each seek plays the page from its start. */
const IN_BEAT = 8;
const MOST = 120;
const PAST_END_MS = 100;
const STEP_MS = 20;

/** The moments a replay looks at (page clock, ms): through each beat the sheet plays, counted from the page's start and from each input that may start it. */
export function replayMoments(sheet: CueSheet, inputs: readonly number[]): number[] {
  const durs = beatDurations(sheet);
  const out = new Set<number>();
  for (const base of [0, ...inputs.slice(-IN_BEAT)]) {
    let start = base;
    for (const i of mainLine(beatParents(sheet))) {
      const b = sheet.beats[i] as CueSheet["beats"][number];
      const dur = durs[i] ?? 0;
      start += b.delay ?? 0;
      for (let k = 1; k <= IN_BEAT; k++) out.add(Math.round((start + (dur * k) / IN_BEAT) * 1000));
      // A little past the end: a seek stops at a whole step, and the clock leaves each beat up to a step late.
      out.add(Math.round((start + dur) * 1000) + PAST_END_MS + i * STEP_MS);
      start += dur + (b.hold ?? DEFAULT_HOLD);
    }
  }
  const all = [...out].sort((a, b) => a - b);
  // Too many: every nth, and the last, where the sheet has ended.
  const nth = Math.ceil(all.length / MOST);
  return all.filter((_, k) => k % nth === 0 || k === all.length - 1);
}

/**
 * Looks again at view `o`, which was empty in every picture so far, through all of its sheet: what flies through between two stops of the walk shows
 * here. Each moment is a seek, so it does not hang on how fast the page loads or draws. Ends with the first picture that holds something.
 */
export async function replay(ctx: GateCtx, o: Place & { view: { id: string; sheet: unknown } }): Promise<void> {
  const { id } = o.view;
  const sheet = o.view.sheet as CueSheet;
  const page = await openToSeek(ctx, [o]);
  try {
    let ended = false;
    for (const ms of replayMoments(sheet, inputMoments(ctx.log ?? []).map((e) => e.t))) {
      const v = (await page.seek(id, ms)).views.find((x) => x.id === id);
      if (!pictured(v)) continue;
      await ctx.pictures.read(page.h, [id], "replay", `after seek(${ms})`);
      if (!ctx.pictures.empty().includes(id)) return;
      ended = mainLine(beatParents(sheet)).every((i) => v?.p[i] === 1);
    }
    if (ended) ctx.pictures.seenThrough(id);
  } finally {
    await page.h.close();
  }
}
