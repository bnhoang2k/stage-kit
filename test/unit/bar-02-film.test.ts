import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { StageContext } from "../../src/index.ts";
import { filmCodeOf } from "../../src/film/code.ts";
import { FILM_LOOKS, filmLook, filmSources } from "../../bars/02-letter/scene/film.ts";
import { makeFlightSide, type FlightAssets } from "../../bars/02-letter/scene/take.ts";
import { KIT_COAST_SURFACES, KIT_SURFACES, SCANS, SURFACES, TOWN_UNITS_PER_METRE, kitCoastPictureNames, kitPictureNames, type Pictures } from "../../bars/02-letter/scene/surfaces.ts";
import { codeMaterial, propMaterial, type ScanInput } from "../../bars/02-letter/scene/coded.ts";

// Bar 02 opts in to the film (stage.film): which looks have a recording, and that the take stops blocking on its own warm-up while the
// stage warms it behind the video. A bar that does not call stage.film is unchanged.

describe("bar 02's film: the files of each look", () => {
  it("the take (no ?look=) and kit-sun have AV1 first, then H.264, and a sidecar each", () => {
    for (const [query, look] of [[null, "take"], ["kit-sun", "kit-sun"]] as const) {
      const l = filmLook(query);
      expect(l).toBe(look);
      expect(filmSources(l!)).toEqual({
        sources: [
          { src: `film/${look}.av1.mp4`, type: "video/mp4; codecs=av01.0.08M.08" },
          { src: `film/${look}.h264.mp4`, type: "video/mp4; codecs=avc1.640028" },
        ],
        sidecar: `film/${look}.json`,
      });
    }
    expect([...FILM_LOOKS].sort()).toEqual(["kit-sun", "take"]);
  });

  it("a name that is not a look gets the take, film and all; `?look=real` draws the take with no film", () => {
    for (const look of ["L1", "kit", "dusk", "nonsense", "", "take", "toString"]) expect(filmLook(look)).toBe("take");
    expect(filmLook("real")).toBeNull();
  });
});

/** A renderer that counts what a warm-up asks of it, and a three.js whose PMREM needs no GPU. No pixels are drawn. */
function fake() {
  const calls = { compile: 0, compileAsync: 0, render: 0, initTexture: 0, envs: 0 };
  const gl = { RENDERER: 1, getExtension: () => null, getParameter: () => "ANGLE (Test GPU)" };
  const renderer = {
    compile: vi.fn(() => void calls.compile++),
    compileAsync: vi.fn(() => (calls.compileAsync++, Promise.resolve())),
    render: vi.fn(() => void calls.render++),
    initTexture: vi.fn(() => void calls.initTexture++),
    setRenderTarget: vi.fn(),
    getRenderTarget: () => null,
    getContext: () => gl,
    getMaxAnisotropy: () => 8,
    capabilities: { getMaxAnisotropy: () => 8 },
    shadowMap: { enabled: false, type: THREE.PCFShadowMap },
    autoClear: true,
  };
  class PMREM {
    fromScene(): { texture: THREE.Texture } {
      calls.envs++;
      return { texture: new THREE.Texture() };
    }
    dispose(): void {}
  }
  const ctx = {
    THREE: { ...THREE, PMREMGenerator: PMREM },
    renderer,
    target: () => new THREE.WebGLRenderTarget(64, 40),
    isMainPass: () => false,
    random: () => 0.5,
    pixelRatio: () => 1,
  } as unknown as StageContext;
  return { ctx, calls, renderer };
}

/** `real` paints its shop signs on a canvas (lifesigns.ts), which node has none of: one that takes every call and draws nothing. */
const pen = (): unknown => new Proxy(() => undefined, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : pen()), set: () => true, apply: () => pen() });
vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: pen }) });

