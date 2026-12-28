// The probe walk. The probe server injects this module into a page requested with `?probe`.
// With `?stage-test` it scrolls to every view and waits for each view's `time` beats to settle. At a `step` or `input` beat it plays the
// page's recorded input log (the events the stage holds) for that view, then goes on; with none left it stops there. A view it cannot finish (a
// scroll beat that stands still, a view that stays held or parked, a failed one, one gone before it was ever drawn, or the walk's longest time) is named in the
// result's `notWalked`. When every view is walked it sweeps each hand-off through its progress. Without `?stage-test` it scrolls the page. Then it posts the sampler's result to
// `/probe` on the same origin. With `?hand` the page does not scroll itself: the walk samples for SAMPLE_MS while a person flicks by hand,
// and the result's `maxScrollStep` is the largest scroll between two frames of that flick (the riding canvas's margin is set from it). With
// `?play` the page plays by itself and the walk only watches it, and the result also holds every frame's time and says how the run stopped.
import { HELD_FIRST_S, HELD_LONGEST_S, PLAY_LONGEST_MS, PLAY_REST_S, SAMPLE_MS, SCROLL_REST_S, WALK_LONGEST_MS, createSampler } from "./sampler.js";
import type { Mark, Sampler } from "./sampler.js";
import type { InputEvent } from "../stage/input-log.js";

type Rect = { x: number; y: number; w: number; h: number };
type ViewState = {
  id: string;
  beat: number;
  drives: string[];
  p: number[];
  box: Rect | null;
  sheet: { beats: { id: string; after?: string }[] };
  drawn: boolean;
  target: unknown;
  mode: string;
  same: boolean;
  still: boolean;
};
type StageState = {
  t: number;
  slow: boolean;
  reduced: boolean;
  pending: { count: number };
  pageAnimations: number;
  playersStill: boolean[];
  lateBuilds?: unknown[];
  views: ViewState[];
  handoffs: { id: string; at: string; active: boolean; running: boolean }[];
  caps: { float: boolean; samples: number };
  margin?: number;
};
type StageHook = {
  probe: Sampler;
  state(): StageState;
  log(): InputEvent[];
  feed(events: InputEvent[]): void;
  handoff(id: string, p: number | null, reverse?: boolean): boolean;
};

/** The frames to wait after a scroll: one for the scroll to apply, one for the stage to draw it. */
const SCROLL_FRAMES = 2;

/** One hand-off sweep: its progress goes from 0 to 1 over this many frames. It gives the sampler frames to count; no bar is tuned to it. */
const HANDOFF_FRAMES = 30;

/** The no-stage scroll pace: one window height over this many frames. It gives the sampler frames to count; no bar is tuned to it. */
const SCROLL_FRAMES_PER_SCREEN = 60;

/** The words of the address that are the probe's own. The others are the page's switches (`--query`). */
const PROBE_WORDS = new Set(["stage-test", "probe", "play", "device", "variant"]);

const frame = (): Promise<number> => new Promise((resolve) => requestAnimationFrame(resolve)); // motion-kit:not-motion

async function frames(n: number): Promise<void> {
  for (let i = 0; i < n; i++) await frame();
}

/** A beat is at its end from here on: a page that eases a beat to 1 by a share of what is left can stop a rounding step short of it. */
const AT_END = 1 - 1e-6;

/** A view on the walk, and what a second try must know of the first. */
type Walkee = {
  id: string;
  /** Its recorded pointer events have played. */
  pointed: boolean;
  /** The beat the walk last pressed (-1: none): it plays out before the walk goes on, as a person lets a pressed beat finish. */
  pressed: number;
};

/** A beat navigation the log holds for `owner`. */
const navFor = (e: InputEvent, owner: string): boolean => "owner" in e && e.owner === owner;

/**
 * Walks one view: its `time` beats auto-advance and end, and a `scroll` beat moves with the page, which the walk has scrolled to the view. At a `step`
 * or `input` beat the walk presses with the next logged navigation for this view (a `step` beat is built first, as a person waits for it; an `input`
 * beat waits at once). With none left, or on the last beat finished, it stops. Returns null then, else why the view could not be walked: nothing the
 * walk does would move it on. `heldS`: how long to wait on a view the stage holds or parks, s of page time. `ran`: the views the walk has seen drawn, in any
 * state it read. One that never was has shown nothing to measure, wherever its beats stand (under reduced motion they end at once).
 */
