import type { Check, GateCtx, GateState, ListedView, SubjectFinding } from "./check.js";
import { FRAME_WAIT_MS, loaded, note, readState, reach, waitFrames, walkDown, type Listed } from "./check.js";
import { openPage, type PageHandle } from "./harness.js";
import type { GateWindow } from "./page-driver.js";
import { walkMoments, type ViewMoment } from "./view-moments.js";
import { openToSeek } from "./view-page.js";

/**
 * The most the lens may take on the graphics card for one picture, ms.
 * src: a quarter of a 60 fps frame. Bar 02's slowest checked moment took 2.57 to 2.62 ms and its whole film at most 2.90 ms on an M2 Max at
 * 1728 x 1080, full level, 2026-12-23. The owner agreed to it that day. The planted fault, a disc of 540 samples, took 7.26 ms.
 */
export const SPEED_LIMIT_MS = 4;

/** src: bar 02's four moments take 12 to 13 s in all, opening the page and 20 draws each, on an M2 Max, 2026-12-23. A hang guard, not a tolerance: a hidden page's card never answers. */
export const SPEED_WAIT_MS = 60_000;

/** The height of a view's box while its lens is timed, device pixels: the picture 1080 lines high that `SPEED_LIMIT_MS` was measured on. */
const BOX_PX = 1080;
/** The draws timed at each moment; their median is judged. src: the measurement behind `SPEED_LIMIT_MS`. */
const DRAWS = 20;
/** src: the window of the measurement behind `SPEED_LIMIT_MS`, the film recorder's (`FILM_WINDOW` in src/film/recording.ts). */
const WINDOW = { width: 1096, height: 900 };

/** One failure, naming the slowest of `times`, when any is over `limit` ms. Written so that a time that is no number fails too. */
export function speedVerdict(times: readonly { at: string; ms: number }[], limit: number): string[] {
  const over = times.filter((t) => !(t.ms <= limit));
  if (over.length === 0) return [];
  const worst = over.reduce((a, b) => (Number.isNaN(a.ms) || a.ms >= b.ms ? a : b));
  return [`lens-speed: ${worst.at}: the lens takes ${worst.ms.toFixed(2)} ms, over the ${limit} ms allowed (the slowest; ${over.length} of ${times.length} moments are over)`];
}

const median = (xs: readonly number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? (s[mid] as number) : ((s[mid - 1] as number) + (s[mid] as number)) / 2;
};

/**
 * In the page: draws the moment it stands at again, one draw a frame as in play, until `draws` of them have a time, and gives the ms of each (a
 * draw's lens passes summed). A round in which a time is missing is drawn again, five rounds at most. Null when `waitMs` passed first.
 */
export async function drawAgain({ view, still, draws, waitMs }: { view: string; still: ViewMoment["still"]; draws: number; waitMs: number }): Promise<{ ms: number[]; high: number | null; levels: string[] } | null> {
  const s = (window as unknown as GateWindow).__stage;
  const at = s.state().t * 1000;
  const read = () => s.state().views.find((v) => v.id === view) as GateState["views"][number] & { target?: { h: number } | null };
  let late = false;
  const draw = async (): Promise<void> => {
    await new Promise((r) => requestAnimationFrame(r));
    // Past the limit the walk has moved on: a draw left over ends the loop here, so it seeks nothing back and turns no timing on.
    if (late) throw new Error("past the limit");
    if (still === null) await s.seek(at);
    else if (!s.handoffStill(still.handoff, still.p, false, null)) throw new Error(`hand-off "${still.handoff}" of view "${view}" is gone`);
  };
  const timed = async (): Promise<{ ms: number[]; high: number | null; levels: string[] }> => {
    await draw();
    const levels = [...new Set(read().lens.map((l) => l.level))];
    const ms: number[] = [];
    // The first draw may end past the limit, and timing turned on then would stay on.
    if (late) throw new Error("past the limit");
    s.lensTiming(true);
    for (let round = 0; ms.length < draws && round < 5; round++) {
      const n = draws - ms.length;
      for (let i = 0; i < n; i++) await draw();
      // The next moment's times are not for a loop left over to read.
      if (late) break;
      const times = (await s.lensTimes()).filter((t) => t.view === view);
      // Each draw times the view's lens equally often (twice in a hand-off between two): a count that is no whole multiple of the draws has lost
      // one. None at all is no time either: a sum of nothing would read as 0 ms.
      const per = times.length / n;
      if (per >= 1 && Number.isInteger(per)) for (let i = 0; i < n; i++) ms.push(times.slice(i * per, (i + 1) * per).reduce((a, t) => a + t.ms, 0));
    }
    return { ms, high: read().target?.h ?? null, levels };
  };
  let timer = 0;
  const out = await Promise.race([timed(), new Promise<null>((r) => (timer = window.setTimeout(r, waitMs, null)))]);
  clearTimeout(timer);
  // The loop left behind draws no more, so it does not disturb the next moment's times.
  late = true;
  s.lensTiming(false);
  return out;
}

