import type { InputEvent } from "../stage/input-log.js";
import type { LensReport } from "../lens/types.js";
import type { OpenOpts, PageHandle } from "./harness.js";
import type { Heard } from "./heard.js";
import { drive, type GateWindow } from "./page-driver.js";
import type { Pictures } from "./pictures.js";

/** The names of the checks: the ones a run makes by itself, in the order it makes them (`CHECKS`), then the ones it makes only when they are named. */
export type CheckName =
  | "no-screen-writes"
  | "renderer-hygiene"
  | "occluded"
  | "swim"
  | "endpoint-identity"
  | "reverse-mirror"
  | "seek-twice"
  | "page-seek"
  | "scrub-symmetry"
  | "hdr-headroom"
  | "lens-focus"
  | "first-frame-spike"
  | "stock-drift"
  | "reduced-collapse"
  | "scheduler"
  | "own-loop"
  | "cue-source"
  | "rest"
  | "film-seam"
  | "film-freeze"
  | "film-handback"
  | "film-stale"
  | "lens-speed";

/**
 * What a check found. A failure line starts with the check's name. A warning does not fail the gate. `na` says why the page has nothing for
 * the check to test (no hand-off, no declared light): the gate prints it as `n/a: <name>: <why>`. `n/a` is not a skip: the check ran and found no subject.
 * `untested`: something the check should have compared and did not (a logged gap left out), one phrase each; the gate prints `untested: <name>: <phrase>`.
 */
export type Finding = {
  failures: string[];
  warnings?: string[];
  na?: string;
  untested?: string[];
};

/** What a check that tests subjects (views or hand-offs) one by one found. */
export type SubjectFinding = Finding & {
  /**
   * The ids of the subjects this check really read, compared or sampled. A subject the page showed that is neither here nor in `none` is printed as
   * `untested`, and a view `--views` names that no such check tested fails the run.
   */
  tested: string[];
  /** The subjects with nothing for this check to test, each with the reason (a view with no declared light). */
  none?: Record<string, string>;
};

/** A file a page or tour lists as allowed to call the browser's loop functions: only a DOM-only tween outside any scene may be on it. */
export type Exemption = { file: string; reason: string };

/** What a check may ask of a page it opens. */
export type OpenHow = Pick<OpenOpts, "reducedMotion" | "wait">;

export type GateCtx = {
  /** Opens the page under test with the gate's flags (`?stage-test&headless`), the gate's init scripts and `extra` query text. */
  open(extra?: string, how?: OpenHow): Promise<PageHandle>;
  /** The page's state once it has loaded, before any scroll or input: read once, when the gate first opens the page. */
  atLoad(): Promise<GateState>;
  /**
   * Every view and hand-off the page shows, with how to reach each. Without a log they are the ones the gate's walk met, from the top of the page to
   * its bottom (`WalkStop`). With `--log`, they are the ones the log reaches or opens (`playLog` on a page of its own); with `--views` too, the play
   * stops once every named view has been exercised. Read once in a run, however many checks ask.
   */
  listed(): Promise<Listed>;
  /**
   * The points a live check plays the log to: `[null]` without a log (the page as it loads); with one, each count of fed input moments at which a
   * wanted view is first exercised (`ListedView.active`, or `fed` for a view never exercised while the log played), and the end of the log.
   */
  stops(): Promise<(number | null)[]>;
  /** Opens the page (as `open`) and, for a stop other than null, plays the log to it (`playLog` with `upto`). */
  openAt(stop: number | null, extra?: string): Promise<PageHandle>;
  exemptions: readonly Exemption[];
  /** The exemptions that let something through so far. The gate warns about the rest: an entry nothing needs hides the next real use. */
  usedExemptions: Set<Exemption>;
  /**
   * The page's address as a viewer opens it: the page's own query plus `extra`, and none of the gate's flags (`?stage-test&headless`). For the
   * film checks, which need the page as a visitor gets it (the film is off under the gate's flags) and open it in a browser of their own.
   */
  url(extra?: string): string;
  /**
   * Registers a way to close something the check opened outside the gate's own pages (a browser of its own). Returns the call that takes it back.
   * A check that passes the gate's bound (`--check-limit-s`) has everything still registered closed, so its pages and windows do not outlive the gate.
   */
  track(close: () => Promise<void>): () => void;
  /** What broke on the run's pages. `lens-speed`, which opens its page past the gate (`openPage`), hands it on; the film checks do not: they
   * judge the film alone, and break it on purpose. */
  heard: Heard;
  /** Every picture the run read. A check that reads one notes it here: the gate judges what is no number, and what is empty, for the whole run. */
  pictures: Pictures;
  /** The page file under test, as an absolute path. The film checks read the `film/` folder beside it. */
  pageFile: string;
  /** The moment `--seek-ms` names, in milliseconds, or null: the seek checks then go to each beat's midpoint and end, read from the page's cue sheets. */
  seekMs: number | null;
  /** The views the per-view checks look at (`--views`), or null for every view. */
  views: string[] | null;
  /** True when view `id` is one the run looks at. */
  wants(id: string): boolean;
  /** True when check `name` is part of this run: work that two checks share does what each needs only when it is asked. */
  asks(name: CheckName): boolean;
  /**
   * `--all`: a check that compares many parts (page-seek: every element at every moment) reports every difference it finds instead of stopping
   * at the first. A diagnostic only: it changes how much a failure prints, never whether the check fails.
   */
  all: boolean;
  /**
   * The input log `--log` names (events as `__stage.log()` returns them), or null. A replay check loads it with `input(events)` before it seeks,
   * after `reach` has made the views and flag listeners that mount only when their section is reached.
   */
  log: InputEvent[] | null;
};

