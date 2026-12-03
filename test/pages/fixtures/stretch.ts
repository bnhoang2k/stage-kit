// Fixture for the composite's stretch path. A view target that is not its box times the frame's ratio (one
// the stage clamped to the GPU's side, or one drawn at a lower ratio) is stretched over its whole box (composite.ts `texelBox`). This draws one
// solid red target sized box x 2 into a frame at ratio 3 with the stage's own compositor, once, and exposes the frame's pixels as `__stretch.px`.
import * as THREE from "three";
import { createCompositor } from "../../../src/stage/composite.js";

const PR = 3;
const LOW = 2;
const WIN = { w: 400, h: 300 };
const BOX = { x: 20.4, y: 30.6, w: 200.3, h: 120.7 };

const renderer = new THREE.WebGLRenderer({ antialias: false });
document.body.appendChild(renderer.domElement);
const frame = new THREE.WebGLRenderTarget(WIN.w * PR, WIN.h * PR, { depthBuffer: false });
const low = new THREE.WebGLRenderTarget(Math.round(BOX.w * LOW), Math.round(BOX.h * LOW), { depthBuffer: false });
renderer.setClearColor(0xff0000, 1);
renderer.setRenderTarget(low);
renderer.clear(true, false, false);
renderer.setClearColor(0x000000, 0);
renderer.setRenderTarget(frame);
renderer.clear(true, false, false);
createCompositor().draw(renderer, frame, [{ texture: low.texture, box: BOX, opacity: 1, radius: 0, clip: null, edges: {} }], WIN, PR);

/** The frame at a CSS point as [r, g, b, a], 0 to 255 (row 0 of the frame is its bottom). */
function px(x: number, y: number): number[] {
  const out = new Uint8Array(4);
  renderer.readRenderTargetPixels(frame, Math.floor(x * PR), frame.height - 1 - Math.floor(y * PR), 1, 1, out);
  return Array.from(out);
}

(window as unknown as { __stretch: unknown }).__stretch = { box: BOX, pr: PR, low: { w: low.width, h: low.height }, px };
