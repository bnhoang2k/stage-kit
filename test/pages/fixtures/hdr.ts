// Fixture for the finishing-pass tests. Two layouts:
// - default: view "hdr" (600 x 400 CSS px at 100, 100), a light spot on a 0.2 ground. In box px: ground over y 0..300;
//   spot 20 x 20 at (300, 150); a 0.18 grey patch at (80, 150); in the bottom strip (nothing else drawn, alpha 0) a 0.5
//   grey patch at (150, 350), opaque, and one at (450, 350), at 50% coverage. Plus view "raw" (200 x 200 at 800, 450),
//   finish "bypass", a flat 0.25 grey.
// - ?pair: view "a" (300 x 300 at 100, 100) with the spot 20 x 20 at box (280, 150), 10 px from its right edge, and
//   view "b" (300 x 300 at 400, 100) beside it, the ground only. They share the edge at page x 400.
// Query flags: ?stage-test (the stage hook), ?headless (keep the drawing buffer), ?nofloat (8-bit targets), ?pair, ?plain (view "hdr"
// has finish "plain"), ?colour (view "hdr" also gets an opaque coloured patch, linear (0.4, 0.2, 0.1), at box (300, 350)).
// `__fx.fx.grade` is laid over the default grade of every view each frame; `__fx.fx.light` is the spot's light.
import * as THREE from "three";
import "./no-float.js";
import { readRow } from "./pixels.js";
import { DEFAULT_GRADE, createStage, mergeGrade } from "../../../src/index.js";
import type { Finish, GradeInput, SceneDef, StageContext } from "../../../src/index.js";

/** The spot's light. A scene that clamps its output to 1.0 is planted fault (a). */
const LIGHT = 4;

const q = new URLSearchParams(location.search);
const fx = { grade: {} as GradeInput, light: LIGHT, target: null as THREE.WebGLRenderTarget | null };

/** A flat rectangle in box px: centre, size, linear grey, z, opacity. */
type Rect = { cx: number; cy: number; w: number; h: number; v: number; z?: number; opacity?: number; spot?: boolean; rgb?: [number, number, number] };

function scene(id: string, box: { w: number; h: number }, rects: Rect[], finish: Finish = "film"): SceneDef {
  return {
    id,
    cost: "light",
    finish,
    sheet: { scene: id, beats: [{ id: "only", drive: "time", cues: [] }] },
    create(ctx: StageContext) {
      const s3 = new THREE.Scene();
      const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
      camera.position.z = 1;
      const spots: THREE.MeshBasicMaterial[] = [];
      for (const r of rects) {
        const opacity = r.opacity ?? 1;
        const m = new THREE.MeshBasicMaterial({ transparent: opacity < 1, opacity });
        m.color.setRGB(...(r.rgb ?? [r.v, r.v, r.v]));
        if (r.spot) spots.push(m);
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry((r.w / box.w) * 2, (r.h / box.h) * 2), m);
        mesh.position.set((r.cx / box.w) * 2 - 1, 1 - (r.cy / box.h) * 2, r.z ?? 0);
        s3.add(mesh);
      }
      return {
        update(s) {
          s.grade(mergeGrade(DEFAULT_GRADE, fx.grade));
          for (const m of spots) m.color.setRGB(fx.light, fx.light, fx.light);
        },
        render(target: THREE.WebGLRenderTarget) {
          if (id === "hdr") fx.target = target;
          ctx.renderer.setRenderTarget(target);
          ctx.renderer.render(s3, camera);
        },
        dispose() {
          s3.traverse((o) => {
            if (o instanceof THREE.Mesh) {
              o.geometry.dispose();
              (o.material as THREE.Material).dispose();
            }
          });
        },
      };
    },
  };
}

/** A placeholder at a page box. */
function place(id: string, x: number, y: number, w: number, h: number): HTMLElement {
  const el = document.getElementById(id) ?? document.body.appendChild(Object.assign(document.createElement("div"), { id }));
  el.style.cssText = `position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px`;
  return el;
}

