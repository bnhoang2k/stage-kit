import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
/**
 * The runtime half. An init script, run before any page script, keeps the page's `requestAnimationFrame`, `setTimeout` and `setInterval` in
 * `window.__stageOriginals` and puts a wrapper in their place. stage-kit's own clock calls go through `__stageOriginals` (`clock/raf.ts`), so a
 * wrapped call is a scene's or a page player's. The wrapper records the caller's file from the stack. A second wrapper on
 * `HTMLCanvasElement.getContext` records a WebGL context made by any file but the kit's: a scene that makes its own `WebGLRenderer`.
 * It reads the file names in the stack, so the page must load its scripts unminified and unbundled, as the kit's fixtures and bars do.
 */
export const OWN_LOOP_INIT = `(() => {
  if (window.__stageOriginals) return;
  const w = window;
  const originals = {
    requestAnimationFrame: w.requestAnimationFrame.bind(w),
    setTimeout: w.setTimeout.bind(w),
    setInterval: w.setInterval.bind(w),
  };
  w.__stageOriginals = originals;
  const loops = (w.__stageLoops = []);
  // The kit's own files: the built kit (dist/src) and the package in node_modules. Three's build is not the kit.
  const KIT = /\\/(?:dist\\/src|node_modules\\/stage-kit)\\//;
  const THREE = /\\/three(?:\\.module|\\.core)?(?:\\.min)?\\.js/;
  // The URLs in the stack, innermost first. A frame with no URL is the gate's own evaluate, or the browser's.
  const files = () => {
    const out = [];
    for (const line of String(new Error().stack).split("\\n").slice(1)) {
      const m = /((?:https?|file):\\/\\/[^\\s)]+?):\\d+:\\d+\\)?\\s*$/.exec(line);
      if (m) out.push(m[1]);
    }
    return out;
  };
  for (const name of ["requestAnimationFrame", "setTimeout", "setInterval"]) {
    const real = originals[name];
    w[name] = function (...args) {
      const f = files()[0];
      if (f) loops.push({ kind: name, file: f });
      return real(...args);
    };
  }
  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
    if (typeof type === "string" && /webgl/.test(type)) {
      // The first file in the stack that is not three's: the one that asked three for a renderer.
      const f = files().find((u) => !THREE.test(u));
      if (f && !KIT.test(f)) loops.push({ kind: "WebGLRenderer", file: f });
    }
    return getContext.call(this, type, ...rest);
  };
})();`;
const pathOf = (url) => {
    try {
        return new URL(url).pathname;
    }
    catch {
        return url;
    }
};
/** True when `file` (a URL path or a file path) is the listed exemption's file. */
const matches = (file, ex) => file.endsWith("/" + ex.file.replace(/^[./]+/, "")) || file === ex.file;
/**
 * Runtime check: after the page's scenes have run, lists each call the wrapper saw. Each distinct file and kind is one failure line,
 * with the number of calls, naming the caller's file.
 */
export const check = {
    name: "own-loop",
    subject: "page",
    watch(ctx) {
        // The calls each page of the walk made (one page for each log stop), as its last stop read them.
        const pages = new Map();
        return {
            async visit({ page, read }) {
                pages.set(page, await read(() => window.__stageLoops ?? [], null));
            },
            found() {
                const counts = new Map();
                for (const l of [...pages.values()].flat()) {
                    const file = pathOf(l.file);
                    const ex = ctx.exemptions.find((e) => matches(file, e));
                    if (ex) {
                        ctx.usedExemptions.add(ex);
                        continue;
                    }
                    const key = `${l.kind} ${file}`;
                    counts.set(key, (counts.get(key) ?? 0) + 1);
                }
                const failures = [...counts].map(([key, n]) => {
                    const [kind, file] = key.split(" ");
                    return `own-loop: ${file} called ${kind} (${n} time${n === 1 ? "" : "s"}); the stage owns the loop, the renderer and the timers`;
                });
                return { failures };
            },
        };
    },
};
// ---- the static half ----
/** The calls a source file may not make unmarked. */
const PATTERNS = [
    { name: "requestAnimationFrame", re: /\brequestAnimationFrame\b/ },
    { name: "setTimeout", re: /\bsetTimeout\b/ },
    { name: "setInterval", re: /\bsetInterval\b/ },
    { name: "performance.now", re: /\bperformance\.now\b/ },
    { name: "Date.now", re: /\bDate\.now\b/ },
    { name: "new WebGLRenderer", re: /\bnew\s+(?:THREE\.)?WebGLRenderer\b/ },
];
/** The two markers that let a line through: a read of the stage's clock, and a use that is no motion. */
const MARKERS = ["// motion-kit:clock", "// motion-kit:not-motion"];
const EXTENSIONS = new Set([".ts", ".tsx", ".js"]);
/** Tests, stories and browser-test helpers: a page never loads them, so their timers are no scene's. */
const NOT_PAGE = /\.(?:test|spec|stories|browser)\.[^.]+$/;
const SKIP_DIRS = new Set(["node_modules", ".git", "dist", ".next", "out"]);
function* walkFiles(dir) {
    for (const name of readdirSync(dir)) {
        if (SKIP_DIRS.has(name))
            continue;
        const full = path.join(dir, name);
        const info = statSync(full);
        if (info.isDirectory())
            yield* walkFiles(full);
        else if (EXTENSIONS.has(path.extname(name)) && !NOT_PAGE.test(name))
            yield full;
    }
}
/**
 * Static check: scans every `.ts`, `.tsx` and `.js` file under `dir` for the calls in `PATTERNS`. A use passes only when its line carries
 * a marker or its file is on `exemptions` (paths relative to `dir`); an exemption that let a use through goes into `used`. Tests, stories and
 * browser-test helpers are left out. A folder with no file to scan fails. Comment-only lines and the comment tail of a code line are not code. `label`, when given, goes before each
 * file's path in a failure (the folder as named, when the gate scans more than one).
 */
export function scanSource(dir, exemptions, label = "", used = new Set()) {
    const failures = [];
    let inBlock = false;
    let files = 0;
    for (const file of walkFiles(dir)) {
        files++;
        const rel = path.relative(dir, file).split(path.sep).join("/");
        const ex = exemptions.find((e) => matches("/" + rel, e));
        inBlock = false;
        readFileSync(file, "utf8")
            .split("\n")
            .forEach((line, i) => {
            if (MARKERS.some((m) => line.includes(m)))
                return;
            // Drop block comments (a line inside one, or the part of a line), then the `//` tail.
            let code = line;
            if (inBlock) {
                const end = code.indexOf("*/");
                if (end < 0)
                    return;
                inBlock = false;
                code = code.slice(end + 2);
            }
            for (let at = code.indexOf("/*"); at >= 0; at = code.indexOf("/*")) {
                const end = code.indexOf("*/", at + 2);
                if (end < 0) {
                    inBlock = true;
                    code = code.slice(0, at);
                    break;
                }
                code = code.slice(0, at) + code.slice(end + 2);
            }
            code = code.replace(/\/\/.*$/, "");
            for (const p of PATTERNS) {
                if (!p.re.test(code))
                    continue;
                if (ex)
                    used.add(ex);
                else
                    failures.push(`own-loop: ${label}${rel}:${i + 1} uses ${p.name} with no motion-kit:clock or motion-kit:not-motion marker`);
            }
        });
    }
    if (files === 0)
        failures.push(`own-loop: ${label || "the --source folder "}holds no ${[...EXTENSIONS].join(", ")} file of a page, so nothing was scanned`);
    return { failures };
}
