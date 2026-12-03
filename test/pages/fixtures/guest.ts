// Fixture for the guest tests. Two views, both finish "bypass" (raw linear pixels, no grain or encode):
// - "a" (300 x 200 CSS px at 100, 100): a flat 0.2 ground, and the stub guest's half-coverage rectangle over it.
// - "b" (300 x 200 at 500, 100): a premultiplied half-covered 0.4 grey, drawn with custom blending AFTER a's guest in the same frame.
//   It draws with the same blend functions the stage's own composite uses, so three.js's state cache makes no GL call for them: if the guest's
//   GL state reached three.js, "b" would draw wrong.
// Query flags: ?stage-test, ?headless, ?nofloat (8-bit targets), ?noguest (no guest: the reference), ?leak (the guest leaves blend state changed).
// `__g.seen` is what the guest read from its host; `__g.cam` what scene "a" read from `s.camera` in `update`.
import * as THREE from "three";
import "./no-float.js";
import { readPx } from "./pixels.js";
import { createStage } from "../../../src/index.js";
import type { SceneDef, StageContext, ViewCamera } from "../../../src/index.js";
import { stubGuest } from "./guest-stub.js";
import type { Seen } from "./guest-stub.js";

const q = new URLSearchParams(location.search);
const seen: Seen = { draws: 0, host: null, t: [] };
const cam: { last: ViewCamera | null; model: number[] } = { last: null, model: [] };

const MODEL = new Float32Array([2, 0, 0, 0, 0, 3, 0, 0, 0, 0, 4, 0, 5, 6, 7, 1]);

function scene(id: string, v: number, opts: { premultiplied?: boolean; opacity?: number }): SceneDef {
  return {
    id,
    cost: "light",
    finish: "bypass",
    sheet: { scene: id, beats: [{ id: "only", drive: "time", cues: [] }] },
    create(ctx: StageContext) {
      const s3 = new THREE.Scene();
      const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
      camera.position.set(0.25, 0, 1);
      const opacity = opts.opacity ?? 1;
      const m = new THREE.MeshBasicMaterial(
        opts.premultiplied
          ? {
              transparent: true,
              opacity,
              blending: THREE.CustomBlending,
              blendEquation: THREE.AddEquation,
              blendSrc: THREE.OneFactor,
              blendDst: THREE.OneMinusSrcAlphaFactor,
              blendSrcAlpha: THREE.OneFactor,
              blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
              depthTest: false,
              depthWrite: false,
            }
          : {},
      );
      m.color.setRGB(v, v, v);
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m);
      s3.add(mesh);
      return {
        camera,
        update(s) {
          if (id === "a") cam.last = s.camera;
        },
        render(target) {
          ctx.renderer.setRenderTarget(target);
          ctx.renderer.render(s3, camera);
        },
        dispose() {
          mesh.geometry.dispose();
          m.dispose();
        },
      };
    },
  };
}

function place(id: string, x: number, y: number, w: number, h: number): HTMLElement {
  const el = document.getElementById(id) as HTMLElement;
  el.style.cssText = `position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px`;
  return el;
}

const stage = createStage({ headless: q.has("headless") });
const a = stage.view(place("a", 100, 100, 300, 200), scene("a", 0.2, {}));
stage.view(place("b", 500, 100, 300, 200), scene("b", 0.4, { premultiplied: true, opacity: 0.5 }));
if (!q.has("noguest")) stage.guest(a, stubGuest(seen, q.has("leak")), { model: MODEL });
const canvas = stage.renderer.domElement;

/** One pixel of the drawing buffer at CSS (x, y), [r, g, b, a], premultiplied, 0 to 255. The fixture runs at a device ratio of 1. */
function px(x: number, y: number): number[] {
  const gl = stage.renderer.getContext();
  return readPx(gl, canvas, x, y);
}

(window as unknown as Record<string, unknown>)["__g"] = { seen, cam, px, model: Array.from(MODEL) };
