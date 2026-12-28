import { createStage } from "../../../src/index.js";
const q = new URLSearchParams(location.search);
const num = (name) => Number(q.get(name) ?? 0);
if (q.get("boom") === "throw")
    throw new Error("boom before the view");
if (q.get("boom") === "reject") {
    void Promise.reject(new Error("boom in a promise"));
    await new Promise(() => undefined);
}
if (q.has("reduced"))
    document.documentElement.dataset["motion"] = "reduced";
/** The hand-off's length, s. */
const DUR = 1.5;
/** The cue under ?hold, s. */
const HOLD = 2;
/** The time one janked update holds the thread, ms: well past the slow watch's 20 ms. */
const BUSY = 40;
/** The time the first picture holds the thread under ?stall, ms: past a long task's 100 ms. */
const STALL = 150;
const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve())); // motion-kit:not-motion
let frames = 0;
const count = () => {
    frames++;
    requestAnimationFrame(count); // motion-kit:not-motion
};
requestAnimationFrame(count); // motion-kit:not-motion
/**
 * What the test reads: the frames gone by at the first picture, at the first `same` of the last end side, and when the page's own last work was
 * done, and the time of that first draw.
 */
const play = { first: null, firstAt: 0, end: null, done: null, ends: 0, slowAt: null, lens: q.get("lens"), frames: () => frames };
window.__play = play;
function hold(ms) {
    const until = performance.now() + ms; // motion-kit:not-motion
    while (performance.now() < until)
        ; // motion-kit:not-motion
}
/** Runs `fn` after `s` seconds. */
function after(s, fn) {
    const until = performance.now() + s * 1000; // motion-kit:not-motion
    const wait = () => {
        if (performance.now() < until)
            requestAnimationFrame(wait); // motion-kit:not-motion
        else
            fn();
    };
    requestAnimationFrame(wait); // motion-kit:not-motion
}
function picture() {
    if (play.first !== null)
        return;
    play.first = frames;
    play.firstAt = performance.now(); // motion-kit:not-motion
    atFirstPicture();
    if (q.has("stall"))
        hold(STALL);
}
/** The end side of the first hand-off has ended: the page's later work starts. */
let ended = false;
function scene(ctx, side) {
    const THREE = ctx.THREE;
    const empty = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera();
    let p = 0;
    let endedAt = null;
    let rested = false;
    return {
        camera,
        enter(v) {
            p = v;
        },
        update(s) {
            if (s.slow && play.slowAt === null)
                play.slowAt = s.t;
            if (side === "to" && p >= 1 && endedAt === null) {
                endedAt = s.t;
                play.ends++;
                if (!ended) {
                    ended = true;
                    atFirstEnd();
                }
            }
            const played = q.has("hold") || q.has("still") || (side === "only" && (q.has("start") || q.has("throw")));
            const moving = q.has("endless") || q.has("restless") || (!played && (endedAt === null || s.t < endedAt + num("tail")));
            if (side === "to" && !moving && !rested) {
                rested = true;
                play.end = frames;
            }
            if (side === "to" && moving && q.has("jank") && s.t >= num("jank"))
                hold(BUSY);
            const throwing = q.has("hold") ? side === "only" : side === "to";
            if (throwing && q.has("throw") && s.t >= num("throw"))
                throw new Error("boom mid play");
            return { same: !moving };
        },
        render(target) {
            picture();
            ctx.renderer.setRenderTarget(target);
            ctx.renderer.render(empty, camera);
        },
        dispose() { },
    };
}
const through = {
    id: "go",
    dur: DUR,
    create: (ctx) => ({
        render({ out }) {
            picture();
            ctx.renderer.setRenderTarget(out);
            ctx.renderer.clear();
        },
    }),
};
const stage = createStage({});
const animated = q.has("css");
const cue = (dur) => ({ id: "wait", role: "lead", start: 0, dur, ease: "linear", src: "test", motion: "m", rel: "none" });
// The ?css page binds an element to a cue, so the stage counts that element's CSS animations.
const cues = q.has("hold") ? [cue(HOLD)] : animated ? [cue(0.01)] : [];
if (q.has("below"))
    document.getElementById("v").style.top = "6000px";
let made = null;
const view = stage.view(document.getElementById("v"), {
    id: "v",
    cost: "light",
    sheet: { scene: "v", beats: [{ id: "only", drive: "time", cues }] },
    async create(ctx) {
        made = ctx;
        const until = performance.now() + num("late"); // motion-kit:not-motion
        do
            await frame();
        while (performance.now() < until); // motion-kit:not-motion
        if (!["hold", "still", "restless", "start"].some((name) => q.has(name)))
            begin();
        return scene(ctx, "only");
    },
});
/** Starts the hand-off, or another one in its place. */
function begin() {
    const ctx = made;
    void stage.handoff(view, { kind: "scene", scene: scene(ctx, "from") }, { kind: "scene", scene: scene(ctx, "to") }, through);
}
const bound = document.getElementById("css");
if (animated)
    stage.bind(bound, "v", "wait", () => undefined);
// A player that is busy until the page's last work: the stage does not rest while its `rest()` says no.
let busy = q.has("player");
if (busy)
    stage.player({ scene: "p", beats: [{ id: "only", drive: "time", cues: [] }] }, { step: () => undefined, rest: () => !busy });
function atFirstPicture() {
    if (q.has("start"))
        after(num("start"), begin);
    if (q.has("drop"))
        after(num("drop"), () => view.dispose());
    if (q.has("lose"))
        after(num("lose"), () => stage.renderer.getContext().getExtension("WEBGL_lose_context")?.loseContext());
}
function atFirstEnd() {
    const next = () => {
        play.done = frames;
        busy = false;
        begin();
    };
    if (q.has("again"))
        after(num("again"), next);
    if (q.has("player"))
        after(num("player"), next);
    if (q.has("pend"))
        after(0, () => stage.pending(new Promise((resolve) => after(num("pend"), resolve)).then(next), "the second part"));
    if (q.has("css")) {
        after(0, () => {
            bound.style.animation = `fade ${num("css")}s linear`;
            after(num("css"), () => (play.done = frames));
        });
    }
}
stage.view(document.getElementById("w"), { id: "w", cost: "light", sheet: { scene: "w", beats: [{ id: "only", drive: "time", cues: [] }] }, create: (ctx) => scene(ctx, "from") });
