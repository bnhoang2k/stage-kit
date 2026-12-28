// Bar 02, letter under a door: the whole story as one view and one hand-off. Side A is the first room (models from model-kit, the
// window's opening), side B is everything after it (the town, the coast, the second room, made in code). The run is the take,
// 46 s; it starts at load, since the box is the first thing on the page. Every surface comes from scene/surfaces.ts.
import type * as T from "three";
import type { GLTFLoader as Loader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { createStage, parseCueSheet } from "../../src/index.js";
import type { FilmHandle, StageContext } from "../../src/index.js";
import cues from "./take.cues.json" with { type: "json" };
import { PROPS, loadSurfaces, pictureLoader } from "./scene/surfaces.js";
import { makeFlightSide, makeRoomSide, through, type FlightAssets, type FlightSide, type Models } from "./scene/take.js";
import type { Kit } from "./scene/room2.js";
import type { PropAssets } from "./scene/props.js";
import { loadKitLane } from "./scene/kitlane.js";
import { loadKitCoast, type KitCoastAssets } from "./scene/kitcoast.js";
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
const el = document.getElementById("letter") as HTMLElement;
let filmRun: FilmHandle | null = null;
if (film !== null) {
  // Before the page waits for its models: the video starts at once and the stage warms the live scene behind it.
  const code = fetch(new URL("film/code.json", location.href)).then(async (r) => {
    if (!r.ok) throw new Error("film/code.json did not load (" + r.status + ")");
    return ((await r.json()) as { code: string }).code;
  });
  code.catch(() => undefined); // the film reports a failure itself; where it is off nothing reads this
  filmRun = stage.film(el, { ...filmSources(film), code });
}

async function load() {
  const THREE = (await import("three")) as typeof T;
  // By URL: the page server's import map names only "three", and the loader's own bare import of it resolves there.
  const at = "/node_modules/three/examples/jsm/loaders/GLTFLoader.js";
  const { GLTFLoader } = (await import(at)) as { GLTFLoader: typeof Loader };
  const loader = new GLTFLoader();
  const picture = pictureLoader(THREE);
  const url = (f: string): string => new URL("../../../bars/02-letter/models/" + f + ".glb", import.meta.url).href;
  const rounded = "/node_modules/three/examples/jsm/geometries/RoundedBoxGeometry.js";
  // The lane's bin bag: Poly Haven's trashbag, decimated, its pictures inside it (props/trashbag.json).
  const bagUrl = new URL("../../../bars/02-letter/props/" + PROPS.bag, import.meta.url).href;
  const [pics, kit, bag, study, window_, things] = await Promise.all([
    loadSurfaces(THREE, picture, look === "real"),
    import(rounded).then((m: { RoundedBoxGeometry: Kit["Rounded"] }) => ({ Rounded: m.RoundedBoxGeometry }) as Kit),
    loader.loadAsync(bagUrl).catch(() => {
      throw new Error("bar 02: the model did not load: " + PROPS.bag);
    }),
    ...["study", "window", "things"].map((f) => loader.loadAsync(url(f)).catch(() => { throw new Error("bar 02: the model did not load: " + f + ".glb"); })),
  ] as const);
  let mesh: T.Mesh | null = null;
  bag.scene.traverse((o) => {
    if ((o as T.Mesh).isMesh) mesh = o as T.Mesh;
  });
  if (!mesh) throw new Error("bar 02: " + PROPS.bag + " holds no mesh");
  const bm = (mesh as T.Mesh).material as T.MeshStandardMaterial;
  const props: PropAssets = { bag: (mesh as T.Mesh).geometry, bagMaps: { map: bm.map, normalMap: bm.normalMap } };
  // The kit coast: its packs, its trees (Draco-compressed: the loader gets a Draco decoder) and its pictures.
  const coastLoad = async (): Promise<KitCoastAssets> => {
    const dracoAt = "/node_modules/three/examples/jsm/loaders/DRACOLoader.js";
    const { DRACOLoader } = (await import(dracoAt)) as { DRACOLoader: new () => { setDecoderPath(p: string): void } };
    const draco = new DRACOLoader();
    draco.setDecoderPath("/node_modules/three/examples/jsm/libs/draco/");
    const coastLoader = new GLTFLoader();
    coastLoader.setDRACOLoader(draco as never);
    return loadKitCoast(coastLoader, picture);
  };
  // The kit lane: the lane's end from model-kit's bake, with its paint-kit pictures.
  const [kitLane, kitCoast] = await Promise.all([loadKitLane(loader, picture), coastLoad()]);
  return { pics, assets: { kit, props, kitLane, kitCoast } satisfies FlightAssets, models: { study: study!.scene, window: window_!.scene, things: things!.scene } as Models };
}

const loading = load();
stage.pending(loading, "the room's models and surfaces");
const { pics, assets, models } = await loading;
let ctx: StageContext | null = null;
let B: FlightSide | null = null;
// The desk lamp's bulb (setRGB 10, 7, 3.4) where it shows at the end of the view's one beat (0.7 s), measured from the drawn target.
const lights = [{ x: 0.42, y: 0.51 }];
const view = stage.view(el, { id: "letter", cost: "light", sheet, lights, create: (c) => ((ctx = c), (B = makeFlightSide(c, pics, assets, look, lensLevel(q)))) }, { arriving: { def: take, from: { kind: "page", el } } });
// With no WebGL2 (a film page only) the stage is the one that draws nothing: it never calls `create`, so there is no scene to hand off and the video plays the whole film.
const made = (): { c: StageContext; b: FlightSide } | null => (ctx !== null && B !== null ? { c: ctx, b: B } : null);
const live = made();
if (live !== null) {
  const A = makeRoomSide(live.c, models, pics, live.b);
  // The checks read the kit coast's triangle counts (kitcoast.ts makeKitCoast) from here; a page without ?stage-test sets nothing.
  if (q.has("stage-test")) (window as unknown as { __kitCoast: unknown }).__kitCoast = live.b.kitCoastCounts;
  // The film tests (film.test.ts) read the film's state, and which of the take's warm moments were drawn in what state of it; without ?film-probe nothing is set.
  if (q.has("film-probe")) {
    const drawn: { id: string; film: string }[] = [];
    const filmState = (): string => filmRun?.state() ?? "off";
    for (const m of live.b.warm ?? []) {
      const draw = m.draw;
      m.draw = (target) => {
        drawn.push({ id: m.id, film: filmState() });
        draw(target);
      };
    }
    (window as unknown as { __letterFilm: unknown }).__letterFilm = { state: filmState, drawn };
  }
  // A lost graphics context keeps the take's scenes (AGENTS.md, section 4) and empties what they drew only once: the skies' light.
  stage.onContext((lost) => {
    if (!lost) live.b.relight();
  });
  void stage.handoff(view, { kind: "scene", scene: A }, { kind: "scene", scene: live.b }, take);
}
