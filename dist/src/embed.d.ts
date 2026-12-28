import type { Arriving, Stage, StageOptions } from "./stage/stage.js";
import type { FadeEdges, SceneDef } from "./types.js";
export type MountOptions = {
    /** Bind to this stage instead of the shared one. */
    stage?: Stage;
    /** Options for the shared stage, used only when this call creates it. */
    stageOptions?: StageOptions;
    edges?: FadeEdges;
    arriving?: Arriving;
};
/**
 * Binds `def` to the placeholder `el` on a plain page. It creates the page's stage if none exists. It returns the function that removes the view;
 * the shared stage goes with its last view. A plain page needs no React and no other setup:
 *
 *     import { mountScene } from "stage-kit/embed";
 *     import { scene } from "./scene.js";
 *     mountScene(document.getElementById("view"), scene);
 */
export declare function mountScene(el: HTMLElement, def: SceneDef, opts?: MountOptions): () => void;
