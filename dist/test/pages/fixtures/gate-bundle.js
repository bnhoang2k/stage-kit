var __rewriteRelativeImportExtension = (this && this.__rewriteRelativeImportExtension) || function (path, preserveJsx) {
    if (typeof path === "string" && /^\.\.?\//.test(path)) {
        return path.replace(/\.(tsx)$|((?:\.d)?)((?:\.[^./]+?)?)\.([cm]?)ts$/i, function (m, tsx, d, ext, cm) {
            return tsx ? preserveJsx ? ".jsx" : ".js" : d && (!ext || !cm) ? m : (d + ext + "." + cm.toLowerCase() + "js");
        });
    }
    return path;
};
// Builds the seek fixture into two classic scripts that load from file://, which is where motion-kit's gate opens a page:
// `three.js` (three, as the global THREE) and `page.js` (the stage and the fixture, with its clock markers put back, because the
// gate's audit reads `// motion-kit:clock` from the script text). The bundler is the one vitest carries; it is found through
// vitest, so the repo adds no dependency for a test.
import { realpathSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { createRequire, SourceMap } from "node:module";
import { pathToFileURL } from "node:url";
export async function loadBuild(root) {
    const vitest = realpathSync(path.dirname(createRequire(path.join(root, "package.json")).resolve("vitest/package.json")));
    const vite = path.join(vitest, "..", "vite", "dist", "node", "index.js");
    return (await import(__rewriteRelativeImportExtension(pathToFileURL(vite).href))).build;
}
const MARKER = /\/\/ (motion-kit:(?:clock|not-motion))\b/;
/**
 * Puts each `// motion-kit:` marker back on the bundled line its code went to. The bundler drops comments or moves them to another line, and the
 * audit reads a marker on the code's own line only. A line gets the marker only when all of its mapped code comes from lines that carry one, so
 * code the bundler joins to a marked line is never marked by accident.
 */
export function restoreMarkers(code, map) {
    const sources = new Map(map.sources.map((name, i) => [name, (map.sourcesContent[i] ?? "").split("\n")]));
    const lookup = new SourceMap(map);
    const out = code.split("\n").map((text, line) => {
        let marker;
        for (let col = 0; col < text.length; col++) {
            if (/\s/.test(text[col]))
                continue;
            const at = lookup.findEntry(line, col);
            // Before a line's first mapping, the lookup answers with an earlier line's: that text is the bundler's own.
            if (!("originalLine" in at) || at.generatedLine !== line)
                continue;
            const own = MARKER.exec(sources.get(at.originalSource)?.[at.originalLine] ?? "")?.[1];
            if (!own)
                return text;
            marker ??= own;
        }
        return marker ? `${text} // ${marker}` : text;
    });
    return out.join("\n");
}
/** Writes `three.js` and `page.js` into `outDir`. `root` is the repo root, built (`pnpm build`) so `dist/` holds the fixture. */
export async function bundle(root, outDir) {
    const build = await loadBuild(root);
    const base = { configFile: false, logLevel: "silent", root, build: { emptyOutDir: false, minify: false, outDir, copyPublicDir: false } };
    await build({
        ...base,
        build: { ...base.build, lib: { entry: path.join(root, "node_modules/three/build/three.module.js"), formats: ["iife"], name: "THREE", fileName: () => "three.js" } },
    });
    const built = (await build({
        ...base,
        build: {
            ...base.build,
            write: false,
            sourcemap: "hidden",
            lib: { entry: path.join(root, "dist/test/pages/fixtures/seek.js"), formats: ["iife"], name: "StagePage", fileName: () => "page.js" },
            rollupOptions: { external: ["three"], output: { globals: { three: "THREE" } } },
        },
    }));
    const page = built[0]?.output.find((o) => o.fileName === "page.js");
    if (!page?.code || !page.map)
        throw new Error("gate-bundle: the bundler gave no page.js with a source map");
    await writeFile(path.join(outDir, "page.js"), restoreMarkers(page.code, page.map));
}
/**
 * Builds the React fixture (`dist/test/pages/fixtures/react-flag.js`, React and three included) into one classic script, `outDir/page.js`. React
 * ships CommonJS only, so a module script cannot load it from node_modules. Development React, so its warnings reach the console.
 */
export async function bundleReact(root, outDir) {
    const build = await loadBuild(root);
    await build({
        configFile: false,
        logLevel: "silent",
        root,
        define: { "process.env.NODE_ENV": JSON.stringify("development") },
        build: {
            emptyOutDir: false,
            minify: false,
            outDir,
            copyPublicDir: false,
            lib: { entry: path.join(root, "dist/test/pages/fixtures/react-flag.js"), formats: ["iife"], name: "ReactFlag", fileName: () => "page.js" },
        },
    });
}