/**
 * One stop of the gate's walk: the page scrolled from top to bottom, half a window at a time, three stage frames at each, then each hand-off held at the
 * quarter points of its progress. A run walks the page once and every check that watches it reads the same stops, so a watcher gets no handle to the
 * page, only its state and a read.
 */
export type WalkStop = {
  /** Which page of the walk this is. Without a log there is one, 0. With `--log` each of `stops()` has a fresh page, whose own counters start again. */
  page: number;
  /** The stage's state at the stop. */
  state: GateState;
  /** Runs `fn` in the page and returns its answer. A read: it leaves the page as it was, for the next check looks at the same one. */
  read<A, T>(fn: (arg: A) => T, arg: A): Promise<T>;
};

/** A check's part in the walk: it looks at each stop, then says what it found. A throw in `visit` ends this check's part and no other's. */
export type Watch<F> = { visit(stop: WalkStop): void | Promise<void>; found(): F };

/** How a check works: on pages of its own (`run`), or as a watcher of the gate's one walk (`watch`). */
type Work<F> = { run(ctx: GateCtx): Promise<F> } | { watch(ctx: GateCtx): Watch<F> };

/**
 * A check. `subject` says what it tests one by one: the page's views, its hand-offs, or nothing smaller than the page. A view or hand-off check must
 * say which subjects it tested, so the compiler stops one that forgets. `lists`: it asks for `GateCtx.listed`, so the gate makes its walk on the first
 * page it opens.
 */
export type Check = { name: CheckName; lists?: true } & (({ subject: "view" | "handoff" } & Work<SubjectFinding>) | ({ subject: "page" } & Work<Finding>));

/** `find` for one run, worked out once however many of its checks ask: the checks of a run get the same context. */
export function oncePerRun<T>(find: (ctx: GateCtx) => Promise<T>): (ctx: GateCtx) => Promise<T> {
  const found = new WeakMap<GateCtx, Promise<T>>();
  return (ctx) => {
    const had = found.get(ctx) ?? find(ctx);
    found.set(ctx, had);
    return had;
  };
}

/** src: the gate's own bound for a page to show its stage (`waitForStage`): 15 s. Every frame wait uses the same bound. */
export const FRAME_WAIT_MS = 15_000;

/** Thrown when the stage draws no frame within `FRAME_WAIT_MS`. `where`, when given, says which page and phase stalled and what it had then. */
export class NoFrameError extends Error {
  constructor(where?: string) {
    super(`the stage drew no frame for 15 s${where ? ` (${where})` : ""}`);
  }
}

/**
 * Waits for `n` new stage frames (`FrameLook.fresh`: a sleeping stage counts each browser frame, since nothing changes there). It asks the loop through the original `requestAnimationFrame`, so no
 * gate wrapper sees it. It throws `NoFrameError` when the clock has not moved for `FRAME_WAIT_MS` with no work pending (`Stage.pending`: a
 * clock held by the pending barrier is not stalled).
 */
