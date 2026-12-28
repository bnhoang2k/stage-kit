// A film view's run: the video that plays first, the warm-up behind it, the swap to live and the hand-back. The decisions are
// `filmStep` and `createFrameWatch` (film.ts); this file is the glue that holds the DOM `<video>`, the sidecar and the stage's frame.
// It reads no clock of its own: the stage hands it each frame's length, and the video's `currentTime` is the film's time.
//
// How the hand-over works. While the video shows, the page clock follows `video.currentTime` (`PageClock.follow`), so the page's own
// CSS and bindings on that clock stay in step with the picture. The film view's scene is held: it does not update, and its hand-off
// run does not step. Live is never seeked: a hand-off run is a number (`u`) that the stage can set (`Handoffs.pin`), so at the swap
// the run is put at the video's time, the clock lets go at that time, and live goes on from there. Warm-up uses the same pin: one
// real frame per tick with the run at each moment of the sidecar's warm list, drawn into the view's own target, which the video
// covers.

import type { PageClock } from "../clock/page-clock.js";
import { isFresh } from "../film/sidecar.js";
import type { FilmSidecar } from "../film/sidecar.js";
import { createFrameWatch, filmStep } from "./film.js";
import type { FilmState } from "./film.js";

/** What a page gives `stage.film`. `sources` are tried in order, so the codec the browser plays best comes first. */
export type FilmOpts = {
  sources: { src: string; type: string }[];
  /** The sidecar's URL (`film/take.json`), relative to the page. */
  sidecar: string;
  /** The checksum of the take's code the page was built with. A promise lets the page call `stage.film` before it has fetched it. */
  code: string | Promise<string>;
};

export type FilmHandle = {
  state(): FilmState;
  /** Takes the video away and lets live play from where the video stood. */
  dispose(): void;
};

/** What the film asks of the film view, read each tick. */
export type FilmViewInfo = {
  /** The scene is made, the box is read and the scheduler lets it update: a frame can draw it now. */
  ready: boolean;
  /** The scheduler's decision on the view in the last frame: "update", "park", "hold". */
  mode: string;
};

/** The part of the stage the film reaches. The stage supplies it; this file touches no stage state itself. */
export type FilmHost = {
  clock: PageClock;
  /** False when the browser has no WebGL2: the stage draws nothing, so the video plays the whole film and is never taken back. */
  live: boolean;
  /** The film view, or null until the page makes it. */
  view(): FilmViewInfo | null;
  /** True when another view than the film view is on the page: its frames must still draw while the video shows. */
  others(): boolean;
  /** The page's own pending work (`Stage.pending`) has settled. */
  pendingDone(): boolean;
  /**
   * Runs one stage frame of `real` seconds. `draw` false updates and draws nothing. With `warmAt` (seconds), the film view is let go for this
   * one frame at that moment of its run and drawn; the result says whether it was.
   */
  frame(real: number, draw: boolean, warmAt?: number): boolean;
  /** The film view's hand-off run: its length in seconds and where it stands (seconds), or null when the view has none. */
  run(): { dur: number; at: number } | null;
  /** Where the film view's run stands, seconds, or null when it has none. `run().at` without the allocation: live frames read this. */
  runAt(): number | null;
  /** Puts the run at `seconds` and holds it there, or (null) lets it go on from where it stands. */
  pinRun(seconds: number | null): void;
  /** The view's scene draws again from the next frame (its target holds nothing of the film). */
  redraw(): void;
  /** Wakes a sleeping stage loop: the video plays again (a park ended, a seek landed), so the film has frames to run. */
  wake(): void;
  log(message: string): void;
};

