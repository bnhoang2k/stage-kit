// Bar 02, letter under a door: the whole story as one view and one hand-off. Side A is the first room (models from model-kit, the
// window's opening), side B is everything after it (the town, the coast, the second room, made in code). The run is the take,
// 46 s; it starts at load, since the box is the first thing on the page. Every surface comes from scene/surfaces.ts.
import type * as T from "three";
import type { GLTFLoader as Loader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { createStage, parseCueSheet } from "../../src/index.js";
import type { SceneInstance, StageContext } from "../../src/index.js";
import cues from "./take.cues.json" with { type: "json" };
import { loadSurfaces } from "./scene/surfaces.js";
import { makeFlightSide, makeRoomSide, through, type FlightSide, type Models } from "./scene/take.js";
import type { Kit } from "./scene/room2.js";

const q = new URLSearchParams(location.search);
const stage = createStage({ headless: q.has("headless") });
const sheet = parseCueSheet(cues);

async function load() {
  const THREE = (await import("three")) as typeof T;
  // By URL: the page server's import map names only "three", and the loader's own bare import of it resolves there.
  const at = "/node_modules/three/examples/jsm/loaders/GLTFLoader.js";
  const { GLTFLoader } = (await import(at)) as { GLTFLoader: typeof Loader };
  const loader = new GLTFLoader();
  const url = (f: string): string => new URL("../../../bars/02-letter/models/" + f + ".glb", import.meta.url).href;
  const rounded = "/node_modules/three/examples/jsm/geometries/RoundedBoxGeometry.js";
  const [pics, kit, study, window_, things] = await Promise.all([
    loadSurfaces(THREE),
    import(rounded).then((m: { RoundedBoxGeometry: Kit["Rounded"] }) => ({ Rounded: m.RoundedBoxGeometry }) as Kit),
    ...["study", "window", "things"].map((f) => loader.loadAsync(url(f)).catch(() => { throw new Error("bar 02: the model did not load: " + f + ".glb"); })),
  ] as const);
  return { pics, kit, models: { study: study!.scene, window: window_!.scene, things: things!.scene } as Models };
}

const el = document.getElementById("letter") as HTMLElement;
const loading = load();
stage.pending(loading, "the room's models and surfaces");
const { pics, kit, models } = await loading;
let ctx: StageContext | null = null;
let B: FlightSide | null = null;
// The desk lamp's bulb (setRGB 10, 7, 3.4) where it shows at the end of the view's one beat (0.7 s), measured from the drawn target.
const lights = [{ x: 0.42, y: 0.51 }];
const view = stage.view(el, { id: "letter", cost: "light", sheet, lights, create: (c) => ((ctx = c), (B = makeFlightSide(c, pics, kit))) }, { arriving: { def: through, from: { kind: "page", el } } });
const A = makeRoomSide(ctx!, models, pics, B!);
void stage.handoff(view, { kind: "scene", scene: A }, { kind: "scene", scene: B! }, through);