const stage = createStage({ headless: q.has("headless") });
const BOX = q.has("pair") ? { x: 100, y: 100, w: 300, h: 300 } : { x: 100, y: 100, w: 600, h: 400 };
if (q.has("pair")) {
  const ground: Rect = { cx: 150, cy: 150, w: 300, h: 300, v: 0.2 };
  stage.view(place("v", 100, 100, 300, 300), scene("a", BOX, [ground, { cx: 280, cy: 150, w: 20, h: 20, v: LIGHT, z: 0.1, spot: true }]));
  stage.view(place("w", 400, 100, 300, 300), scene("b", BOX, [ground]));
} else {
  stage.view(
    place("v", BOX.x, BOX.y, BOX.w, BOX.h),
    scene("hdr", BOX, [
      { cx: 300, cy: 150, w: 600, h: 300, v: 0.2 },
      { cx: 300, cy: 150, w: 20, h: 20, v: LIGHT, z: 0.1, spot: true },
      { cx: 80, cy: 150, w: 60, h: 60, v: 0.18, z: 0.1 },
      { cx: 150, cy: 350, w: 60, h: 60, v: 0.5, z: 0.1 },
      { cx: 450, cy: 350, w: 60, h: 60, v: 0.5, z: 0.1, opacity: 0.5 },
      // Only on request, so the other tests keep their empty strip between the two patches.
      ...(q.has("colour") ? [{ cx: 300, cy: 350, w: 60, h: 60, v: 0, z: 0.1, rgb: [0.4, 0.2, 0.1] as [number, number, number] }] : []),
    ], q.has("plain") ? "plain" : "film"),
  );
  stage.view(place("r", 800, 450, 200, 200), scene("raw", { w: 200, h: 200 }, [{ cx: 100, cy: 100, w: 200, h: 200, v: 0.25 }], "bypass"));
}
const canvas = stage.renderer.domElement;

/** One row of the drawing buffer from CSS x0 to x1 at CSS y, as [r, g, b, a] per pixel, premultiplied, 0 to 255. The fixture runs at a device ratio of 1. */
function row(y: number, x0: number, x1: number): number[][] {
  const gl = stage.renderer.getContext();
  return readRow(gl, canvas, y, x0, x1);
}

const px = (x: number, y: number): number[] => row(y, x, x + 1)[0] as number[];

/** View "hdr"'s target value at a point in box px, read as floats before the finishing pass touches anything. */
function readView(x: number, y: number): number[] {
  const t = fx.target;
  if (!t) throw new Error("the view has not rendered");
  const gl = stage.renderer.getContext() as WebGL2RenderingContext;
  const props = stage.renderer.properties.get(t) as { __webglFramebuffer?: WebGLFramebuffer };
  const r = t.width / BOX.w;
  const out = new Float32Array(4);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, props.__webglFramebuffer ?? null);
  gl.readPixels(Math.floor(x * r), t.height - 1 - Math.floor(y * r), 1, 1, gl.RGBA, gl.FLOAT, out);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
  return Array.from(out);
}

/** The byte three's own AgXToneMapping gives linear grey v on an sRGB canvas: a separate renderer, so the stage is untouched. */
function agxRef(v: number): number {
  const c = document.createElement("canvas");
  c.width = 4;
  c.height = 4;
  const r = new THREE.WebGLRenderer({ canvas: c, preserveDrawingBuffer: true });
  r.toneMapping = THREE.AgXToneMapping;
  r.outputColorSpace = THREE.SRGBColorSpace;
  const s3 = new THREE.Scene();
  const mat = new THREE.MeshBasicMaterial();
  mat.color.setRGB(v, v, v);
  s3.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat));
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
  camera.position.z = 1;
  r.render(s3, camera);
  const gl = r.getContext();
  const out = new Uint8Array(4);
  gl.readPixels(1, 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, out);
  mat.dispose();
  r.dispose();
  return out[0] ?? -1;
}

(window as unknown as Record<string, unknown>)["__fx"] = { fx, box: BOX, light: LIGHT, row, px, readView, agxRef };
