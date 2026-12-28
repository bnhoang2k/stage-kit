var __rewriteRelativeImportExtension = (this && this.__rewriteRelativeImportExtension) || function (path, preserveJsx) {
    if (typeof path === "string" && /^\.\.?\//.test(path)) {
        return path.replace(/\.(tsx)$|((?:\.d)?)((?:\.[^./]+?)?)\.([cm]?)ts$/i, function (m, tsx, d, ext, cm) {
            return tsx ? preserveJsx ? ".jsx" : ".js" : d && (!ext || !cm) ? m : (d + ext + "." + cm.toLowerCase() + "js");
        });
    }
    return path;
};
import { createStage, parseCueSheet } from "../../src/index.js";
import cues from "./take.cues.json" with { type: "json" };
import { PROPS, loadSurfaces, pictureLoader } from "./scene/surfaces.js";
import { makeFlightSide, makeRoomSide, through } from "./scene/take.js";
import { loadKitLane } from "./scene/kitlane.js";
import { loadKitCoast } from "./scene/kitcoast.js";
import { isLook } from "./scene/look.js";
import { filmLook, filmSources } from "./scene/film.js";
import { lensLevel } from "./scene/lensplan.js";
const q = new URLSearchParams(location.search);
// The scene's look (look.ts): the page with no ?look=, or with a name that is not a look, is the realistic one.
const asked = q.get("look");
const look = isLook(asked) ? asked : "real";
// The film (scene/film.ts): the take and ?look=kit-sun have a recorded video; ?look=real by its name has none and plays live. A page
// with a film asks the stage for its no-WebGL2 stage, so the video plays on where live cannot; a page without one still throws there.
const film = filmLook(asked);
const stage = createStage({ headless: q.has("headless"), filmFallback: film !== null });
const sheet = parseCueSheet(cues);
const take = through(look === "real");
const el = document.getElementById("letter");
let filmRun = null;
if (film !== null) {
    // Before the page waits for its models: the video starts at once and the stage warms the live scene behind it.
    const code = fetch(new URL("film/code.json", location.href)).then(async (r) => {
        if (!r.ok)
            throw new Error("film/code.json did not load (" + r.status + ")");
        return (await r.json()).code;
    });
    code.catch(() => undefined); // the film reports a failure itself; where it is off nothing reads this
    filmRun = stage.film(el, { ...filmSources(film), code });
}
async function load() {
    const THREE = (await import("three"));
    // By URL: the page server's import map names only "three", and the loader's own bare import of it resolves there.
    const at = "/node_modules/three/examples/jsm/loaders/GLTFLoader.js";
    const { GLTFLoader } = (await import(__rewriteRelativeImportExtension(at)));
    const loader = new GLTFLoader();
    const picture = pictureLoader(THREE);
    const url = (f) => new URL("../../../bars/02-letter/models/" + f + ".glb", import.meta.url).href;
    const rounded = "/node_modules/three/examples/jsm/geometries/RoundedBoxGeometry.js";
    // The lane's bin bag: Poly Haven's trashbag, decimated, its pictures inside it (props/trashbag.json).
    const bagUrl = new URL("../../../bars/02-letter/props/" + PROPS.bag, import.meta.url).href;
    const [pics, kit, bag, study, window_, things] = await Promise.all([
        loadSurfaces(THREE, picture, look === "real"),
        import(__rewriteRelativeImportExtension(rounded)).then((m) => ({ Rounded: m.RoundedBoxGeometry })),
        loader.loadAsync(bagUrl).catch(() => {
            throw new Error("bar 02: the model did not load: " + PROPS.bag);
        }),
        ...["study", "window", "things"].map((f) => loader.loadAsync(url(f)).catch(() => { throw new Error("bar 02: the model did not load: " + f + ".glb"); })),
    ]);
    let mesh = null;
    bag.scene.traverse((o) => {
        if (o.isMesh)
            mesh = o;
    });
    if (!mesh)
        throw new Error("bar 02: " + PROPS.bag + " holds no mesh");
    const bm = mesh.material;
    const props = { bag: mesh.geometry, bagMaps: { map: bm.map, normalMap: bm.normalMap } };
    // The kit coast: its packs, its trees (Draco-compressed: the loader gets a Draco decoder) and its pictures.
    const coastLoad = async () => {
        const dracoAt = "/node_modules/three/examples/jsm/loaders/DRACOLoader.js";
        const { DRACOLoader } = (await import(__rewriteRelativeImportExtension(dracoAt)));
        const draco = new DRACOLoader();
        draco.setDecoderPath("/node_modules/three/examples/jsm/libs/draco/");
        const coastLoader = new GLTFLoader();
        coastLoader.setDRACOLoader(draco);
        return loadKitCoast(coastLoader, picture);
    };
    // The kit lane: the lane's end from model-kit's bake, with its paint-kit pictures.
    const [kitLane, kitCoast] = await Promise.all([loadKitLane(loader, picture), coastLoad()]);
    return { pics, assets: { kit, props, kitLane, kitCoast }, models: { study: study.scene, window: window_.scene, things: things.scene } };
}
const loading = load();
stage.pending(loading, "the room's models and surfaces");
const { pics, assets, models } = await loading;
let ctx = null;
let B = null;
// The desk lamp's bulb (setRGB 10, 7, 3.4) where it shows at the end of the view's one beat (0.7 s), measured from the drawn target.
const lights = [{ x: 0.42, y: 0.51 }];
const view = stage.view(el, { id: "letter", cost: "light", sheet, lights, create: (c) => ((ctx = c), (B = makeFlightSide(c, pics, assets, look, lensLevel(q)))) }, { arriving: { def: take, from: { kind: "page", el } } });
// With no WebGL2 (a film page only) the stage is the one that draws nothing: it never calls `create`, so there is no scene to hand off and the video plays the whole film.
const made = () => (ctx !== null && B !== null ? { c: ctx, b: B } : null);
const live = made();
if (live !== null) {
    const A = makeRoomSide(live.c, models, pics, live.b);
    // The checks read the kit coast's triangle counts (kitcoast.ts makeKitCoast) from here; a page without ?stage-test sets nothing.
    if (q.has("stage-test"))
        window.__kitCoast = live.b.kitCoastCounts;
    // The film tests (film.test.ts) read the film's state, and which of the take's warm moments were drawn in what state of it; without ?film-probe nothing is set.
    if (q.has("film-probe")) {
        const drawn = [];
        const filmState = () => filmRun?.state() ?? "off";
        for (const m of live.b.warm ?? []) {
            const draw = m.draw;
            m.draw = (target) => {
                drawn.push({ id: m.id, film: filmState() });
                draw(target);
            };
        }
        window.__letterFilm = { state: filmState, drawn };
    }
    // A lost graphics context keeps the take's scenes (AGENTS.md, section 4) and empties what they drew only once: the skies' light.
    stage.onContext((lost) => {
        if (!lost)
            live.b.relight();
    });
    void stage.handoff(view, { kind: "scene", scene: A }, { kind: "scene", scene: live.b }, take);
}
