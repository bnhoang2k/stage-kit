import type { Browser, Page } from "playwright";

export const PLAYWRIGHT_MISSING =
  "stage-kit needs Playwright's Chromium. Install it with: pnpm add -D playwright && pnpm exec playwright install chromium";

export type OpenOpts = {
  headless?: boolean;
  viewport?: { width: number; height: number };
  /** The page's device pixel ratio (default 1). */
  deviceScaleFactor?: number;
  /** Use the machine's graphics card instead of software WebGL, in a browser of its own (not the shared one). The film recorder uses it: a frame costs ~0.5 s there and ~4 s in software. */
  hardwareGl?: boolean;
  /** Scripts that run in every frame before any page script (Playwright's `addInitScript`). The gate puts its wrappers here. */
  initScripts?: string[];
};

export type PageHandle = {
  page: Page;
  /** Calls `window.__stage[fn](...args)` in the page and returns the result. */
  stage<T>(fn: string, ...args: unknown[]): Promise<T>;
  close(): Promise<void>;
};

// Software WebGL flags, as paint-kit's harness uses them.
const GL_FLAGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--enable-webgl"];

let shared: Promise<Browser> | undefined;

// The machine's graphics card: on a Mac, ANGLE over Metal. Headless Chromium picks software WebGL unless told.
const HARDWARE_GL_FLAGS = process.platform === "darwin" ? ["--use-gl=angle", "--use-angle=metal", "--ignore-gpu-blocklist", "--enable-webgl"] : ["--ignore-gpu-blocklist", "--enable-webgl"];

async function launch(headless: boolean, hardware = false): Promise<Browser> {
  let pw: typeof import("playwright");
  try {
    pw = await import("playwright");
  } catch {
    throw new Error(PLAYWRIGHT_MISSING);
  }
  // sRGB output profile on every machine, so a rendered pixel is the CSS colour.
  return pw.chromium.launch({ headless, args: ["--force-color-profile=srgb", ...(hardware ? HARDWARE_GL_FLAGS : GL_FLAGS)] });
}

/** Closes the shared headless browser. The next `openPage` starts a new one. */
export async function closeBrowser(): Promise<void> {
  const b = shared;
  shared = undefined;
  if (b) await (await b).close().catch(() => undefined);
}

/** Opens `url` in Chromium with software WebGL. Headless unless `opts.headless` is false. */
export async function openPage(url: string, opts: OpenOpts = {}): Promise<PageHandle> {
  const headless = opts.headless ?? true;
  if (opts.hardwareGl) return openIn(await launch(headless, true), url, opts, true);
  if (!headless) return openIn(await launch(false), url, opts, true);
  if (!shared) {
    shared = launch(true);
    shared.catch(() => {
      shared = undefined;
    });
  }
  return openIn(await shared, url, opts, false);
}

async function openIn(browser: Browser, url: string, opts: OpenOpts, ownsBrowser: boolean): Promise<PageHandle> {
  const context = await browser.newContext({ viewport: opts.viewport ?? { width: 1280, height: 720 }, deviceScaleFactor: opts.deviceScaleFactor ?? 1 });
  for (const script of opts.initScripts ?? []) await context.addInitScript(script);
  const page = await context.newPage();
  try {
    await page.goto(url, { waitUntil: "load" });
  } catch (e) {
    await context.close();
    if (ownsBrowser) await browser.close();
    throw e;
  }
  return {
    page,
    stage: <T>(fn: string, ...args: unknown[]) =>
      page.evaluate(
        ([name, rest]) => {
          const stage = (window as unknown as { __stage?: Record<string, (...a: unknown[]) => unknown> }).__stage;
          const f = stage?.[name as string];
          if (typeof f !== "function") throw new Error(`window.__stage.${name as string} is not a function`);
          return f(...(rest as unknown[]));
        },
        [fn, args] as const,
      ) as Promise<T>,
    close: async () => {
      await context.close();
      if (ownsBrowser) await browser.close();
    },
  };
}
