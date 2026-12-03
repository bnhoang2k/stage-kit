import type { Check } from "./check.js";
/**
 * An init script that wraps the context's draw and clear calls. A call counts as a screen write when a scene call is running
 * (`__stage.inScene()` names the view) and the framebuffer bound is the canvas's own (binding null). The stage's composite and finishing pass
 * run between scene calls, so they never count. Counts go into `window.__stageScreenWrites`, by view id.
 */
export declare const SCREEN_WRITES_INIT = "(() => {\n  const hits = (window.__stageScreenWrites = {});\n  for (const C of [window.WebGL2RenderingContext, window.WebGLRenderingContext]) {\n    if (!C) continue;\n    const getParameter = C.prototype.getParameter;\n    for (const name of [\"drawArrays\", \"drawElements\", \"drawArraysInstanced\", \"drawElementsInstanced\", \"drawRangeElements\", \"clear\", \"blitFramebuffer\"]) {\n      const real = C.prototype[name];\n      if (!real) continue;\n      C.prototype[name] = function (...args) {\n        const view = window.__stage && window.__stage.inScene && window.__stage.inScene();\n        if (view && getParameter.call(this, this.FRAMEBUFFER_BINDING) === null) hits[view] = (hits[view] || 0) + 1;\n        return real.apply(this, args);\n      };\n    }\n  }\n})();";
/**
 * Passes when no scene call drew to the screen's framebuffer while the page ran through every scroll stop. With `--log` the walk plays the log first
 * (`walk`), so a view an input opens is run too. `tested`: the wanted views exercised at some stop (`exercised`).
 */
export declare const check: Check;