async function walkView(stage: StageHook, view: Walkee, recorded: InputEvent[], until: number, heldS: number, ran: Set<string>): Promise<string | null> {
  const { id } = view;
  const box = stage.state().views.find((v) => v.id === id)?.box;
  if (box) {
    const target = window.scrollY + box.y - (window.innerHeight - box.h) / 2;
    window.scrollTo(0, Math.max(0, target));
  }
  await frames(SCROLL_FRAMES);
  const pointer = recorded.filter((e) => "view" in e && e.view === id);
  /** Plays the logged navigation `at`, and takes it off the list. */
  const press = (at: number): void => stage.feed(recorded.splice(at, 1));
  // The waits below count page time: a slow device's page clock falls behind the wall, and the beat or hold they wait for runs on it.
  /** When the view was first seen held or parked, in this unbroken run of it. */
  let heldSince: number | null = null;
  /** On a scroll beat: where the page and the beat stood, and since when. */
  let stood = { at: "", since: 0 };
  for (; ; await frame()) {
    if (performance.now() >= until) return "longest time"; // motion-kit:not-motion
    const { t, views } = stage.state();
    for (const x of views) if (x.target !== null) ran.add(x.id);
    const v = views.find((x) => x.id === id);
    // The page took it away. An intro that has played leaves nothing to walk; one the page never showed was not walked.
    if (!v) return ran.has(id) ? null : "gone";
    if (v.mode === "failed") return "failed";
    // The view's pointer events play first, once the scene is there to hear them, so its pointer path runs under the sampler.
    if (!view.pointed && v.mode === "update" && ran.has(id)) {
      stage.feed(pointer);
      view.pointed = true;
      continue;
    }
    const drive = v.drives[v.beat];
    const ended = (v.p[v.beat] ?? 0) >= AT_END;
    const next = recorded.findIndex((e) => navFor(e, id));
    // Nothing follows this beat. This is the clock's `nextBeat` written out: the page gets the walk and the sampler only, so the walk imports
    // nothing else of the kit.
    const beats = v.sheet.beats;
    const hangsOff = (j: number): number => (beats[j]?.after === undefined ? j - 1 : beats.findIndex((x, k) => k < j && x.id === beats[j]?.after));
    const last = !beats.some((_, j) => j > v.beat && hangsOff(j) === v.beat);
    // The end of a line with no press left. The page may hold a view that is done, so this comes before the holds. One with
    // recorded pointer events that it did not hear yet is not done: when the page keeps it held, it is named "held", because they were not measured.
    if (last && ended && next < 0 && ran.has(id) && (view.pointed || pointer.length === 0)) return null;
    // A view that is held or parked does not step. The page may let it go by itself, so it is waited for a while.
    if (v.mode === "hold" || v.mode === "park") {
      heldSince ??= t;
      if (t - heldSince >= heldS) return v.mode === "hold" ? "held" : "parked";
      continue;
    }
    heldSince = null;
    // Its first picture is still to come.
    if (!ran.has(id)) continue;
    // A side stop is the end of a line too, and the log may go on from it (back, or a cut to another stop).
    if (last && ended && drive !== "step" && drive !== "input") {
      press(next);
      continue;
    }
    // The page's scroll is a scroll beat's motion, and the page may ease it: it is over once the page and the beat stand still.
    if (drive === "scroll") {
      const at = `${v.beat} ${v.p[v.beat]} ${window.scrollY}`;
      if (at !== stood.at) stood = { at, since: t };
      if (t - stood.since < SCROLL_REST_S) continue;
      if (next < 0) return "scroll beat";
      press(next);
      stood = { at: "", since: 0 };
      continue;
    }
    if (drive !== "step" && drive !== "input") continue;
    if ((drive === "step" || view.pressed === v.beat) && !ended) continue;
    if (next < 0) return null;
    press(next);
    view.pressed = v.beat;
  }
}

