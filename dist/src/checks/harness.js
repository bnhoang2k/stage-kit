export const PLAYWRIGHT_MISSING = "stage-kit needs Playwright's Chromium. Install it with: pnpm add -D playwright && pnpm exec playwright install chromium";
// Software WebGL flags, as paint-kit's harness uses them.
const GL_FLAGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--enable-webgl"];
let shared;
// The machine's graphics card: on a Mac, ANGLE over Metal. Headless Chromium picks software WebGL unless told.
const HARDWARE_GL_FLAGS = process.platform === "darwin" ? ["--use-gl=angle", "--use-angle=metal", "--ignore-gpu-blocklist", "--enable-webgl"] : ["--ignore-gpu-blocklist", "--enable-webgl"];
async function launch(headless, hardware = false) {
    let pw;
    try {
        pw = await import("playwright");
    }
    catch {
        throw new Error(PLAYWRIGHT_MISSING);
    }
    // sRGB output profile on every machine, so a rendered pixel is the CSS colour.
    return pw.chromium.launch({ headless, args: ["--force-color-profile=srgb", ...(hardware ? HARDWARE_GL_FLAGS : GL_FLAGS)] });
}
/** Closes the shared headless browser. The next `openPage` starts a new one. */
export async function closeBrowser() {
    const b = shared;
    shared = undefined;
    if (b)
        await (await b).close().catch(() => undefined);
}
/** Opens `url` in Chromium with software WebGL. Headless unless `opts.headless` is false. */
export async function openPage(url, opts = {}) {
    const headless = opts.headless ?? true;
    if (opts.hardwareGl)
        return openIn(await launch(headless, true), url, opts, true);
    if (!headless)
        return openIn(await launch(false), url, opts, true);
    if (!shared) {
        shared = launch(true);
        shared.catch(() => {
            shared = undefined;
        });
    }
    return openIn(await shared, url, opts, false);
}
async function openIn(browser, url, opts, ownsBrowser) {
    const context = await browser.newContext({ viewport: opts.viewport ?? { width: 1280, height: 720 }, deviceScaleFactor: opts.deviceScaleFactor ?? 1 });
    for (const script of opts.initScripts ?? [])
        await context.addInitScript(script);
    const page = await context.newPage();
    try {
        await page.goto(url, { waitUntil: "load" });
    }
    catch (e) {
        await context.close();
        if (ownsBrowser)
            await browser.close();
        throw e;
    }
    return {
        page,
        stage: (fn, ...args) => page.evaluate(([name, rest]) => {
            const stage = window.__stage;
            const f = stage?.[name];
            if (typeof f !== "function")
                throw new Error(`window.__stage.${name} is not a function`);
            return f(...rest);
        }, [fn, args]),
        close: async () => {
            await context.close();
            if (ownsBrowser)
                await browser.close();
        },
    };
}
