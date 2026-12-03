// The scene of the texel test (snap.html): its left half white, its right half black, split on a whole texel of its target, so any
// resampling between the target and the canvas shows as a grey column at the split.
import type * as T from "three";
import type { SceneDef, StageContext } from "../../../src/index.js";

export const scene: SceneDef = {
  id: "split",
  cost: "light",
  finish: "bypass",
  sheet: {
    scene: "split",
    beats: [{ id: "still", drive: "time", cues: [{ id: "none", role: "static", start: 0, dur: 1, ease: "linear", motion: "nothing moves", rel: "none", src: "test fixture: snap.html" }] }],
  },
  create(ctx: StageContext) {
    const THREE = ctx.THREE as typeof T;
    const sceneGraph = new THREE.Scene();
    // the left half of the clip square: x from -1 to 0, on a target whose width is even, so the split is on a texel boundary
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
    camera.position.z = 1;
    const material = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 1, 1) });
    const half = new THREE.Mesh(new THREE.PlaneGeometry(1, 2), material);
    half.position.x = -0.5;
    sceneGraph.add(half);
    return {
      update: () => ({ same: true }),
      render(target: T.WebGLRenderTarget) {
        ctx.renderer.setRenderTarget(target);
        ctx.renderer.render(sceneGraph, camera);
      },
      dispose() {
        material.dispose();
        half.geometry.dispose();
      },
    };
  },
};

/** A diagonal split (the lower-left triangle white): a multisampled target blends its edge pixels; with `samples: 0` none blend. */
function diagonalDef(id: string, samples: 0 | undefined): SceneDef {
  return {
    id,
    cost: "light",
    finish: "bypass",
    ...(samples === 0 && { samples }),
    sheet: {
      scene: id,
      beats: [{ id: "still", drive: "time", cues: [{ id: `${id}-none`, role: "static", start: 0, dur: 1, ease: "linear", motion: "nothing moves", rel: "none", src: "test fixture: snap.html" }] }],
    },
    create(ctx: StageContext) {
      const THREE = ctx.THREE as typeof T;
      const sceneGraph = new THREE.Scene();
      const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
      camera.position.z = 1;
      const material = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 1, 1) });
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 0.7, 0]), 3));
      sceneGraph.add(new THREE.Mesh(geometry, material));
      return {
        update: () => ({ same: true }),
        render(target: T.WebGLRenderTarget) {
          ctx.renderer.setRenderTarget(target);
          ctx.renderer.render(sceneGraph, camera);
        },
        dispose() {
          material.dispose();
          geometry.dispose();
        },
      };
    },
  };
}
export const diagonal = diagonalDef("diagonal", 0);
export const diagonalMsaa = diagonalDef("diagonal-msaa", undefined);