/**
 * Walks every view in turn. One that is held is tried once more after the others: what held it may have been one of them, playing. Returns the views
 * walked, and the others with why.
 */
async function walkViews(stage: StageHook, until: number): Promise<{ walked: string[]; notWalked: { id: string; why: string }[] }> {
  // The input the page recorded, taken before the walk adds its own presses to the log.
  const recorded = stage.log();
  const walked: string[] = [];
  const notWalked: { id: string; why: string }[] = [];
  const again: Walkee[] = [];
  const ran = new Set<string>();
  const walk = async (view: Walkee, heldS: number, retry: boolean): Promise<void> => {
    const why = await walkView(stage, view, recorded, until, heldS, ran);
    if (why === null) walked.push(view.id);
    else if (retry && (why === "held" || why === "parked")) again.push(view);
    else notWalked.push({ id: view.id, why });
  };
  for (const { id } of stage.state().views) await walk({ id, pointed: false, pressed: -1 }, HELD_FIRST_S, true);
  for (const view of again) await walk(view, HELD_LONGEST_S, false);
  return { walked, notWalked };
}

/** Sweeps each hand-off from 0 to 1 and lets it go. */
async function walkHandoffs(stage: StageHook): Promise<void> {
  for (const id of new Set(stage.state().handoffs.map((h) => h.id))) {
    for (let i = 0; i <= HANDOFF_FRAMES; i++) {
      stage.handoff(id, i / HANDOFF_FRAMES);
      await frame();
    }
    stage.handoff(id, null);
  }
}

/** With no stage, scroll the page from top to bottom. */
async function scrollPage(): Promise<void> {
  const max = document.documentElement.scrollHeight - window.innerHeight;
  const step = window.innerHeight / SCROLL_FRAMES_PER_SCREEN;
  for (let y = 0; y < max; y += step) {
    window.scrollTo(0, y);
    await frame();
  }
  window.scrollTo(0, max);
  await frames(SCROLL_FRAMES);
}

/** Hand mode: the page stays where the person scrolls it. The sampler runs for SAMPLE_MS of page time, then stops. */
async function sampleByHand(): Promise<void> {
  const until = performance.now() + SAMPLE_MS; // motion-kit:not-motion
  while (performance.now() < until) await frame(); // motion-kit:not-motion
}

/** The page's first picture is up: a view in the window has a target, so its scene is made. */
const pictured = (s: StageState): boolean => s.views.some((v) => v.drawn && v.target !== null);

/**
 * The page is at rest, by the facts of the stage's own `quiet` rule (stage.ts) that `state()` shows: no hand-off is running (one that waits for
 * its view is not), no page work is pending, no page animation runs, every page player is still, and every view the stage runs says its picture
 * holds (`same`) and owes its beat clock nothing (`still`: a scene answers `same` through a hold too). A view still loading has answered nothing,
 * so it is not `same`. A parked or held view does not run, so it has nothing to say.
 */
const resting = (s: StageState): boolean =>
  s.handoffs.every((h) => !h.running) &&
  s.pending.count === 0 &&
  s.pageAnimations === 0 &&
  s.playersStill.every(Boolean) &&
  s.views.every((v) => v.mode === "park" || v.mode === "hold" || (v.same && v.still));

/** What the server's first script kept (server.ts): the page's errors, and the stage's reports of what failed. */
const pageErrors = (): string[] => (window as unknown as { __probeErrors?: string[] }).__probeErrors ?? [];

/** The stage's report of a scene or a hand-off it dropped. */
const STAGE_FAILURE = /^stage-kit: (scene|hand-off) "[^"]*" failed\b/;

/** What failed, said as well as the page lets the walk know it: the page's own errors, at most the first five. */
const withErrors = (what: string): string => [what, ...pageErrors().slice(0, 5)].join("; ");

/**
 * Watches for a part of the play that went wrong: a view that failed, a hand-off the stage dropped, or a running hand-off that is gone without
 * an end. Call it on every state read, since it keeps the hand-offs it saw running. The stage drops what fails, so nothing else would say so.
 */