const tex = (): THREE.Texture => new THREE.Texture();
const set = () => ({ color: tex(), normal: tex(), rough: tex() });
/** The page's own `Pictures` (loadSurfaces) with blank textures in place of the files: every surface is made as the page makes it. */
function blankPictures(): Pictures {
  const scanTex: THREE.Texture[] = [];
  const scan: ScanInput = {};
  for (const name of new Set(Object.values(SURFACES).flatMap((s) => s.code?.scans ?? []))) {
    const e = SCANS[name];
    const tx = Object.keys(e.files).map(tex);
    scanTex.push(...tx);
    scan[name] = { tex: tx, meanL: e.meanL, tile: e.metres * TOWN_UNITS_PER_METRE, ...("courses" in e ? { courses: e.courses } : {}) };
  }
  const made = new Map<string, THREE.MeshStandardMaterial>();
  for (const [name, s] of Object.entries(SURFACES)) {
    const m = s.prop ? propMaterial(THREE, s.prop) : s.code ? codeMaterial(THREE, s.code, scan) : new THREE.MeshStandardMaterial();
    m.name = name;
    made.set(name, m);
  }
  return {
    of: (name) => {
      const m = made.get(name);
      if (!m) throw new Error("no surface named " + name);
      return m;
    },
    paper: { front: set(), back: set() },
    scans: scanTex,
  };
}
/** The kits' packs in small: one box in each slot the page asks for by name, and every picture blank. */
function blankAssets(): FlightAssets {
  const part = (name: string, slot: string, map: THREE.Texture | null = null): THREE.Mesh => {
    const g = new THREE.BoxGeometry(1, 1, 1);
    g.setAttribute("uv1", g.getAttribute("uv").clone());
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ name: slot, map }));
    m.name = name;
    return m;
  };
  const group = (...parts: THREE.Mesh[]): THREE.Group => (parts.length ? new THREE.Group().add(...parts) : new THREE.Group());
  const sets = (names: string[]) => new Map(names.map((f) => [f, tex()]));
  const trees = new THREE.Group();
  for (const k of ["a", "b", "c", "d", "e"]) trees.add(group(part("tree_" + k + "/Cards", "Leaf", tex())));
  return {
    kit: { Rounded: RoundedBoxGeometry as never },
    props: { bag: new THREE.BoxGeometry(1, 1, 1), bagMaps: { map: null, normalMap: null } },
    kitLane: {
      scene: group(part("ground/Setts", "Setts"), part("ground/Flags", "Flags"), part("ground/Kerb", "Granite"), part("front_right/Wall", "Brick")),
      info: { size: 1, mode: "indirect", uv_channel: {} },
      sky: { width: 1, height: 1, data: new Float32Array([1, 1, 1, 1]) },
      sets: sets(Object.values(KIT_SURFACES).flatMap(kitPictureNames)),
    },
    kitCoast: { cottage: group(part("Cottage/Wall", "Rubble")), bank: group(part("Bank/Turf", "Turf")), trees, sets: sets(Object.values(KIT_COAST_SURFACES).flatMap(kitCoastPictureNames)), ground: { color: tex(), normal: tex(), rough: tex() } },
  };
}

// `kit-sun` joins its places with two programs of its own; `real` has its lens's two as well. Each look is made twice only: `real` builds the
// old town, seconds of work.
describe.each([["real", 4], ["kit-sun", 2]] as const)("bar 02's take under %s", { timeout: 60_000 }, (look, programs) => {
  const make = () => {
    const f = fake();
    const side = makeFlightSide(f.ctx, blankPictures(), blankAssets(), look);
    // Played from 0.5 of the take, twice: how often the sky's light is made.
    const play = (): [number, number] => {
      const load = f.calls.envs;
      side.enter?.(0.5, { grade: () => undefined } as never);
      side.update({} as never);
      const made = f.calls.envs;
      side.update({} as never);
      return [made - load, f.calls.envs - made];
    };
    return { ...f, side, play };
  };

  it("never warms itself: create lists its moments and compiles nothing; the sky's light is made once, at the first update past 1 s; dispose() frees every program create drew with", () => {
    const { calls, renderer, side, play } = make();
    expect(renderer.compile).not.toHaveBeenCalled();
    expect(calls.compile + calls.compileAsync + calls.initTexture).toBe(0);
    expect(side.warm?.map((m) => m.id)).toEqual(["night town", "dawn town", "coast", "held brook", "second room"]);
    // create draws each program that joins its places once, into a small target, and nothing else: their materials are read off those draws.
    const joins = new Set(renderer.render.mock.calls.map((c) => ((c as unknown as [THREE.Scene])[0].children[0] as THREE.Mesh).material as THREE.Material));
    expect(joins.size).toBe(programs);
    const [first, again] = play();
    expect(first).toBeGreaterThan(0);
    expect(again).toBe(0);
    expect(calls.compile).toBe(0);
    const freed = new Set<THREE.Material>();
    for (const m of joins) m.addEventListener("dispose", () => void freed.add(m));
    side.dispose?.();
    expect(freed.size).toBe(programs);
  });

  it("warmed before it plays, it compiles and makes the sky's light at a coast moment, and never again", () => {
    const { ctx, calls, side, play } = make();
    const load = calls.envs;
    for (const m of side.warm ?? []) m.draw(ctx.target(64, 40));
    expect(calls.envs).toBeGreaterThan(load);
    expect(calls.compile).toBeGreaterThan(0);
    expect(play()).toEqual([0, 0]);
  });
});

// A stale film brings the load stall back, silently (the stage turns it off and the take then waits for its warm moments).
// So the sidecars are checked here, not only by the browser. Any edit to a file that can change the picture (`filmFiles`: what the page loads from
// bars/02-letter, and src/finish, src/lens, src/shots, src/stage/handoff.ts and src/stage/composite.ts) makes this fail until `pnpm build` (which
// rewrites film/code.json) and a re-record of both looks, or `stage-kit film … --restamp` where the picture did not change.
describe("bar 02's recorded films are fresh", () => {
  const ROOT = path.resolve(import.meta.dirname, "../..");
  const film = (f: string): { code: string } => JSON.parse(readFileSync(path.join(ROOT, "bars/02-letter/film", f), "utf8")) as { code: string };
  const now = filmCodeOf(ROOT, "02-letter");

  it("film/code.json is the bar's current checksum (run pnpm build)", () => {
    expect(film("code.json").code).toBe(now);
  });

  for (const look of FILM_LOOKS) {
    it(`${look}.json was recorded from the current take code (re-record: pnpm film)`, () => {
      expect(film(`${look}.json`).code).toBe(now);
      expect(film(`${look}.json`).code).toBe(film("code.json").code);
    });
  }
});
