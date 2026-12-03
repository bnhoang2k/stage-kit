type Build = (config: Record<string, unknown>) => Promise<unknown>;
export declare function loadBuild(root: string): Promise<Build>;
/** Writes `three.js` and `page.js` into `outDir`. `root` is the repo root, built (`pnpm build`) so `dist/` holds the fixture. */
export declare function bundle(root: string, outDir: string): Promise<void>;
/**
 * Builds the React fixture (`dist/test/pages/fixtures/react-flag.js`, React and three included) into one classic script, `outDir/page.js`. React
 * ships CommonJS only, so a module script cannot load it from node_modules. Development React, so its warnings reach the console.
 */
export declare function bundleReact(root: string, outDir: string): Promise<void>;
export {};
