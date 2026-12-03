// A scene with idle life and pointer-driven state, for the seek tests. It reads its randomness from `ctx.random` and its time from the
// frame state, so a seek can replay it: the plane follows the cue "reveal", a corner square spins with the page clock (idle life, off with
// `still`), its colour flickers from the seeded random stream (idle life too), and a dot follows the last pointer move.
import type * as T from "three";
import type { CueSheet, EaseName, GradeInput, SceneDef } from "../../../src/index.js";

/** A grade that leaves the light alone: no curve, no vignette, no grain, no bloom. */
const IDENTITY: GradeInput = { tone: "none", vignette: 0, grain: 0, bloom: { strength: 0 } };

/** The numbers that time the scene, in seconds, and the easing of its cues. The page holds them in its `MOTION` const. */
export type LiveMotion = { reveal: number; press: number; ease: EaseName };

const cue = (id: string, dur: number, ease: EaseName) => ({ id, role: "lead" as const, start: 0, dur, ease, src: "test", motion: "m", rel: "none" });

/** Three beats: a set-up beat with no length, the reveal (a time beat), and a press that waits for input. */
export function liveSheet(id: string, motion: LiveMotion): CueSheet {
  return {
    scene: id,
    beats: [
      { id: "set", drive: "time", hold: 0, cues: [cue("base", 0, motion.ease)] },
      { id: "reveal", drive: "time", cues: [cue("reveal", motion.reveal, motion.ease)] },
      { id: "press", drive: "input", cues: [cue("press", motion.press, motion.ease)] },
    ],
  };
}

export type LiveLog = { updates: number; renders: number; pointer: { kind: string; x: number; y: number }[] };

export function liveScene(id: string, motion: LiveMotion, opts: { still: boolean; bypass: boolean }, log: LiveLog): SceneDef {
  return {
    id,
    cost: "light",
    // Under `bypass` the view skips the finishing pass, so no grain or dither (their seed is the frame index) is in the picture.
    ...(opts.bypass && { finish: "bypass" as const }),
    sheet: liveSheet(id, motion),
    create(ctx) {
      const THREE = ctx.THREE as typeof T;
      const sc = new THREE.Scene();
      const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
      camera.position.z = 1;
      const plane = new THREE.MeshBasicMaterial();
      sc.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), plane));
      const spinMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const spinner = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.3), spinMat);
      spinner.position.set(0.6, 0.6, 0.1);
      sc.add(spinner);
      const dotMat = new THREE.MeshBasicMaterial({ color: 0x000000 });
      const dot = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.2), dotMat);
      dot.position.z = 0.2;
      dot.visible = false;
      sc.add(dot);
      let w = 1;
      let h = 1;
      return {
        resize(box) {
          w = box.w;
          h = box.h;
        },
        update(s) {
          s.grade(IDENTITY);
          log.updates++;
          const reveal = s.k("reveal");
          plane.color.setRGB(0.15 + 0.5 * reveal, 0.2 + 0.2 * s.k("press"), 0.5 - 0.3 * reveal);
          // Idle life: the spinner turns with the page clock. Under `still` it holds.
          if (!opts.still) {
            spinner.rotation.z = s.t * 2;
            spinMat.color.setRGB(0.5 + 0.5 * ctx.random(), 0.5 + 0.5 * ctx.random(), 0.5 + 0.5 * ctx.random());
          }
        },
        render(target: T.WebGLRenderTarget) {
          log.renders++;
          ctx.renderer.setRenderTarget(target);
          ctx.renderer.render(sc, camera);
        },
        pointer(e) {
          log.pointer.push({ kind: e.kind, x: e.x, y: e.y });
          if (e.kind === "leave" || e.kind === "cancel") dot.visible = false;
          else {
            dot.visible = true;
            dot.position.set((e.x / w) * 2 - 1, 1 - (e.y / h) * 2, 0.2);
          }
        },
        reset() {
          dot.visible = false;
        },
        dispose() {
          plane.dispose();
          spinMat.dispose();
          dotMat.dispose();
        },
      };
    },
  };
}
