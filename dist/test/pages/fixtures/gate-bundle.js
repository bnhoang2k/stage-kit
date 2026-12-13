var __rewriteRelativeImportExtension = (this && this.__rewriteRelativeImportExtension) || function (path, preserveJsx) {
    if (typeof path === "string" && /^\.\.?\//.test(path)) {
        return path.replace(/\.(tsx)$|((?:\.d)?)((?:\.[^./]+?)?)\.([cm]?)ts$/i, function (m, tsx, d, ext, cm) {
            return tsx ? preserveJsx ? ".jsx" : ".js" : d && (!ext || !cm) ? m : (d + ext + "." + cm.toLowerCase() + "js");
        });
    }
    return path;
};
// Builds the seek fixture into two classic scripts that load from file://, which is where motion-kit's gate opens a page:
// `three.js` (three, as the global THREE) and `page.js` (the stage and the fixture, with its comments kept, because the gate's
// audit reads `// motion-kit:clock` markers from the script text). The bundler is the one vitest carries; it is found through
// vitest, so the repo adds no dependency for a test.
import { realpathSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
export async function loadBuild(root) {
    const vitest = realpathSync(path.dirname(createRequire(path.join(root, "package.json")).resolve("vitest/package.json")));
    const vite = path.join(vitest, "..", "vite", "dist", "node", "index.js");
    return (await import(__rewriteRelativeImportExtension(pathToFileURL(vite).href))).build;
}
/** Writes `three.js` and `page.js` into `outDir`. `root` is the repo root, built (`pnpm build`) so `dist/` holds the fixture. */
export async function bundle(root, outDir) {
    const build = await loadBuild(root);
    // The bundler drops ordinary comments, but keeps one that starts with `//!`. The audit reads its markers from the script text, so each
    // marker is turned into one of those before the bundler sees the file.
    const keepMarkers = { name: "keep-motion-kit-markers", transform: (code) => ({ code: code.replace(/\/\/ (motion-kit:(?:clock|not-motion))/g, "//! $1"), map: null }) };
    const base = { configFile: false, plugins: [keepMarkers], logLevel: "silent", root, build: { emptyOutDir: false, minify: false, outDir, copyPublicDir: false } };
    await build({
        ...base,
        build: { ...base.build, lib: { entry: path.join(root, "node_modules/three/build/three.module.js"), formats: ["iife"], name: "THREE", fileName: () => "three.js" } },
    });
    await build({
        ...base,
        build: {
            ...base.build,
            lib: { entry: path.join(root, "dist/test/pages/fixtures/seek.js"), formats: ["iife"], name: "StagePage", fileName: () => "page.js" },
            rollupOptions: { external: ["three"], output: { globals: { three: "THREE" } } },
        },
    });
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