export type FilmRun = {
  readonly el: HTMLElement;
  state(): FilmState;
  /** The stage hands its frames to `tick` while this is true. */
  drives(): boolean;
  /** The film view's scene is held now: no update, no draw, its run does not step. */
  holds(): boolean;
  /** The moment the film view's scene draws at in this frame (warm-up), or null for the page's own clock. */
  warmAt(): number | null;
  /**
   * The video stands still and nothing waits on a frame: it has ended, or the view is parked and the video paused with it. The film view and its run
   * change nothing then, so the stage may sleep as it does on a quiet page. The video's `playing` and `seeked` events and the end of a park wake it.
   */
  resting(): boolean;
  /** One frame. `now` is the frame's timestamp (ms), `real` its length in seconds; `spanned` says it spans a hidden tab or a lost context, which is a pause, not a slow frame. */
  tick(now: number, real: number, spanned: boolean): void;
  /** Ends the film for `why` (logged once): the video goes and the page plays live from where the video stood. */
  off(why: string, quiet?: boolean): void;
  dispose(): void;
};

/** How long the video may take to show its first frame before the page goes on without it, ms of frames on screen (a hidden tab counts none). A silent decode failure would otherwise leave a blank box for good. */
const START_LIMIT_MS = 8000; // motion-kit:not-motion
/** `HTMLMediaElement.HAVE_FUTURE_DATA`: enough data to play on. Fewer, while playing, is a stall. */
const HAVE_FUTURE_DATA = 3;
/** The run counts as at its end this close to it, seconds: a hand-back there would show the last frame and nothing more. */
const END_SLACK = 0.05;

/** One `<video>`: the sources, the box and the events a film needs. */
function createVideo(el: HTMLElement, sources: FilmOpts["sources"], on: { ended(): void; failed(why: string): void; seeked(): void; ready(): void; playing(): void }) {
  const video = document.createElement("video");
  video.muted = true;
  video.defaultMuted = true;
  video.playsInline = true;
  video.autoplay = true;
  video.loop = false;
  video.preload = "auto";
  video.disablePictureInPicture = true;
  video.setAttribute("aria-hidden", "true");
  video.tabIndex = -1;
  // The view's box and corners, the stage's own framing: `fill` on a box of the same shape stretches nothing the canvas does not.
  video.style.cssText = "position:absolute;left:0;top:0;width:100%;height:100%;display:block;object-fit:fill;pointer-events:none;border-radius:inherit;opacity:0";
  let last: HTMLSourceElement | null = null;
  for (const s of sources) {
    const source = document.createElement("source");
    source.src = s.src;
    source.type = s.type;
    video.appendChild(source);
    last = source;
  }
  // A source that cannot play makes the browser try the next one, so only the last source's error is the end of the list.
  last?.addEventListener("error", () => on.failed("no source of the video could be loaded"));
  video.addEventListener("error", () => on.failed(`the video failed (${video.error?.message || `code ${video.error?.code ?? "?"}`})`));
  video.addEventListener("ended", on.ended);
  video.addEventListener("seeked", on.seeked);
  video.addEventListener("loadeddata", on.ready);
  video.addEventListener("playing", on.ready);
  video.addEventListener("playing", on.playing);
  // A stall is `waiting` (playback ran out of data) while fewer than a future frame is buffered. `stalled` alone is a network event (no bytes
  // for a while) that fires while playback goes on from the buffer, so it is not one. The time the wait began is kept: playback past it ends it.
  let waitAt: number | null = null;
  video.addEventListener("waiting", () => (waitAt = video.currentTime));
  for (const name of ["playing", "canplay", "seeked"]) video.addEventListener(name, () => (waitAt = null));
  // The box the video fills must be a containing block; a static one is made relative (and put back).
  const position = el.style.position;
  const madeRelative = getComputedStyle(el).position === "static";
  if (madeRelative) el.style.position = "relative";
  el.appendChild(video);
  return {
    video,
    time: (): number => video.currentTime,
    /** The video has no data to go on with: it said `waiting`, and has neither a future frame buffered nor played on since. */
    stalled(): boolean {
      if (waitAt === null) return false;
      if (video.readyState >= HAVE_FUTURE_DATA || video.currentTime > waitAt) {
        waitAt = null;
        return false;
      }
      return true;
    },
    show(on: boolean): void {
      video.style.opacity = on ? "1" : "0";
    },
    dispose(): void {
      video.pause();
      // No source left, so the browser stops downloading the video.
      video.removeAttribute("src");
      while (video.firstChild) video.removeChild(video.firstChild);
      video.load();
      video.remove();
      if (madeRelative) el.style.position = position;
    },
  };
}

