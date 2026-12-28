import type { Page } from "playwright";
import type { Heard } from "./heard.js";
export declare const PLAYWRIGHT_MISSING = "stage-kit needs Playwright's Chromium. Install it with: pnpm add -D playwright && pnpm exec playwright install chromium";
export type OpenOpts = {
    viewport?: {
        width: number;
        height: number;
    };
    /** The page's device pixel ratio (default 1). */
    deviceScaleFactor?: number;
    /** Use the machine's graphics card instead of software WebGL, in a browser of its own (not the shared one). The film recorder uses it: a frame costs ~0.5 s there and ~4 s in software. */
    hardwareGl?: boolean;
    /** Scripts that run in every frame before any page script (Playwright's `addInitScript`). The gate puts its wrappers here. */
    initScripts?: string[];
    /** The visitor's system asks for reduced motion from before the page's first script (`prefers-reduced-motion`). `page.emulateMedia` changes it later. */
    reducedMotion?: boolean;
    /** What `openPage` waits for: the page and everything it loads (default), or only the page's first bytes, for a caller with a wait of its own. */
    wait?: "load" | "commit";
    /** Hears what breaks on the page, from before its first script. */
    heard?: Heard;
};
export type PageHandle = {
    page: Page;
    /** Calls `window.__stage[fn](...args)` in the page and returns the result. */
    stage<T>(fn: string, ...args: unknown[]): Promise<T>;
    close(): Promise<void>;
};
/** Closes the shared headless browser. The next `openPage` starts a new one. */
export declare function closeBrowser(): Promise<void>;
/** Opens `url` in headless Chromium, with software WebGL unless `opts.hardwareGl`. */
export declare function openPage(url: string, opts?: OpenOpts): Promise<PageHandle>;
