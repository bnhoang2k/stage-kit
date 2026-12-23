import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { StageContext } from "../../src/index.ts";
import { filmCodeOf } from "../../src/film/code.ts";
import { FILM_LOOKS, filmLook, filmSources } from "../../bars/02-letter/scene/film.ts";
import { makeFlightSide } from "../../bars/02-letter/scene/take.ts";
import { SCANS, SURFACES, TOWN_UNITS_PER_METRE, type Pictures } from "../../bars/02-letter/scene/surfaces.ts";
import { codeMaterial, propMaterial, type ScanInput } from "../../bars/02-letter/scene/coded.ts";

// Bar 02 opts in to the film (stage.film): which looks have a recording, and that the take stops blocking on its own warm-up while the
// stage warms it behind the video. A bar that does not call stage.film is unchanged, so every look but two plays live as it did.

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

  it("every other look gets no film, and a look named take is not the take", () => {
    for (const look of ["kit", "kit-dusk", "kit-soft", "L1", "L2", "L3", "sun", "dusk", "soft", "nonsense", "", "take"]) expect(filmLook(look)).toBeNull();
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
    stock: {},
    pixelRatio: () => 1,
  } as unknown as StageContext;
  return { ctx, calls, renderer };
}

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
const pics = blankPictures();
const assets = { props: { bag: new THREE.BoxGeometry(1, 1, 1), bagMaps: { map: null, normalMap: null } }, kit: { Rounded: RoundedBoxGeometry as never } };

describe("bar 02's take: it never warms itself", () => {
  const make = () => {
    const f = fake();
    return { ...f, side: makeFlightSide(f.ctx, pics, assets.kit, assets.props) };
  };

  it("create compiles nothing and draws no place: it lists its moments, and the stage says when", () => {
    const { calls, renderer, side } = make();
    expect(renderer.compile).not.toHaveBeenCalled();
    expect(calls.compile + calls.compileAsync + calls.initTexture).toBe(0);
    expect(side.warm?.map((m) => m.id)).toEqual(["night town", "dawn town", "coast", "held brook", "second room"]);
  });

  it("the sky's light is made once: at the first update past 1 s, or at a coast moment before it", () => {
    for (const moments of [false, true]) {
      const { ctx, calls, side } = make();
      const load = calls.envs;
      if (moments) for (const m of side.warm ?? []) m.draw(ctx.target(64, 40));
      side.enter?.(0.5, {} as never);
      side.update({} as never);
      const made = calls.envs;
      expect(made).toBeGreaterThan(load);
      side.update({} as never);
      expect(calls.envs).toBe(made);
      expect(calls.compile > 0).toBe(moments);
    }
  });
});

// A stale film brings the load stall back, silently (the stage turns it off and the take then waits for its warm moments).
// So the sidecars are checked here, not only by the browser. Any edit under bars/02-letter (scene, models, props, surfaces, take.cues.json, page.ts),
// src/finish or src/stage/handoff.ts makes this fail until `pnpm build` (which rewrites film/code.json) and a re-record of both looks, or `stage-kit film … --restamp`
// where the picture did not change.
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
