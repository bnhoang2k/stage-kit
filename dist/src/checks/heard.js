/** What a page shows or runs, by the browser's word for how it is loaded. */
const PART_TYPES = new Set(["script", "stylesheet", "image", "media", "font", "document", "texttrack"]);
/** What a page shows or runs, by the file's name: three.js fetches its models, textures and lights as plain data. */
const PART_FILES = /\.(?:glb|gltf|bin|drc|obj|mtl|fbx|dae|3ds|3mf|vrm|pcd|stl|ply|usdz|hdr|exr|ktx2?|basis|dds|png|jpe?g|webp|avif|gif|svg|tga|tiff?|cube|wasm|mp3|ogg|wav|m4a|mp4|webm|woff2?|ttf|otf|js|mjs|css)$/i;
/** Files that the host adds to a site it serves, so they are never beside the page. */
const FROM_HOST = /^\/_vercel\//;
/**
 * What broke on the pages a run opened, one line each: the gate must not say "passed" for a page that lost a part of itself while no check looked at it.
 * `failures`: an error the page threw and nothing caught, an error the kit or three.js logged (a scene, a hand-off or a binding that broke and was taken
 * down, a shader that does not compile), and a part of the page (a script, a picture, a font, a film, a model) that it asks the gate's own server for and
 * that is not there. `warnings`: what may be meant so: an error the page logged itself, data it fetched and may do without, and a file from another server.
 */
export class Heard {
    /** By line without the "under reduced motion" tail; true while only a page under reduced motion has said it. */
    #failures = new Map();
    #warnings = new Map();
    /** Listens to `page` from now on. `own`: the address of the gate's server. `reduced`: the page is opened as a visitor who wants less motion. */
    listen(page, own, reduced) {
        const add = (to, line) => void to.set(line, reduced && (to.get(line) ?? true));
        const first = (text) => text.split("\n")[0].trim();
        page.on("pageerror", (e) => {
            // Something stopped on purpose (a cancelled animation, a play() that a pause cut short) rejects with this name, and an observer that has more to
            // report next frame says so as an error. Neither broke anything.
            if (e.name === "AbortError" || /^(?:AbortError\b|ResizeObserver loop )/.test(e.message))
                return;
            add(this.#failures, `the page threw an error that nothing caught: ${first(e.message)}`);
        });
        page.on("console", (m) => {
            if (m.type() !== "error")
                return;
            const text = first(m.text());
            // The browser's own line for a file that did not come: told below, with the file's name.
            if (text.startsWith("Failed to load resource"))
                return;
            if (/^(?:stage-kit: |THREE\.)/.test(text))
                add(this.#failures, `the page logged ${text}`);
            else
                add(this.#warnings, `the page logged an error: ${text}`);
        });
        const missing = (url, type, why) => {
            const { origin, pathname } = new URL(url);
            if (pathname === "/favicon.ico")
                return;
            const mine = origin === own;
            const part = (PART_TYPES.has(type) || PART_FILES.test(pathname)) && !FROM_HOST.test(pathname);
            add(mine && part ? this.#failures : this.#warnings, `the page asks for ${mine ? pathname : origin + pathname}, which did not load (${why})`);
        };
        page.on("response", (r) => {
            if (r.status() >= 400)
                missing(r.url(), r.request().resourceType(), String(r.status()));
        });
        page.on("requestfailed", (r) => {
            const why = r.failure()?.errorText ?? "failed";
            // A load the page or the gate ended, such as one still under way when the page closed.
            if (why !== "net::ERR_ABORTED" && /^https?:/.test(r.url()))
                missing(r.url(), r.resourceType(), why);
        });
    }
    get failures() {
        return Heard.#lines(this.#failures);
    }
    get warnings() {
        return Heard.#lines(this.#warnings);
    }
    static #lines(from) {
        return [...from].map(([line, reduced]) => `page: ${line}${reduced ? " (under reduced motion only)" : ""}`);
    }
}