function failureWatch(): (s: StageState) => string | null {
  /** The views whose hand-off was running at the last read. */
  const running = new Set<string>();
  return (s) => {
    const gone = [...running].find((at) => !s.handoffs.some((h) => h.at === at));
    for (const h of s.handoffs) {
      if (h.active) running.add(h.at);
      else running.delete(h.at);
    }
    const reported = pageErrors().find((line) => STAGE_FAILURE.test(line));
    if (reported) return reported;
    const view = s.views.find((v) => v.mode === "failed");
    if (view) return withErrors(`the view "${view.id}" failed`);
    return gone === undefined ? null : withErrors(`the hand-off in view "${gone}" went without ending`);
  };
}

/** How a play run stopped. Only `end` is a whole run. */
type Stop = "end" | "longest-time" | "failed" | "context-lost";

/** What a play run adds to the sampler's numbers. `mark`: where the numbers end. */
type Play = { stoppedBy: Stop; slowFrom: number | null; firstPictureMs: number | null; reduced: boolean; error?: string; mark?: Mark };

/**
 * Play mode: no scroll, no press, no hand-off moved. It waits for the first picture, then samples until the page has rested for PLAY_REST_S;
 * the rest's frames are in no number. It stops early when something fails or the graphics context is lost, and at `until` whatever happens.
 * `slowFrom` is the page time at which the scenes' `s.slow` first turned on, and `firstPictureMs` the time from the page's navigation to its
 * first picture.
 */
async function samplePlay(stage: StageHook, sampler: Sampler, until: number, lost: () => boolean): Promise<Play> {
  const broken = failureWatch();
  let s = stage.state();
  let slowFrom: number | null = null;
  let firstPictureMs: number | null = null;
  const stop = (stoppedBy: Stop, more: { error?: string; mark?: Mark } = {}): Play => ({ stoppedBy, slowFrom, firstPictureMs, reduced: s.reduced, ...more });
  /** A run that cannot go on: the context is gone (a lost context draws nothing, so its frames come fast), or a part of the page failed. */
  const ended = (): Play | null => {
    const error = broken(s);
    if (lost()) return stop("context-lost");
    return error === null ? null : stop("failed", { error });
  };
  for (;;) {
    const bad = ended();
    if (bad) return bad;
    if (pictured(s)) break;
    if (performance.now() >= until) return stop("failed", { error: withErrors("no picture: the stage drew nothing in the window") }); // motion-kit:not-motion
    await frame();
    s = stage.state();
  }
  firstPictureMs = performance.now(); // motion-kit:not-motion
  // The frame that drew the picture may still be running, and a sampler started inside it counts it as a long task that no frame time holds.
  // A 0 ms timer runs as a task of its own, which in practice comes after that frame's.
  await new Promise((resolve) => setTimeout(resolve)); // motion-kit:not-motion
  sampler.start();
  let rest: { since: number; mark: Mark } | null = null;
  for (;;) {
    await frame();
    s = stage.state();
    if (slowFrom === null && s.slow) slowFrom = s.t;
    const bad = ended();
    if (bad) return bad;
    if (!resting(s)) rest = null;
    else rest ??= { since: s.t, mark: sampler.mark() };
    if (rest && s.t - rest.since >= PLAY_REST_S) {
      const { mark } = rest;
      if (mark.frames === 0) return stop("failed", { error: withErrors("nothing played: the page was at rest from its first picture"), mark });
      return stop("end", { mark });
    }
    if (performance.now() >= until) return stop("longest-time"); // motion-kit:not-motion
  }
}

/** A play page that never got a view on its stage: an empty run that says why. */
function noStage(): Play {
  return { stoppedBy: "failed", slowFrom: null, firstPictureMs: null, reduced: false, error: withErrors("no picture: no view came up on a stage") };
}

/** The address's words that are not the probe's: what `--query` added, which names a play run's variant. */
const switches = (search: string): string =>
  search
    .slice(1)
    .split("&")
    .filter((word) => !PROBE_WORDS.has(word.split("=")[0] ?? ""))
    .join("&");