/** The graphics card WebGL draws with. */
const cardName = (h: PageHandle): Promise<string> =>
  h.page.evaluate(() => {
    const gl = document.createElement("canvas").getContext("webgl2");
    const info = gl?.getExtension("WEBGL_debug_renderer_info");
    return gl && info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "a card with no name";
  });

/** Opens the page on the graphics card, its lens at the full level, at `scale` device pixels a CSS px. */
async function openOnCard(ctx: GateCtx, scale: number): Promise<PageHandle> {
  const h = await openPage(ctx.url("stage-test&headless&lens=full"), { viewport: WINDOW, deviceScaleFactor: scale, hardwareGl: true, heard: ctx.heard });
  const untrack = ctx.track(() => h.close());
  const close = (): Promise<void> => (untrack(), h.close());
  try {
    await h.page.waitForFunction("window.__stage !== undefined", undefined, { timeout: FRAME_WAIT_MS, polling: 100 });
    await waitFrames(h, 3);
  } catch (e) {
    await close();
    throw e;
  }
  return { ...h, close };
}

/**
 * What the check reads before it times anything: why it cannot (`na`), or the wanted views the page has in this window, each with the height of its box
 * in CSS px when it has one. They are the ones a walk down the page meets, or with `--log` the ones the log reaches or opens.
 */
async function survey(ctx: GateCtx): Promise<{ na: string } | { card: string; views: ListedView[]; tall: Map<string, number> }> {
  const h = await openOnCard(ctx, 1);
  try {
    const card = await cardName(h);
    if (/swiftshader|llvmpipe|software/i.test(card)) return { na: `WebGL draws in software here (${card}), and its times say nothing of a graphics card` };
    if (!(await h.stage<boolean>("lensTiming", true))) return { na: `this browser has no timer for the graphics card (EXT_disjoint_timer_query_webgl2) on ${card}` };
    await h.stage("lensTiming", false);
    await loaded(h);
    const tall = new Map<string, number>();
    const found: Listed = { views: [], handoffs: [] };
    const look = async (y: number | null): Promise<void> => {
      const s = await readState(h);
      note(found, s, { y, fed: 0 });
      for (const v of s.views) if (v.box && v.box.h > 0) tall.set(v.id, v.box.h);
    };
    await look(null);
    if (ctx.log) {
      await reach(h, ctx.log);
      await h.stage("input", ctx.log);
      await h.stage("seek", Math.round(Math.max(0, ...ctx.log.map((e) => e.t)) * 1000) + 100);
      await look(null);
    } else await walkDown(h, look);
    return { card, views: (ctx.log ? await ctx.listed() : found).views.filter((o) => ctx.wants(o.view.id)), tall };
  } finally {
    await h.close();
  }
}

/**
 * Passes when the lens (`createLens`) takes at most `SPEED_LIMIT_MS` on this machine's graphics card at each moment of `walkMoments`, in a box
 * 1080 device pixels high: the median of 20 draws, the lens's passes alone, at its full level (`?lens=full`, for a page that reads it). It opens
 * the page on the card, not in software, and each view at its own pixel ratio. It times the lens on an otherwise idle card: it says nothing of the
 * rest of the frame, nor of a phone. A lens at its light level is judged against the same limit; the warning line names the level. It fails too, as
 * not timed, on a drawn lens moment with no time, a view's lens timed at no moment and a view the walk never visits. A view not drawn or replaced is
 * untested. Software drawing, a browser with no timer and a page with no lens are `n/a`.
 */
