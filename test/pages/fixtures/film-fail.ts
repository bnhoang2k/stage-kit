// Fixture for a film view whose scene fails while live: a film view with no hand-off, whose scene throws once the test sets `__fx.fail`.
// The video and the sidecar are the test's own (test-results/film-fail), so nothing is recorded.
import type * as T from "three";
import { createStage } from "../../../src/index.js";

const stage = createStage({ margin: 0, filmFallback: true });
const el = document.getElementById("letter") as HTMLElement;
const film = stage.film(el, { sources: [{ src: "/test-results/film-fail/take.mp4", type: 'video/mp4; codecs="av01.0.05M.08"' }], sidecar: "/test-results/film-fail/take.json", code: "x" });
const fx = { film, fail: false };
stage.view(el, {
  id: "letter",
  cost: "light",
  sheet: { scene: "letter", beats: [{ id: "only", drive: "time", cues: [] }] },
  create(ctx) {
    const THREE = ctx.THREE as typeof T;
    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
    return {
      update() {
        if (fx.fail) throw new Error("the fixture's planned failure while live");
      },
      render(target) {
        ctx.renderer.setRenderTarget(target);
        ctx.renderer.render(scene, camera);
      },
      dispose() {},
    };
  },
});
(window as unknown as { __fx: typeof fx }).__fx = fx;
