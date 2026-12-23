// The probe walk. The probe server injects this module into a page requested with `?probe`.
// With `?stage-test` it scrolls to every view and waits for each view's `time` beats to settle. At a `step` or `input` beat it plays the
// page's recorded input log (the events the stage holds) for that view, then goes on; with none left it stops there. When every view is
// walked it sweeps each hand-off through its progress. Without `?stage-test` it scrolls the page. Then it posts the sampler's result to
// `/probe` on the same origin. With `?hand` the page does not scroll itself: the walk samples for SAMPLE_MS while a person flicks by hand,
// and the result's `maxScrollStep` is the largest scroll between two frames of that flick (the riding canvas's margin is set from it).
import { SAMPLE_MS, createSampler } from "./sampler.js";
import type { Sampler } from "./sampler.js";
import type { InputEvent } from "../stage/input-log.js";

type Rect = { x: number; y: number; w: number; h: number };
type ViewState = { id: string; beat: number; drives: string[]; p: number[]; box: Rect | null; sheet: { beats: { id: string; after?: string }[] } };
type StageHook = {
  probe: Sampler;
  state(): { lateBuilds?: unknown[]; views: ViewState[]; handoffs: { id: string }[]; caps: { float: boolean; samples: number }; margin?: number };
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


const frame = (): Promise<number> => new Promise((resolve) => requestAnimationFrame(resolve)); // motion-kit:not-motion

async function frames(n: number): Promise<void> {
  for (let i = 0; i < n; i++) await frame();
}

/** A beat navigation the log holds for `owner`. */
const navFor = (e: InputEvent, owner: string): boolean => "owner" in e && e.owner === owner;

/**
 * Walks one view: its `time` beats auto-advance and end. At a `step` or `input` beat the walk presses with the next logged navigation for
 * this view (a `step` beat is built first, as a person waits for it; an `input` beat waits at once). With none left, or on the last
 * beat finished, it stops.
 */
async function walkView(stage: StageHook, id: string, recorded: InputEvent[]): Promise<void> {
  const find = (): ViewState | undefined => stage.state().views.find((v) => v.id === id);
  const box = find()?.box;
  if (box) {
    const target = window.scrollY + box.y - (window.innerHeight - box.h) / 2;
    window.scrollTo(0, Math.max(0, target));
  }
  await frames(SCROLL_FRAMES);
  // The view's pointer events play first, so the scene's pointer path runs under the sampler.
  stage.feed(recorded.filter((e) => "view" in e && e.view === id));
  // The beat the walk last pressed: it plays out before the walk goes on, as a person lets a pressed beat finish.
  let pressed = -1;
  for (;;) {
    const v = find();
    if (!v) return;
    const drive = v.drives[v.beat];
    // Nothing follows this beat. This is the clock's `nextBeat` written out: the page gets the walk and the sampler only, so the walk imports
    // nothing else of the kit.
    const beats = v.sheet.beats;
    const hangsOff = (j: number): number => (beats[j]?.after === undefined ? j - 1 : beats.findIndex((x, k) => k < j && x.id === beats[j]?.after));
    const last = !beats.some((_, j) => j > v.beat && hangsOff(j) === v.beat);
    if (drive !== "step" && drive !== "input") {
      if (last && (v.p[v.beat] ?? 0) >= 1) {
        // The end of a line. A side stop is one too, and the log may go on from it (back, or a cut to another stop): play that before stopping.
        const next = recorded.findIndex((e) => navFor(e, id));
        if (next < 0) return;
        const [press] = recorded.splice(next, 1);
        if (press) stage.feed([press]);
      }
      await frame();
      continue;
    }
    if ((drive === "step" || pressed === v.beat) && (v.p[v.beat] ?? 0) < 1) {
      await frame();
      continue;
    }
    const at = recorded.findIndex((e) => navFor(e, id));
    if (at < 0) return;
    const [press] = recorded.splice(at, 1);
    if (press) stage.feed([press]);
    pressed = v.beat;
    await frame();
  }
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

/** `?stage-test` means the page has a stage: wait for it (no timer, no fallback), because the page may create it after an await. */
async function stageReady(): Promise<StageHook> {
  for (;;) {
    const stage = (window as unknown as { __stage?: StageHook }).__stage;
    if (stage && stage.state().views.length > 0) return stage;
    await frame();
  }
}

async function run(): Promise<void> {
  const search = new URLSearchParams(location.search);
  const mode = search.has("hand") ? "hand" : search.has("stage-test") ? "views" : "scroll";
  // Hand mode keeps the page's stage when it has one (the flick test watches it), but never walks it.
  const stage = mode === "views" ? await stageReady() : mode === "hand" && search.has("stage-test") ? await stageReady() : undefined;
  const sampler = stage?.probe ?? createSampler(() => ({ dpr: window.devicePixelRatio || 1, scale: 1 }));
  window.scrollTo(0, 0);
  await frames(SCROLL_FRAMES);
  sampler.start();
  const walked: string[] = [];
  if (mode === "hand") await sampleByHand();
  else if (stage) {
    // The input the page recorded, taken before the walk adds its own presses to the log.
    const recorded = stage.log();
    for (const v of stage.state().views) {
      await walkView(stage, v.id, recorded);
      walked.push(v.id);
    }
    await walkHandoffs(stage);
  } else await scrollPage();
  const result = sampler.stop();

  // The page name is the served file's name without its extension; a folder URL is its index page.
  const file = location.pathname.split("/").pop() || "index.html";
  const page = file.replace(/\.[^.]*$/, "");
  // With a stage, the render caps go in the result, so the phone result file says whether multisampled float targets were made.
  const caps = stage ? { float: stage.state().caps.float, samples: stage.state().caps.samples } : undefined;
  // The stage's margin goes in a hand-mode result, so the file says what margin the flick was watched at.
  const margin = mode === "hand" ? stage?.state().margin : undefined;
  // Programs built while a picture showed: each is a stall this device had and a warm moment would save.
  const lateBuilds = stage?.state().lateBuilds;
  const body = { ...result, page, mode, views: walked, longTaskSource: sampler.longTaskSource, ...(caps && { caps }), ...(margin !== undefined && { margin }), ...(lateBuilds && { lateBuilds }) };
  const q = new URLSearchParams({ page });
  const device = new URLSearchParams(location.search).get("device");
  if (device) q.set("device", device);
  const res = await fetch("/probe?" + q, { method: "POST", body: JSON.stringify(body) });
  if (!res.ok) throw new Error("probe: the server refused the result: " + (await res.text()));
  (window as unknown as { __probeDone: unknown }).__probeDone = await res.json();
}

run().catch((e: unknown) => {
  (window as unknown as { __probeError: string }).__probeError = String(e instanceof Error ? e.message : e);
  console.error(e);
});
