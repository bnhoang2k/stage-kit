// The in-page frame sampler for the phone probe. It records requestAnimationFrame intervals, counts long tasks, and
// summarizes them. The page clock and the stage do not use it; it only watches.

/** src: the source site's frame-time probe (commit 1cc8568), `DROP_FACTOR`: a dropped frame is an interval over 1.5 x the run's median. */
export const DROP_FACTOR = 1.5;

/** How long hand mode samples, ms. src: the source site's frame-time specs (commit 1cc8568), `SAMPLE_MS`: 10 s of frames. */
export const SAMPLE_MS = 10_000;

/** src: the source site's frame-time spec (commit 1cc8568, header comment): "no long task over 100 ms". The Long Tasks API reports from 50 ms, so the count filters. */
export const LONG_TASK_MS = 100;

export type ProbeResult = {
  p50: number;
  p95: number;
  dropShare: number;
  frames: number;
  /** The largest scroll change between two sampled frames, CSS px. The riding canvas's margin is set from it, against scroll lag on iOS. */
  maxScrollStep: number;
  longTasks: number;
  renderer: string;
  dpr: number;
  scale: number;
  device: string;
  page: string;
  at: string;
};

/** The three window heights a phone can disagree on, CSS px. Logged at sample start and end, so a phone run shows which one the stage should size from. */
export type Heights = { clientHeight: number; innerHeight: number; visualViewport: number | null };

/** The window heights now. `visualViewport` is null where the browser has none. */
export function readHeights(): Heights {
  return {
    clientHeight: document.documentElement.clientHeight,
    innerHeight: window.innerHeight,
    visualViewport: window.visualViewport ? window.visualViewport.height : null,
  };
}

export type ProbeContext = Pick<ProbeResult, "longTasks" | "renderer" | "dpr" | "scale" | "device" | "page" | "at">;

/** Where the long-task count came from: the browser's observer, or rAF intervals over LONG_TASK_MS (iOS Safari has no Long Tasks API). */
export type LongTaskSource = "observer" | "frame-gap";

/** src: the source site's frame-time probe, `sampleFrames`: sort the intervals; p50 = sorted[floor(n / 2)], p95 = sorted[floor(n * 0.95)]. */
function pick(sorted: number[], q: number): number {
  return sorted[Math.floor(sorted.length * q)] ?? 0;
}

/** The largest |change| between two neighbouring scroll positions (CSS px), or 0 with fewer than two. */
export function maxScrollStep(positions: number[]): number {
  let max = 0;
  for (let i = 1; i < positions.length; i++) max = Math.max(max, Math.abs((positions[i] as number) - (positions[i - 1] as number)));
  return max;
}

/** Turns rAF intervals (ms) into a result. A frame is dropped when its interval is over DROP_FACTOR x the median (not the mean). */
export function summarize(intervals: number[], ctx: Partial<ProbeContext> = {}, scrolls: number[] = []): ProbeResult {
  const sorted = intervals.slice().sort((a, b) => a - b);
  const p50 = pick(sorted, 0.5);
  const p95 = pick(sorted, 0.95);
  const drops = intervals.filter((d) => d > p50 * DROP_FACTOR).length;
  return {
    p50,
    p95,
    dropShare: intervals.length === 0 ? 0 : drops / intervals.length,
    frames: intervals.length,
    maxScrollStep: maxScrollStep(scrolls),
    longTasks: ctx.longTasks ?? 0,
    renderer: ctx.renderer ?? "",
    dpr: ctx.dpr ?? 0,
    scale: ctx.scale ?? 0,
    device: ctx.device ?? "",
    page: ctx.page ?? "",
    at: ctx.at ?? "",
  };
}

/** The limits named in every written result. */
export function limitsFor(source: LongTaskSource): string[] {
  const limits = ["frame intervals, not GPU time", "one device"];
  if (source === "frame-gap") limits.push("long tasks counted as frame gaps over 100 ms: this browser has no Long Tasks API");
  return limits;
}

/** The WebGL renderer name: the unmasked string when the browser gives it, else the plain RENDERER string. */
export function rendererName(): string {
  const gl = document.createElement("canvas").getContext("webgl2") ?? document.createElement("canvas").getContext("webgl");
  if (!gl) return "unknown";
  const ext = gl.getExtension("WEBGL_debug_renderer_info");
  return String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
}

export type Sampler = {
  start(): void;
  /** The result, with the window heights read at start and at stop. */
  stop(): ProbeResult & { heights: { start: Heights; end: Heights } };
  /** How this browser counts long tasks. */
  readonly longTaskSource: LongTaskSource;
};

/** `env` gives the stage's pixel ratio and render scale at stop time. */
export function createSampler(env: () => { dpr: number; scale: number }): Sampler {
  let intervals: number[] = [];
  /** The page's scroll position at each sampled frame, for `maxScrollStep`. */
  let scrolls: number[] = [];
  let last = 0;
  let raf = 0;
  let startHeights: Heights | null = null;
  let running = false;
  let observed = 0;
  let observer: PerformanceObserver | null = null;
  const hasObserver = typeof PerformanceObserver !== "undefined" && (PerformanceObserver.supportedEntryTypes ?? []).includes("longtask");
  const source: LongTaskSource = hasObserver ? "observer" : "frame-gap";

  const tick = (now: number): void => {
    if (!running) return;
    if (last) intervals.push(now - last);
    scrolls.push(window.scrollY);
    last = now;
    raf = requestAnimationFrame(tick); // motion-kit:not-motion
  };

  return {
    start() {
      startHeights = readHeights();
      intervals = [];
      scrolls = [];
      last = 0;
      observed = 0;
      running = true;
      if (hasObserver) {
        observer = new PerformanceObserver((list) => {
          for (const e of list.getEntries()) if (e.duration > LONG_TASK_MS) observed++;
        });
        observer.observe({ type: "longtask" });
      }
      raf = requestAnimationFrame(tick); // motion-kit:not-motion
    },
    stop() {
      running = false;
      cancelAnimationFrame(raf);
      for (const e of observer?.takeRecords() ?? []) if (e.duration > LONG_TASK_MS) observed++;
      observer?.disconnect();
      observer = null;
      const e = env();
      const heights = { start: startHeights ?? readHeights(), end: readHeights() };
      const r = summarize(intervals, {
        longTasks: hasObserver ? observed : intervals.filter((d) => d > LONG_TASK_MS).length,
        renderer: rendererName(),
        dpr: e.dpr,
        scale: e.scale,
        device: navigator.userAgent,
        page: location.pathname,
        at: new Date().toISOString(), // motion-kit:not-motion
      }, scrolls);
      return { ...r, heights };
    },
    get longTaskSource() {
      return source;
    },
  };
}
