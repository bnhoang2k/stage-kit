import type { Check, Exemption, Finding } from "./check.js";
/**
 * The runtime half. An init script, run before any page script, keeps the page's `requestAnimationFrame`, `setTimeout` and `setInterval` in
 * `window.__stageOriginals` and puts a wrapper in their place. stage-kit's own clock calls go through `__stageOriginals` (`clock/raf.ts`), so a
 * wrapped call is a scene's or a page player's. The wrapper records the caller's file from the stack. A second wrapper on
 * `HTMLCanvasElement.getContext` records a WebGL context made by any file but the kit's: a scene that makes its own `WebGLRenderer`.
 * It reads the file names in the stack, so the page must load its scripts unminified and unbundled, as the kit's fixtures and bars do.
 */
export declare const OWN_LOOP_INIT = "(() => {\n  if (window.__stageOriginals) return;\n  const w = window;\n  const originals = {\n    requestAnimationFrame: w.requestAnimationFrame.bind(w),\n    setTimeout: w.setTimeout.bind(w),\n    setInterval: w.setInterval.bind(w),\n  };\n  w.__stageOriginals = originals;\n  const loops = (w.__stageLoops = []);\n  // The kit's own files: the built kit (dist/src) and the package in node_modules. Three's build is not the kit.\n  const KIT = /\\/(?:dist\\/src|node_modules\\/stage-kit)\\//;\n  const THREE = /\\/three(?:\\.module|\\.core)?(?:\\.min)?\\.js/;\n  // The URLs in the stack, innermost first. A frame with no URL is the gate's own evaluate, or the browser's.\n  const files = () => {\n    const out = [];\n    for (const line of String(new Error().stack).split(\"\\n\").slice(1)) {\n      const m = /((?:https?|file):\\/\\/[^\\s)]+?):\\d+:\\d+\\)?\\s*$/.exec(line);\n      if (m) out.push(m[1]);\n    }\n    return out;\n  };\n  for (const name of [\"requestAnimationFrame\", \"setTimeout\", \"setInterval\"]) {\n    const real = originals[name];\n    w[name] = function (...args) {\n      const f = files()[0];\n      if (f) loops.push({ kind: name, file: f });\n      return real(...args);\n    };\n  }\n  const getContext = HTMLCanvasElement.prototype.getContext;\n  HTMLCanvasElement.prototype.getContext = function (type, ...rest) {\n    if (typeof type === \"string\" && /webgl/.test(type)) {\n      // The first file in the stack that is not three's: the one that asked three for a renderer.\n      const f = files().find((u) => !THREE.test(u));\n      if (f && !KIT.test(f)) loops.push({ kind: \"WebGLRenderer\", file: f });\n    }\n    return getContext.call(this, type, ...rest);\n  };\n})();";
/**
 * Runtime check: after the page's scenes have run, lists each call the wrapper saw. Each distinct file and kind is one failure line,
 * with the number of calls, naming the caller's file.
 */
export declare const check: Check;
/**
 * Static check: scans every `.ts`, `.tsx` and `.js` file under `dir` for the calls in `PATTERNS`. A use passes only when its line carries
 * a marker or its file is on `exemptions` (paths relative to `dir`); an exemption that let a use through goes into `used`. Tests, stories and
 * browser-test helpers are left out. A folder with no file to scan fails. Comment-only lines and the comment tail of a code line are not code. `label`, when given, goes before each
 * file's path in a failure (the folder as named, when the gate scans more than one).
 */
export declare function scanSource(dir: string, exemptions: readonly Exemption[], label?: string, used?: Set<Exemption>): Finding;