export async function waitFrames(h: PageHandle, n: number): Promise<void> {
  await drive(h);
  const out = await h.page.evaluate(
    ({ count, limit }) => {
      let seen = 0;
      return (window as unknown as GateWindow).__gate.eachFrame(limit, ({ fresh }) => ((fresh ? ++seen : seen) >= count ? "seen" : undefined));
    },
    { count: n, limit: FRAME_WAIT_MS },
  );
  if (out === "stalled") throw new NoFrameError();
}

/** The shape of `window.__stage.state()` that the checks read. */
export type GateState = {
  t: number;
  /** The loop sleeps: the last frame found the page quiet. Reading the state still moves `t` on to the wall clock. */
  asleep: boolean;
  /** The pending barrier (`Stage.pending`): works not settled now, and works dropped as late (never settled in `PENDING_LIMIT_MS`). */
  pending: { count: number; labels: string[]; late: string[] };
  reduced: boolean;
  /** What the device can draw into: `float` false means 8-bit targets only. */
  caps: { float: boolean };
  hygiene: { view: string; phase: string; keys: string[] }[];
  handoffs: { id: string; at: string; dur: number; active: boolean }[];
  views: {
    id: string;
    scene: string;
    beat: number;
    p: number[];
    box: { x: number; y: number; w: number; h: number } | null;
    mode: string;
    cost: "heavy" | "light";
    lights: { x: number; y: number; beats?: string[] }[];
    /** The view's box is in the drawn band and not hidden. It says nothing of whether its scene ran. */
    drawn: boolean;
    /** What the view draws into. Null before its first frame. */
    target: { h: number } | null;
    /** The opacity, radius and clip the last frame drew the view with, multiplied and crossed up the tree. Null before its first frame. */
    cut: { opacity: number; radius: number; clip: { x: number; y: number; w: number; h: number } | null } | null;
    /** What each lens of the view's last drawn picture reported: empty with no lens. */
    lens: LensReport[];
    finish: string;
    grade: unknown;
    sheet: { scene: string; beats: { id: string; cues: { id: string; src?: unknown }[] }[] };
  }[];
  players: { scene: string; beats: { id: string; cues: { id: string; src?: unknown }[] }[] }[];
  scheduler: {
    maxHeavy: number;
    holds: { when: ({ flag: string; is: boolean } | { participant: string; state: "on" | "off" })[]; hold: string[] }[];
    flags: Record<string, boolean>;
    participants: { id: string; cost: "heavy" | "light"; kind: "view" | "actor"; on: boolean }[];
    decisions: { id: string; mode: "update" | "hold" | "park" }[];
    /** The views whose scene update the stage really called in the last frame. */
    ran: string[];
  };
};

export const readState = (h: PageHandle): Promise<GateState> => h.stage<GateState>("state");

/** Thrown when the page has loaded and made no stage. */
export class NoStageError extends Error {
  constructor() {
    super("no stage 15 s after the page had loaded");
  }
}

/** Waits until the page has made its stage: 15 s from its load on. A page opened before it had loaded gets `LOAD_WAIT_MS` for that first. */
export async function waitForStage(h: PageHandle): Promise<void> {
  // Polled on a timer, not on a frame, so a page with no loop of its own still answers.
  const until = (what: string, timeout: number): Promise<unknown> => h.page.waitForFunction(what, undefined, { timeout, polling: 100 });
  await until("window.__stage !== undefined || document.readyState === 'complete'", LOAD_WAIT_MS);
  await until("window.__stage !== undefined", 15_000).catch((e: unknown) => {
    throw (e as Error).name === "TimeoutError" ? new NoStageError() : e;
  });
}

/** How long `loaded` waits for the page's own load work, ms. Past it a check reads the page as it is; `seek-twice` names work that never settles. */
const LOAD_WAIT_MS = 60_000;

/**
 * Waits until the page has loaded and the work it registered is done (`Stage.pending`), or until `enough` holds of its state. The stage exists before
 * a page's models do: a check that lists the views or hand-offs before then finds none, and would answer `n/a` for a page that has them.
 */