/**
 * Starts a film on `el`. The video begins at once; the sidecar is read beside it, and a stale or missing one ends the film
 * (`off`). The stage drives the rest through `tick`.
 */
export function createFilmRun(el: HTMLElement, opts: FilmOpts, host: FilmHost): FilmRun {
  let state: FilmState = "video";
  let side: FilmSidecar | null = null;
  /** The next moment of the warm list to draw. */
  let warmIdx = 0;
  let warmDone = false;
  /** The moment the film view draws at in the frame running now (warm-up), else null. */
  let warming: number | null = null;
  /** The first live frame's length spans the warm-up before it, so the watch skips it. */
  let skipSample = true;
  /** The video is paused because the view is parked, not because it ended or was told to. */
  let pausedByPark = false;
  let ended = false;
  let revealed = false;
  let gone = false;
  const watch = createFrameWatch();
  /** The frame time spent with no picture, ms, for the start limit. Null until the first tick, whose length is from before the film. */
  let waited: number | null = null;
  /** The view is parked now (the last tick's reading). */
  let parkedNow = false;
  /** The run's length, seconds, read once at the swap (null: no run), so a live frame's `over` allocates nothing. */
  let runDur: number | null = null;

  const vid = createVideo(el, opts.sources, {
    ended() {
      ended = true;
      // Live gets no more time once the video is out of film. With no live at all there is nothing to take over, so the state stays "video".
      if (host.live) state = filmStep(state, { kind: "ended" });
    },
    failed: (why) => off(why),
    seeked() {
      host.wake();
      // The hand-back's seek has landed: the video shows the moment live stopped at, and plays on (a parked view's stays still until it is back).
      if (state === "video-final") {
        vid.show(true);
        // `play()` on a video at its end starts it again from 0, so a seek that landed on the end stays there.
        if (vid.video.ended || (Number.isFinite(vid.video.duration) && vid.video.currentTime >= vid.video.duration - 1e-3)) ended = true;
        else if (parkedNow) pausedByPark = true;
        else play();
      }
    },
    ready: () => reveal(),
    playing: () => host.wake(),
  });

  function play(): void {
    vid.video.play().catch((e: unknown) => {
      const name = e instanceof DOMException ? e.name : "";
      // An interrupted play (a pause that came first) is no refusal.
      if (name !== "AbortError") off(`the browser would not play the video (${name || String(e)})`);
    });
  }

  /** Shows the video once its sidecar is checked and a frame is ready. */
  function reveal(): void {
    if (revealed || gone || side === null || vid.video.readyState < 2) return;
    revealed = true;
    vid.show(true);
  }

  /** The film's time, seconds: the run's own, else the page clock's. */
  function filmTime(): number {
    return host.runAt() ?? host.clock.t;
  }

  /** Lets live go on from `seconds`: the clock lets go there and the run is put there. */
  function release(seconds: number): void {
    host.clock.follow(null);
    host.clock.set(seconds);
    if (host.run()) {
      host.pinRun(seconds);
      host.pinRun(null);
    }
    host.redraw();
  }

  function off(why: string, quiet = false): void {
    if (gone) return;
    gone = true;
    const was = state;
    const at = vid.time();
    state = "off";
    vid.dispose();
    if (host.live && was !== "live") release(Math.min(at, host.run()?.dur ?? at));
    else host.clock.follow(null);
    if (!quiet) host.log(`film off: ${why}`);
  }

  // The sidecar says which moments to warm and whether the video belongs to this build.
  void (async () => {
    try {
      const [res, code] = await Promise.all([fetch(opts.sidecar), opts.code]);
      if (gone) return;
      if (!res.ok) return off(`the sidecar ${opts.sidecar} did not load (${res.status})`);
      const s = (await res.json()) as FilmSidecar;
      if (gone) return;
      if (!(s.take > 0) || !Array.isArray(s.warm) || !s.warm.every((w) => Number.isFinite(w) && w >= 0)) return off(`the sidecar ${opts.sidecar} is not a film sidecar`);
      if (!isFresh(s, code)) return off("the video is stale: it was recorded from other take code than this build's");
      side = s;
      if (s.warm.length === 0) warmDone = true;
      reveal();
    } catch (e) {
      off(`the sidecar could not be read (${e instanceof Error ? e.message : String(e)})`);
    }
  })();

  // Autoplay: the element has `autoplay` and `muted`, and `play()` says whether the browser allows it.
  play();

  /** The video holds still when the view is parked and goes on when it comes back. */
  function park(view: FilmViewInfo | null): void {
    const parked = view !== null && view.mode === "park";
    parkedNow = parked;
    if (parked && !vid.video.paused && !ended) {
      pausedByPark = true;
      vid.video.pause();
    } else if (!parked && pausedByPark) {
      pausedByPark = false;
      host.wake();
      if (!ended && state !== "live") play();
    }
  }

  /** True when the film is over: the run (or the clock, for a film with no run) stands at the take's end or the video's. Nothing is left to hand back. */
  function over(): boolean {
    const d = vid.video.duration;
    const end = Math.min(runDur ?? side?.take ?? Infinity, Number.isFinite(d) ? d : Infinity);
    return filmTime() >= end - END_SLACK;
  }

  function swap(at: number): void {
    runDur = host.run()?.dur ?? null;
    state = filmStep(state, { kind: "warm" });
    release(at);
    // The first live frame draws at the video's own moment (no step in it). The video goes in the same display frame, but only when
    // that frame drew: a view the scheduler holds, a lost context or a failed scene draws nothing, and the video stays until one does.
    if (host.frame(0, true)) {
      vid.show(false);
      vid.video.pause();
      skipSample = true;
      return;
    }
    state = "video";
    host.clock.follow(at);
  }

  function slow(): void {
    state = filmStep(state, { kind: "slow" });
    if (state !== "video-final") return;
    const at = filmTime();
    host.clock.follow(at);
    // The video shows the moment live stopped at: it is shown only once the seek has landed, so nothing shows a stale frame.
    vid.video.currentTime = at;
    ended = false;
  }

  return {
    el,
    state: () => state,
    drives: () => !gone && state !== "off",
    holds: () => (state === "video" || state === "video-final") && warming === null,
    warmAt: () => warming,
    resting: () => !gone && state !== "live" && (ended || (pausedByPark && revealed)),
    tick(_now, real, spanned) {
      if (gone) return;
      if (state === "live") {
        // A view whose scene failed draws nothing from now on, so the video takes its box back. A frame that drew asks nothing of the view.
        if (!host.frame(real, true) && host.view()?.mode === "failed") {
          host.log("the film view failed while live: the video takes over again");
          slow();
        } else if (skipSample) skipSample = false;
        else if (!spanned && !over() && watch.sample(real * 1000)) slow();
        return;
      }
      const view = host.view();
      const at = vid.time();
      host.clock.follow(at);
      park(view);
      waited = waited === null ? 0 : waited + (spanned ? 0 : real * 1000);
      if (!revealed && !ended && waited > START_LIMIT_MS) return off("the video showed no picture in time");
      if (state === "video" && host.live && warmDone && !vid.stalled() && view?.ready && view.mode === "update" && host.pendingDone()) {
        swap(at);
        return;
      }
      if (state === "video" && host.live && side !== null && revealed && !warmDone && view?.ready && view.mode === "update" && host.pendingDone()) {
        const w = side.warm[warmIdx] as number;
        warming = w;
        host.pinRun(w);
        let drew = false;
        try {
          drew = host.frame(real, true, w);
        } finally {
          warming = null;
        }
        if (drew && ++warmIdx >= side.warm.length) warmDone = true;
        return;
      }
      host.frame(real, host.others());
    },
    off,
    dispose() {
      off("disposed", true);
    },
  };
}
