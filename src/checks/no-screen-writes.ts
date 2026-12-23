import type { Check } from "./check.js";
import { exercised, readState } from "./check.js";

/**
 * An init script that wraps the context's draw and clear calls. A call counts as a screen write when a scene call is running
 * (`__stage.inScene()` names the view) and the framebuffer bound is the canvas's own (binding null). The stage's composite and finishing pass
 * run between scene calls, so they never count. Counts go into `window.__stageScreenWrites`, by view id.
 */
export const SCREEN_WRITES_INIT = `(() => {
  const hits = (window.__stageScreenWrites = {});
  for (const C of [window.WebGL2RenderingContext, window.WebGLRenderingContext]) {
    if (!C) continue;
    const getParameter = C.prototype.getParameter;
    for (const name of ["drawArrays", "drawElements", "drawArraysInstanced", "drawElementsInstanced", "drawRangeElements", "clear", "blitFramebuffer"]) {
      const real = C.prototype[name];
      if (!real) continue;
      C.prototype[name] = function (...args) {
        const view = window.__stage && window.__stage.inScene && window.__stage.inScene();
        if (view && getParameter.call(this, this.FRAMEBUFFER_BINDING) === null) hits[view] = (hits[view] || 0) + 1;
        return real.apply(this, args);
      };
    }
  }
})();`;

/**
 * Passes when no scene call drew to the screen's framebuffer while the page ran through every scroll stop. With `--log` the walk plays the log first
 * (`walk`), so a view an input opens is run too. `tested`: the wanted views exercised at some stop (`exercised`).
 */
export const check: Check = {
  name: "no-screen-writes",
  subject: "view",
  async run(ctx) {
    // The most each view drew, over every page the walk opened (one per log stop): each page counts from its own start.
    const hits = new Map<string, number>();
    const tested = new Set<string>();
    await ctx.walk(async (h) => {
      const now = await h.page.evaluate(() => ({ ...((window as unknown as { __stageScreenWrites?: Record<string, number> }).__stageScreenWrites ?? {}) }));
      for (const [view, n] of Object.entries(now)) hits.set(view, Math.max(n, hits.get(view) ?? 0));
      const s = await readState(h);
      for (const v of s.views) if (ctx.wants(v.id) && exercised(s, v.id)) tested.add(v.id);
    });
    return {
      failures: [...hits].filter(([view]) => ctx.wants(view)).map(
        ([view, n]) => `no-screen-writes: scene "${view}" drew to the screen's framebuffer (${n} draw call${n === 1 ? "" : "s"}); render into the target the stage hands it`,
      ),
      tested: [...tested],
    };
  },
};