export async function loaded(h: PageHandle, { enough, limitMs = LOAD_WAIT_MS }: { enough?: (s: GateState) => boolean; limitMs?: number } = {}): Promise<void> {
  const until = Date.now() + limitMs;
  while (Date.now() < until) {
    const all = await h.page.evaluate(() => document.readyState === "complete");
    const s = await readState(h);
    if ((all && (s.pending?.count ?? 0) === 0) || enough?.(s)) return;
    await new Promise((r) => setTimeout(r, 50));
  }
}

/**
 * True when view `id` was exercised in state `s`: it left its start state (a beat past 0 or a cue with progress) or its scene ran in the last frame.
 * A view that is only listed (mounted at load, held until a click) is not exercised, so a check that compared it compared nothing of it.
 */
export function exercised(s: GateState, id: string): boolean {
  const v = s.views.find((x) => x.id === id);
  return !!v && (v.beat > 0 || v.p.some((x) => x > 0) || s.scheduler.ran.includes(id));
}

/** The views a page lists now, by id. */
const viewIds = async (h: PageHandle): Promise<string> => (await readState(h)).views.map((v) => v.id).join(",");

/**
 * Scrolls the page to `y` at once, as a seek replays a scroll (stage.ts, behavior "instant"). A plain `scrollTo(0, y)` follows the page's
 * `scroll-behavior: smooth` (a page's html may set it): the scroll then animates on the wall clock through every place between, and a section on
 * the way that starts something when it is in view (a heavy scroll-driven section) does so in one fresh page and not in the next.
 */
export const scrollAt = (h: PageHandle, y: number): Promise<void> => h.page.evaluate((to) => scrollTo({ top: to, behavior: "instant" }), y);

/**
 * Scrolls the page to each scroll position `log` holds, in order, so the views and flag listeners a page mounts only when their section is reached
 * exist before a seek or a feed (a seek replays a scroll synchronously, and a page that mounts on reach answers later). At each stop it waits three
 * frames at a time until the list of views is the same twice running, then three more for the listeners. It ends at the log's last scroll
 * position: what a page decides from where it is scrolled (an actor turned on by an IntersectionObserver) answers only between frames, so it stays
 * as it is through a synchronous seek, and it should be what the viewer saw at the end of the log, not the top of the page. A log with no scroll
 * changes nothing. Each scroll lands at once (`scrollAt`), as a seek's does.
 */
export async function reach(h: PageHandle, log: readonly InputEvent[]): Promise<void> {
  const ys: number[] = [];
  for (const e of log) if ("kind" in e && e.kind === "scroll" && !ys.includes(e.y)) ys.push(e.y);
  if (ys.length === 0) return;
  for (const y of ys) {
    await scrollAt(h, y);
    await settle(h);
  }
  const lastY = [...log].sort((a, b) => a.t - b.t).filter((e) => "kind" in e && e.kind === "scroll").pop() as { y: number };
  await scrollAt(h, lastY.y);
  await waitFrames(h, 3);
}

/**
 * Waits three frames at a time until the list of views is the same twice running and no work is pending (`Stage.pending`: a lazy section
 * still loading), then three more (for the listeners a new view brings).
 */
async function settle(h: PageHandle): Promise<void> {
  let before = await viewIds(h);
  for (;;) {
    await waitFrames(h, 3);
    const now = await viewIds(h);
    if (now === before && (await readState(h)).pending.count === 0) break;
    before = now;
  }
  await waitFrames(h, 3);
}

/**
 * Where a view or hand-off was first listed. `y`: the scroll position of the walk's stop, or null when the page has it at load (or with a log).
 * `fed`: how many of the log's input moments (`inputMoments`) had been fed then (0: before the first, or no log).
 */
export type Place = { y: number | null; fed: number };

/**
 * A view the run found: its state when it was first listed, and where. `active`: how many input moments had been fed when it was first exercised
 * (`exercised`), or null when it never was while the log played. A view built at load and held until an input opens it (a tour floor) is listed at
 * 0 but active only after that input. `lens`: some later read of the page found a lens at work in the view (`createLens`).
 */
export type ListedView = Place & { view: GateState["views"][number]; active: number | null; lens: boolean };

/** A hand-off the run found, the view `at` that shows it, and where it was first listed. */
export type ListedHandoff = Place & { id: string; at: string };

/** What the page shows (`GateCtx.listed`), in the order it was first seen. */
export type Listed = { views: ListedView[]; handoffs: ListedHandoff[] };

