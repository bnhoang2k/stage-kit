import { kitFrame } from "../clock/raf.js";

/** What this file uses of `EXT_disjoint_timer_query_webgl2`. TypeScript's own library has no type for it. */
type TimerExt = { TIME_ELAPSED_EXT: number; QUERY_COUNTER_BITS_EXT: number; GPU_DISJOINT_EXT: number };

/** One timed run: the view it was timed for, and its ms on the graphics card. */
export type LensTime = { view: string; ms: number };

export type GpuTimer = {
  /** Turns the timing on or off. False when there is no timer of a graphics card; it then stays off. Off throws away the times nobody read. */
  on(on: boolean): boolean;
  /** Runs `run`, and while the timing is on, times what it draws on the graphics card, for view `view`. */
  timed(view: string, run: () => void): void;
  /**
   * The time of each run since the timing went on or since the last call, in the order they started. A run whose time cannot be trusted has none, so
   * the list can be shorter than the runs were.
   */
  times(): Promise<LensTime[]>;
  /** The WebGL context was lost: its queries went with it, and are never answered. */
  lost(): void;
};

/**
 * Times runs of drawing on the graphics card, one query each, for the test hooks `lensTiming` and `lensTimes`. Off (the start), `timed` only runs.
 *
 * WebGL runs one such query at a time. Runs that follow each other each get their own. A run inside another (a lens drawn by another lens's
 * join) gets none: the outer one's time holds it, under the outer one's view. A run that throws gives no time, since it did not draw all it should.
 *
 * A card may take the work in batches and time whole ones: on a Mac, scene drawing just before a run landed in the run's time. So the card is made to
 * finish all it has before the query (`settle`), which slows the page while the timing is on and changes no picture. It does so again after the
 * query, for a card that batches a run with what follows it: the Mac measured does not, once the wait before is there.
 *
 * `software`: WebGL draws on the processor. Chromium offers the same timer there, but its times say nothing of a graphics card, so it counts as none.
 */
export function createGpuTimer(gl: WebGL2RenderingContext, software: boolean, nextFrame: () => Promise<unknown> = () => new Promise((r) => kitFrame(r))): GpuTimer {
  let timing = false;
  /** The runs nobody has read yet, each with the `breaks` it was timed in. */
  let runs: { query: WebGLQuery; at: number; view: string }[] = [];
  /** How often the times so far became worthless: the driver marked them (it slowed the card's clock, say), or the context was lost. */
  let breaks = 0;
  /** How many contexts were lost: a query belongs to the context it was made in. */
  let losses = 0;
  /** Asked for each time: after a lost context the old extension is dead, and the browser keeps a live one. */
  const timer = (): TimerExt | null => (software ? null : (gl.getExtension("EXT_disjoint_timer_query_webgl2") as TimerExt | null));
  const free = (all: typeof runs): void => {
    for (const r of all) gl.deleteQuery(r.query);
  };
  /** One pixel of the timer's own, to draw and read back. */
  let pixel: { frame: WebGLFramebuffer; store: WebGLRenderbuffer } | null = null;
  /**
   * Waits until the card has done all it was given, by reading a pixel back. With `flush` or `finish` in its place, a large draw beside a small one
   * still landed in the small one's time (measured in Chromium on a Mac). The pixel is drawn first, so that it is the last of the work. Three.js
   * remembers what it bound, so all is put back.
   */
  const settle = (): void => {
    // A run can lose the context. There is then nothing to wait for, and no state to read.
    if (gl.isContextLost()) return;
    const [draw, read, mask, cut] = [gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING), gl.getParameter(gl.READ_FRAMEBUFFER_BINDING), gl.getParameter(gl.COLOR_WRITEMASK), gl.isEnabled(gl.SCISSOR_TEST)];
    // Three.js leaves one bound while it reads a target asynchronously, and reading into an array is then an error.
    const pack = gl.getParameter(gl.PIXEL_PACK_BUFFER_BINDING) as WebGLBuffer | null;
    if (pixel) gl.bindFramebuffer(gl.FRAMEBUFFER, pixel.frame);
    else {
      pixel = { frame: gl.createFramebuffer(), store: gl.createRenderbuffer() };
      gl.bindFramebuffer(gl.FRAMEBUFFER, pixel.frame);
      gl.bindRenderbuffer(gl.RENDERBUFFER, pixel.store);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, 1, 1);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, pixel.store);
      gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    }
    gl.disable(gl.SCISSOR_TEST);
    gl.colorMask(true, true, true, true);
    gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pack);
    if (cut) gl.enable(gl.SCISSOR_TEST);
    gl.colorMask(...(mask as [boolean, boolean, boolean, boolean]));
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, draw as WebGLFramebuffer | null);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, read as WebGLFramebuffer | null);
  };
  return {
    on(on) {
      const ext = timer();
      // A timer of 0 bits is there in name only.
      const can = ext !== null && (gl.getQuery(ext.TIME_ELAPSED_EXT, ext.QUERY_COUNTER_BITS_EXT) as number) > 0;
      // Reading the mark clears it: one from before says nothing of the runs to come, only of those a call still waits for.
      if (on && can && !timing && gl.getParameter(ext.GPU_DISJOINT_EXT)) breaks++;
      timing = on && can;
      if (!timing) {
        free(runs);
        runs = [];
        gl.deleteFramebuffer(pixel?.frame ?? null);
        gl.deleteRenderbuffer(pixel?.store ?? null);
        pixel = null;
      }
      return can;
    },
    timed(view, run) {
      const ext = timing ? timer() : null;
      const query = ext && gl.getQuery(ext.TIME_ELAPSED_EXT, gl.CURRENT_QUERY) === null ? gl.createQuery() : null;
      if (!ext || !query) return run();
      settle();
      gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
      let whole = false;
      try {
        run();
        whole = true;
      } finally {
        gl.endQuery(ext.TIME_ELAPSED_EXT);
        if (whole) runs.push({ query, at: breaks, view });
        else gl.deleteQuery(query);
      }
      settle();
    },
    async times() {
      const [mine, context] = [runs, losses];
      runs = [];
      gl.flush();
      const waits = (): boolean => !gl.isContextLost() && mine.some((r) => r.at === breaks && !gl.getQueryParameter(r.query, gl.QUERY_RESULT_AVAILABLE));
      while (waits()) await nextFrame();
      const ext = timer();
      // The mark covers every run since it was last read, so also those another call waits for.
      if (ext && gl.getParameter(ext.GPU_DISJOINT_EXT)) breaks++;
      const good = gl.isContextLost() ? [] : mine.filter((r) => r.at === breaks);
      const times = good.map((r) => ({ view: r.view, ms: (gl.getQueryParameter(r.query, gl.QUERY_RESULT) as number) / 1e6 }));
      if (context === losses) free(mine);
      return times;
    },
    lost() {
      breaks++;
      losses++;
      runs = [];
      pixel = null;
    },
  };
}