export const check: Check = {
  name: "lens-speed",
  subject: "view",
  async run(ctx): Promise<SubjectFinding> {
    const found = await survey(ctx);
    if ("na" in found) return { failures: [], tested: [], na: found.na };
    const { card, views, tall } = found;
    const times: { at: string; ms: number }[] = [];
    const tested = new Set<string>();
    const untested: string[] = [];
    const levels = new Set<string>();
    const none: Record<string, string> = {};
    /** What was there to time and was not. The timing is all this check is asked for, so each line fails. */
    const notTimed: string[] = [];
    for (const o of views) {
      const { id } = o.view;
      const box = tall.get(id);
      let drawn = false;
      let lens = false;
      /** How much the views before this one added: whatever follows is this view's. */
      const before = times.length + notTimed.length;
      const openAt = async (): Promise<PageHandle> => {
        const h = await openOnCard(ctx, box === undefined ? 1 : BOX_PX / box);
        await loaded(h);
        return h;
      };
      const page = await openToSeek({ ...ctx, openAt }, [o]);
      const visit = async ({ label, reports, mode, probe, still }: ViewMoment): Promise<void> => {
        const missed = (why: string): void => void untested.push(`view "${id}" was not timed ${label}: ${why}`);
        const failed = (why: string): void => void notTimed.push(`lens-speed: view "${id}" was not timed ${label}: ${why}`);
        if (reports === null) return missed(mode === "replaced" ? "its hand-off was replaced" : `it was not drawn (mode ${mode})`);
        drawn = true;
        if (reports.length === 0) return;
        lens = true;
        // The read after load only says whether there is a lens: it is no moment to time.
        if (probe) return;
        const r = await page.h.page.evaluate(drawAgain, { view: id, still, draws: DRAWS, waitMs: SPEED_WAIT_MS });
        if (r === null) return failed(`no answer in ${SPEED_WAIT_MS / 1000} s`);
        if (r.ms.length < DRAWS) return failed(`only ${r.ms.length} of ${DRAWS} draws gave a time`);
        // A pixel either way is where the box falls on the pixel grid.
        if (r.high === null || Math.abs(r.high - BOX_PX) > 1) return failed(`its picture is ${r.high ?? 0} px high, not ${BOX_PX}`);
        times.push({ at: `view "${id}" ${label}`, ms: median(r.ms) });
        tested.add(id);
        for (const l of r.levels) levels.add(l);
      };
      // An input of the log may be what brings the view, so without one only its own page can be short of it.
      const there = ctx.log !== null || page.start.views.some((v) => v.id === id);
      try {
        if (there) await walkMoments(ctx, page, o, visit);
      } finally {
        await page.h.close();
      }
      if (!there) notTimed.push(`lens-speed: view "${id}" was not timed: the walk never visited it. The page the walk opened did not list it, though the first one did`);
      else if (lens && times.length + notTimed.length === before) notTimed.push(`lens-speed: view "${id}" has a lens and was not timed: no beat end and no hand-off of it drew one, so there was no moment to time`);
      // A view never drawn is left out: nothing says whether it draws a lens.
      if (drawn && !lens) none[id] = "its scene draws no lens";
    }
    const slowest = times.reduce<{ at: string; ms: number } | null>((a, b) => (a === null || b.ms > a.ms ? b : a), null);
    const warnings = slowest ? [`lens-speed: ${times.length} moment${times.length === 1 ? "" : "s"} timed, the slowest ${slowest.ms.toFixed(2)} ms (${slowest.at}; limit ${SPEED_LIMIT_MS} ms): the median of ${DRAWS} draws of the lens alone, level ${[...levels].join(" and ")}, on ${card}`] : [];
    const na = views.every((o) => o.view.id in none) ? "no view reports a lens (createLens, which reports only where it draws its effects)" : undefined;
    return { failures: [...speedVerdict(times, SPEED_LIMIT_MS), ...notTimed], warnings, untested, tested: [...tested], none, ...(na !== undefined && { na }) };
  },
};