/**
 * `?stage-test` means the page has a stage: wait for it (no fallback), because the page may create it after an await. It gives up at `until` (a
 * `performance.now()` time).
 */
async function stageReady(until: number): Promise<StageHook | undefined> {
  for (;;) {
    const stage = (window as unknown as { __stage?: StageHook }).__stage;
    if (stage && stage.state().views.length > 0) return stage;
    if (performance.now() >= until) return undefined; // motion-kit:not-motion
    await frame();
  }
}

async function run(): Promise<void> {
  const search = new URLSearchParams(location.search);
  const mode = search.has("hand") ? "hand" : !search.has("stage-test") ? "scroll" : search.has("play") ? "play" : "views";
  // The longest time counts from here, so a page that never draws, or never puts a view up, cannot hang the walk either.
  const until = performance.now() + (mode === "play" ? PLAY_LONGEST_MS : WALK_LONGEST_MS); // motion-kit:not-motion
  let lost = false;
  // Captured, as the event does not bubble: the stage's canvas and any other on the page.
  window.addEventListener("webglcontextlost", () => (lost = true), true);
  // Hand mode keeps the page's stage when it has one (the flick test watches it), but never walks it.
  const stage = search.has("stage-test") ? await stageReady(until) : undefined;
  const sampler = stage?.probe ?? createSampler(() => ({ dpr: window.devicePixelRatio || 1, scale: 1 }));
  // Play mode leaves the page where it opened, and starts the sampler itself.
  if (mode !== "play") {
    window.scrollTo(0, 0);
    await frames(SCROLL_FRAMES);
    sampler.start();
  }
  let walked: string[] = [];
  let notWalked: { id: string; why: string }[] = [];
  let played: Play | undefined;
  if (mode === "hand") await sampleByHand();
  else if (mode === "play") {
    played = stage ? await samplePlay(stage, sampler, until, () => lost) : noStage();
    walked = stage?.state().views.map((v) => v.id) ?? [];
  } else if (stage) {
    ({ walked, notWalked } = await walkViews(stage, until));
    await walkHandoffs(stage);
  } else await scrollPage();
  const result = sampler.stop(played?.mark);

  // The page name is the served file's name without its extension; a folder URL is its index page.
  const file = location.pathname.split("/").pop() || "index.html";
  const page = file.replace(/\.[^.]*$/, "");
  // With a stage, the render caps go in the result, so the phone result file says whether multisampled float targets were made.
  const caps = stage ? { float: stage.state().caps.float, samples: stage.state().caps.samples } : undefined;
  // The stage's margin goes in a hand-mode result, so the file says what margin the flick was watched at.
  const margin = mode === "hand" ? stage?.state().margin : undefined;
  // Programs built while a picture showed: each is a stall this device had and a warm moment would save.
  const lateBuilds = stage?.state().lateBuilds;
  // The mark is the walk's own: it is not saved.
  const play = played && { ...played, mark: undefined, longestS: PLAY_LONGEST_MS / 1000, frameMs: sampler.frameMs() };
  const left = { ...(notWalked.length > 0 && { notWalked }), ...(mode === "views" && !stage && { error: "no view came up on a stage" }) };
  const body = { ...result, page, mode, views: walked, ...left, longTaskSource: sampler.longTaskSource, ...(caps && { caps }), ...(margin !== undefined && { margin }), ...(lateBuilds && { lateBuilds }), ...play };
  const q = new URLSearchParams({ page });
  const device = new URLSearchParams(location.search).get("device");
  if (device) q.set("device", device);
  // Several play runs of one page on one day are told apart by their switches, unless the address names the variant itself.
  const variant = mode === "play" ? (search.get("variant") ?? switches(location.search)) : "";
  if (variant) q.set("variant", variant);
  const res = await fetch("/probe?" + q, { method: "POST", body: JSON.stringify(body) });
  if (!res.ok) throw new Error("probe: the server refused the result: " + (await res.text()));
  (window as unknown as { __probeDone: unknown }).__probeDone = await res.json();
}

run().catch((e: unknown) => {
  (window as unknown as { __probeError: string }).__probeError = String(e instanceof Error ? e.message : e);
  console.error(e);
});
