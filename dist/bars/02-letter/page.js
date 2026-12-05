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
import { loadSurfaces } from "./scene/surfaces.js";
import { makeFlightSide, makeRoomSide, through } from "./scene/take.js";
const q = new URLSearchParams(location.search);
const stage = createStage({ headless: q.has("headless") });
const sheet = parseCueSheet(cues);
async function load() {
    const THREE = (await import("three"));
    // By URL: the page server's import map names only "three", and the loader's own bare import of it resolves there.
    const at = "/node_modules/three/examples/jsm/loaders/GLTFLoader.js";
    const { GLTFLoader } = (await import(__rewriteRelativeImportExtension(at)));
    const loader = new GLTFLoader();
    const url = (f) => new URL("../../../bars/02-letter/models/" + f + ".glb", import.meta.url).href;
    const rounded = "/node_modules/three/examples/jsm/geometries/RoundedBoxGeometry.js";
    const [pics, kit, study, window_, things] = await Promise.all([
        loadSurfaces(THREE),
        import(__rewriteRelativeImportExtension(rounded)).then((m) => ({ Rounded: m.RoundedBoxGeometry })),
        ...["study", "window", "things"].map((f) => loader.loadAsync(url(f)).catch(() => { throw new Error("bar 02: the model did not load: " + f + ".glb"); })),
    ]);
    return { pics, kit, models: { study: study.scene, window: window_.scene, things: things.scene } };
}
const el = document.getElementById("letter");
const loading = load();
stage.pending(loading, "the room's models and surfaces");
const { pics, kit, models } = await loading;
let ctx = null;
let B = null;
// The desk lamp's bulb (setRGB 10, 7, 3.4) where it shows at the end of the view's one beat (0.7 s), measured from the drawn target.
const lights = [{ x: 0.42, y: 0.51 }];
const view = stage.view(el, { id: "letter", cost: "light", sheet, lights, create: (c) => ((ctx = c), (B = makeFlightSide(c, pics, kit))) }, { arriving: { def: through, from: { kind: "page", el } } });
const A = makeRoomSide(ctx, models, pics, B);
void stage.handoff(view, { kind: "scene", scene: A }, { kind: "scene", scene: B }, through);