/** Adds to `into` what state `s` lists and `into` does not have yet, found at `place`. */
export function note(into: Listed, s: Pick<GateState, "views" | "handoffs">, place: Place): void {
  for (const view of s.views) {
    const had = into.views.find((o) => o.view.id === view.id);
    if (!had) into.views.push({ ...place, view, active: null, lens: view.lens.length > 0 });
    else if (view.lens.length > 0) had.lens = true;
  }
  for (const { id, at } of s.handoffs) if (!into.handoffs.some((o) => o.id === id && o.at === at)) into.handoffs.push({ ...place, id, at });
}

/**
 * The log's events other than scrolls and stalls, in time order, grouped by time: the viewer's input moments. Events at one time are one moment
 * (an open that also clears another value), so they are fed together. The scrolls are `reach`'s; a stall ("gap") measured the recorded run's
 * frames, and the live page logs its own.
 */
export function inputMoments(log: readonly InputEvent[]): { t: number; events: InputEvent[] }[] {
  const out: { t: number; events: InputEvent[] }[] = [];
  for (const e of [...log].sort((a, b) => a.t - b.t)) {
    if ("kind" in e && (e.kind === "scroll" || e.kind === "gap")) continue;
    const last = out[out.length - 1];
    if (last && last.t === e.t) last.events.push(e);
    else out.push({ t: e.t, events: [e] });
  }
  return out;
}

/**
 * Lets the live page run until its clock reads `t` seconds (at once when it is past it) and returns the views and hand-offs first listed meanwhile, as
 * their state then: a view that a page builds after an input (an engine loaded on open) is listed some frames later, maybe not at the end. `active`: the views
 * not in `wasActive` that were exercised (`exercised`, read in the page) on some frame meanwhile. Throws `NoFrameError` when the clock stops for
 * `FRAME_WAIT_MS`.
 */
async function playUntil(h: PageHandle, t: number, known: readonly string[], wasActive: readonly string[]): Promise<Pick<GateState, "views" | "handoffs"> & { active: string[] }> {
  await drive(h);
  const out = await h.page.evaluate(
    ({ t, known, wasActive, limit }) => {
      const have = new Set(known);
      const views: GateState["views"] = [];
      const handoffs = new Map<string, GateState["handoffs"][number]>();
      // `exercised` in check.ts, read on every frame: a view may be exercised only while the page runs between two inputs.
      const on = new Set(wasActive);
      const active: string[] = [];
      let first = true;
      return (window as unknown as GateWindow).__gate.eachFrame(
        limit,
        ({ s, fresh }) => {
          if (fresh || first) {
            first = false;
            for (const v of s.views) {
              if (!on.has(v.id) && (v.beat > 0 || v.p.some((x) => x > 0) || s.scheduler.ran.includes(v.id))) {
                on.add(v.id);
                active.push(v.id);
              }
              if (have.has(v.id)) continue;
              have.add(v.id);
              views.push(JSON.parse(JSON.stringify(v)) as GateState["views"][number]);
            }
            for (const x of s.handoffs) if (!handoffs.has(`${x.at} ${x.id}`)) handoffs.set(`${x.at} ${x.id}`, x);
          }
          return s.t >= t ? { views, handoffs: [...handoffs.values()], active } : undefined;
        },
        true,
      );
    },
    { t, known: [...known], wasActive: [...wasActive], limit: FRAME_WAIT_MS },
  );
  if (out === "stalled") throw new NoFrameError();
  return out;
}

/**
 * Plays `log` into the live page at the log's own pace: `reach` (its scrolls), then each input moment (`inputMoments`) fed through the `feed` hook
 * when the page clock reaches the moment's logged time, as the viewer gave it. After each moment the page runs on until the next one's time, or,
 * after the last, until its list of views settles; then `after(fed)` runs (true stops the play). `upto` stops after that many moments, with the page
 * run on to the next moment's time: the page as the viewer had it just before their next input. Returns each view and hand-off listed along the way,
 * first seen, a view with the moment it was first exercised. `stop` ends the play early once it answers true for what has been seen.
 *
 * The live counterpart of `loadLog` plus a seek: a seek halts the live loop for good, so a check that scrolls or samples live frames plays the log this way.
 * It turns the stage's `hold` hook on first: while work is pending (`Stage.pending`: a floor built after its open, a lazy section), the page
 * clock holds, so the work lands at the logged moment of the input that started it, as in a seek, and the log's gaps play with it done.
 */
