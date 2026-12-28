import { type SourceMapPayload } from "node:module";
type Build = (config: Record<string, unknown>) => Promise<unknown>;
export declare function loadBuild(root: string): Promise<Build>;
/**
 * Puts each `// motion-kit:` marker back on the bundled line its code went to. The bundler drops comments or moves them to another line, and the
 * audit reads a marker on the code's own line only. A line gets the marker only when all of its mapped code comes from lines that carry one, so
 * code the bundler joins to a marked line is never marked by accident.
 */
export declare function restoreMarkers(code: string, map: SourceMapPayload): string;
/** Writes `three.js` and `page.js` into `outDir`. `root` is the repo root, built (`pnpm build`) so `dist/` holds the fixture. */
export declare function bundle(root: string, outDir: string): Promise<void>;
/**
 * Builds the React fixture (`dist/test/pages/fixtures/react-flag.js`, React and three included) into one classic script, `outDir/page.js`. React
 * ships CommonJS only, so a module script cannot load it from node_modules. Development React, so its warnings reach the console.
 */
export declare function bundleReact(root: string, outDir: string): Promise<void>;
export {};
