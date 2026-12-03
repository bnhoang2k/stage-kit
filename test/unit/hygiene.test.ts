import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { RENDERER_KEYS, StageRuleError, diffRenderer, guardRenderer, restoreRenderer, snapshotRenderer } from "../../src/stage/hygiene.ts";

/** Just enough of a renderer for the snapshot code: the fields and getters it reads, no GL. */
function fake(): THREE.WebGLRenderer {
  const r = {
    shadowMap: { type: THREE.PCFShadowMap, enabled: false, autoUpdate: true, needsUpdate: false },
    autoClear: true,
    localClippingEnabled: false,
    clippingPlanes: [] as THREE.Plane[],
    toneMapping: THREE.NoToneMapping,
    outputColorSpace: THREE.LinearSRGBColorSpace,
    _color: new THREE.Color(0, 0, 0),
    _alpha: 0,
    _target: null as THREE.WebGLRenderTarget | null,
    _vp: new THREE.Vector4(0, 0, 100, 50),
    _sc: new THREE.Vector4(0, 0, 100, 50),
    _sct: false,
    getClearColor(t: THREE.Color) {
      return t.copy(this._color);
    },
    getClearAlpha() {
      return this._alpha;
    },
    setClearColor(c: THREE.Color, a: number) {
      this._color.copy(c);
      this._alpha = a;
    },
    setClearAlpha(a: number) {
      this._alpha = a;
    },
    getRenderTarget() {
      return this._target;
    },
    setRenderTarget(t: THREE.WebGLRenderTarget | null) {
      this._target = t;
    },
    getViewport(t: THREE.Vector4) {
      return t.copy(this._vp);
    },
    setViewport(v: THREE.Vector4) {
      this._vp.copy(v);
    },
    getScissor(t: THREE.Vector4) {
      return t.copy(this._sc);
    },
    setScissor(v: THREE.Vector4) {
      this._sc.copy(v);
    },
    getScissorTest() {
      return this._sct;
    },
    setScissorTest(b: boolean) {
      this._sct = b;
    },
    render() {},
    clear() {},
    compile() {},
    resetState() {},
    dispose() {},
    forceContextLoss() {},
    setPixelRatio() {},
    setSize() {},
  };
  return r as unknown as THREE.WebGLRenderer;
}

describe("renderer hygiene (no GL)", () => {
  it("lists the fifteen keys", () => {
    expect(RENDERER_KEYS).toHaveLength(15);
    expect(new Set(RENDERER_KEYS).size).toBe(15);
  });

  it("an untouched renderer diffs to nothing", () => {
    const r = fake();
    expect(diffRenderer(snapshotRenderer(r), snapshotRenderer(r))).toEqual([]);
  });

  it("colours and vectors compare by value, not identity", () => {
    const r = fake();
    const a = snapshotRenderer(r);
    r.setClearColor(new THREE.Color(0, 0, 0), 0);
    r.setViewport(new THREE.Vector4(0, 0, 100, 50));
    expect(diffRenderer(a, snapshotRenderer(r))).toEqual([]);
    r.setClearColor(new THREE.Color(0.5, 0, 0), 0);
    r.setViewport(new THREE.Vector4(0, 0, 100, 51));
    expect(diffRenderer(a, snapshotRenderer(r))).toEqual(["clearColor", "viewport"]);
  });

  it("clippingPlanes differ by array identity and by contents", () => {
    const r = fake();
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 1);
    r.clippingPlanes.push(plane);
    const a = snapshotRenderer(r);
    plane.constant = 2;
    expect(diffRenderer(a, snapshotRenderer(r))).toEqual(["clippingPlanes"]);
    plane.constant = 1;
    r.clippingPlanes = [plane];
    expect(diffRenderer(a, snapshotRenderer(r))).toEqual(["clippingPlanes"]);
  });

  it("restore puts the same array and plane values back", () => {
    const r = fake();
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 1);
    r.clippingPlanes.push(plane);
    const keep = r.clippingPlanes;
    const a = snapshotRenderer(r);
    plane.constant = 9;
    r.clippingPlanes = [];
    restoreRenderer(r, a);
    expect(r.clippingPlanes).toBe(keep);
    expect(r.clippingPlanes).toEqual([plane]);
    expect(plane.constant).toBe(1);
  });

  it("shadowMap.needsUpdate counts only when a scene set it and left it", () => {
    const r = fake();
    const off = snapshotRenderer(r);
    r.shadowMap.needsUpdate = true;
    const on = snapshotRenderer(r);
    // false to true: a scene set it and three never used it.
    expect(diffRenderer(off, on)).toEqual(["shadowMap.needsUpdate"]);
    // true to false: three cleared it while rendering. Not a violation.
    expect(diffRenderer(on, off)).toEqual([]);
  });

  it("restore clears a stale needsUpdate but never sets one", () => {
    const r = fake();
    const off = snapshotRenderer(r);
    r.shadowMap.needsUpdate = true;
    restoreRenderer(r, off);
    expect(r.shadowMap.needsUpdate).toBe(false);
    r.shadowMap.needsUpdate = true;
    const on = snapshotRenderer(r);
    r.shadowMap.needsUpdate = false;
    restoreRenderer(r, on);
    expect(r.shadowMap.needsUpdate).toBe(false);
  });

  it("guardRenderer throws StageRuleError for a banned call, names it, and restores the method", () => {
    const r = fake();
    const original = r.forceContextLoss;
    const g = guardRenderer(r);
    expect(() => r.forceContextLoss()).toThrow(StageRuleError);
    expect(() => r.setSize(1, 1)).toThrow(/setSize/);
    expect(g.release()).toEqual(["forceContextLoss", "setSize"]);
    expect(r.forceContextLoss).toBe(original);
  });

  it("guardRenderer names a replaced render and puts the original back", () => {
    const r = fake();
    const original = r.render;
    const g = guardRenderer(r);
    r.render = () => {};
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    expect(g.release()).toEqual(["shadowMap.type", "render"]);
    expect(r.render).toBe(original);
    expect(r.shadowMap.type).toBe(THREE.PCFShadowMap);
  });
});