export async function playLog(
  h: PageHandle,
  log: readonly InputEvent[],
  opts: { upto?: number; after?: (fed: number) => Promise<boolean | void>; stop?: (seen: Listed) => boolean } = {},
): Promise<Listed> {
  const seen: Listed = { views: [], handoffs: [] };
  // A view is listed on the frame it is first exercised (`active`) or earlier, so every active id is in `seen` by then.
  const saw = (s: Pick<GateState, "views" | "handoffs">, active: readonly string[], fed: number): void => {
    note(seen, s, { y: null, fed });
    for (const o of seen.views) if (active.includes(o.view.id)) o.active ??= fed;
  };
  const now = async (fed: number): Promise<void> => {
    const s = await readState(h);
    saw(s, s.views.filter((v) => exercised(s, v.id)).map((v) => v.id), fed);
  };
  const until = async (t: number, fed: number): Promise<void> => {
    const r = await playUntil(h, t, seen.views.map((o) => o.view.id), seen.views.filter((o) => o.active !== null).map((o) => o.view.id));
    saw(r, r.active, fed);
  };
  await h.stage("hold", true);
  await reach(h, log);
  await now(0);
  const moments = inputMoments(log);
  const upto = Math.min(opts.upto ?? moments.length, moments.length);
  for (let fed = 0; fed < upto; ) {
    await until((moments[fed] as { t: number }).t, fed);
    if (opts.stop?.(seen)) break;
    await h.stage("feed", (moments[fed] as { events: InputEvent[] }).events);
    fed++;
    const next = moments[fed];
    if (next) await until(next.t, fed);
    else {
      await settle(h);
      await now(fed);
    }
    if (opts.after && (await opts.after(fed)) === true) break;
    if (opts.stop?.(seen)) break;
  }
  return seen;
}

/** How many stops a walk makes past the height the page had at first: 100 windows of new sections. A guard against a page with no end, not a tolerance. */
const GROWTH_STOPS = 200;

/**
 * Scrolls page `h` from its top to its bottom, or to `to`, half a window at a time, so every point of it is in the window at some stop, and calls
 * `visit` at each with three stage frames drawn. A section that a stop mounts may load first (`Stage.pending`): the walk waits for it there, once
 * for a work that never ends. The bottom is read again at each stop, so what a page adds as it is scrolled is walked too.
 */
export async function walkDown(h: PageHandle, visit: (y: number) => Promise<void>, to = Infinity): Promise<void> {
  const size = (): Promise<{ max: number; step: number }> => h.page.evaluate(() => ({ max: Math.max(0, document.documentElement.scrollHeight - innerHeight), step: Math.max(1, Math.floor(innerHeight / 2)) }));
  const { max: first, step } = await size();
  let left = Math.ceil(first / step) + GROWTH_STOPS;
  let patient = true;
  for (let y = 0; ; ) {
    await scrollAt(h, y);
    await waitFrames(h, 3);
    if (patient && (await readState(h)).pending.count > 0) {
      await loaded(h);
      patient = (await readState(h)).pending.count === 0;
      await waitFrames(h, 3);
    }
    await visit(y);
    const { max } = await size();
    if (y >= Math.min(max, to)) return;
    if (left-- <= 0) throw new Error(`the page still grew after ${GROWTH_STOPS} stops past its first height (now ${max + step * 2} px): a page with no end cannot be walked`);
    y = Math.min(max, y + step);
  }
}

/** Makes what `log` needs (`reach`), then loads it with the `input(events)` hook, so the next `seek(ms)` replays it. No log, nothing done. */
export async function loadLog(h: PageHandle, log: readonly InputEvent[] | null): Promise<void> {
  if (!log) return;
  await reach(h, log);
  await h.stage("input", log);
}

/** `255 * d` in a failure line: how far apart two pictures are, or that one of them holds no number there. */
export const apart = (d: number): string => (Number.isFinite(d) ? `${(d * 255).toFixed(1)}/255` : "a value that is no number");

/** The largest difference between two reads of a view target, and the pixel it is at (in `readTarget` order). Found in the page, so the two arrays never cross to the gate. */
export type Diff = { max: number; x: number; y: number };
