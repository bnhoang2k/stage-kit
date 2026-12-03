import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { cameraMatrices, readCamera } from "../../src/stage/camera.ts";

const FRAME = { boxCss: { x: 10, y: 20, w: 300, h: 200 }, dpr: 2, q: 0.7 };
const EPS32 = 2 ** -24; // float32's largest relative rounding error (round to nearest)

/** a * b for two column-major 4x4 matrices, in doubles. */
function mul(a: ArrayLike<number>, b: ArrayLike<number>): number[] {
  const out = new Array<number>(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) out[c * 4 + r]! += a[k * 4 + r]! * b[c * 4 + k]!;
  return out;
}

const abs = (a: ArrayLike<number>): number[] => Array.from(a, Math.abs);
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

/** Three's default perspective camera (near 0.1, far 2000), placed and aimed. No range is chosen to fit a bound. */
function lookingCamera(): THREE.PerspectiveCamera {
  const cam = new THREE.PerspectiveCamera(40, 1.5);
  cam.position.set(3, 2, 8);
  cam.lookAt(0.5, 0, 0);
  return cam;
}

describe("readCamera", () => {
  it("in doubles, inverse view-projection times view-projection is identity within 1e-5 (the kit's own bound)", () => {
    const m = cameraMatrices(lookingCamera());
    const id = mul(m.inverseViewProjection.elements, mul(m.projection.elements, m.view.elements));
    for (let i = 0; i < 16; i++) expect(Math.abs(id[i]! - IDENTITY[i]!)).toBeLessThan(1e-5);
  });

  it("as delivered in float32, the same product is identity within what float32 rounding allows", () => {
    // fl(x) differs from x by at most EPS32 * |x|. The matrices reach a guest as fl(Minv), fl(P), fl(V), and the exact Minv * P * V is the
    // identity, so entry (i, j) of fl(Minv) * fl(P) * fl(V) misses it by at most
    //   ((1 + EPS32)^3 - 1) * sum over k, l of |Minv_ik| |P_kl| |V_lj|
    // (the test's own products are in doubles, 1e-16, and are ignored). That bound grows with the matrices' magnitudes: it is the
    // reason a float32 identity check cannot hold 1e-5 for every camera, and it is read off the matrices, not tuned.
    const c = readCamera(lookingCamera(), FRAME);
    const got = mul(c.inverseViewProjection, mul(c.projection, c.view));
    const k = (1 + EPS32) ** 3 - 1;
    const bound = mul(abs(c.inverseViewProjection), mul(abs(c.projection), abs(c.view))).map((x) => x * k);
    for (let i = 0; i < 16; i++) expect(Math.abs(got[i]! - IDENTITY[i]!)).toBeLessThanOrEqual(bound[i]!);
  });

  it("holds in doubles for an orthographic camera too", () => {
    const cam = new THREE.OrthographicCamera(-2, 2, 1, -1, 0, 10);
    cam.position.set(0, 0, 5);
    const m = cameraMatrices(cam);
    const id = mul(m.inverseViewProjection.elements, mul(m.projection.elements, m.view.elements));
    for (let i = 0; i < 16; i++) expect(Math.abs(id[i]! - IDENTITY[i]!)).toBeLessThan(1e-5);
  });

  it("eye is the camera's world position under a moved parent that has never been updated", () => {
    // readCamera runs first: nothing has updated the rig's world matrix yet.
    const cam = lookingCamera();
    const rig = new THREE.Object3D();
    rig.position.set(1, 0, -2);
    rig.add(cam);
    const eye = readCamera(cam, FRAME).eye;
    expect(eye).toEqual([4, 2, 6]);
    // Three agrees once it computes the world position itself.
    const w = cam.getWorldPosition(new THREE.Vector3());
    expect([w.x, w.y, w.z]).toEqual([4, 2, 6]);
  });

  it("eye matches a plain camera's position", () => {
    expect(readCamera(lookingCamera(), FRAME).eye).toEqual([3, 2, 8]);
  });

  it("reads a camera moved after the last read", () => {
    const cam = lookingCamera();
    readCamera(cam, FRAME);
    cam.position.set(-1, 0, 5);
    expect(readCamera(cam, FRAME).eye).toEqual([-1, 0, 5]);
  });

  it("fills the object it is given and allocates no new arrays", () => {
    const cam = lookingCamera();
    const into = readCamera(cam, FRAME);
    const arrays = [into.view, into.projection, into.inverseViewProjection, into.eye, into.boxPx, into.boxCss];
    cam.position.set(0, 0, 3);
    const again = readCamera(cam, FRAME, into);
    expect(again).toBe(into);
    expect([again.view, again.projection, again.inverseViewProjection, again.eye, again.boxPx, again.boxCss]).toEqual(arrays);
    expect(again.eye).toEqual([0, 0, 3]);
    expect(arrays[3]).toBe(again.eye);
  });

  it("gives boxes in CSS and buffer px, the ratio and q", () => {
    const c = readCamera(lookingCamera(), FRAME);
    expect(c.boxCss).toEqual({ x: 10, y: 20, w: 300, h: 200 });
    expect(c.boxPx).toEqual({ x: 20, y: 40, w: 600, h: 400 });
    expect(c.dpr).toBe(2);
    expect(c.q).toBe(0.7);
  });

  it("gives identity and an eye at the origin when the scene has no camera", () => {
    const c = readCamera(null, FRAME);
    expect(Array.from(c.view)).toEqual(IDENTITY);
    expect(Array.from(c.inverseViewProjection)).toEqual(IDENTITY);
    expect(c.eye).toEqual([0, 0, 0]);
  });
});
