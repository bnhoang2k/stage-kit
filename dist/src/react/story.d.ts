import type { ReactElement } from "react";
import type { StageOptions } from "../stage/stage.js";
import type { InputEvent } from "../stage/input-log.js";
import type { SceneDef } from "../types.js";
/** A story's moment: one view at beat `beat`, `t` seconds in; or the whole page at `ms` once page player `player` is on the stage. */
export type StoryMoment = {
    scene: string;
    beat: number;
    t: number;
} | {
    player: string;
    ms: number;
    log?: readonly InputEvent[];
};
/** The decorator `withStage` returns, carrying the moment it seeks to, so a test can check the moment against the scene. */
export type StageDecorator = ((Story: () => ReactElement) => ReactElement) & {
    readonly moment: StoryMoment;
};
/**
 * A Storybook decorator: the story shows the real scene at a real moment. It uses the enclosing stage provider (a preview that gives every
 * story one), or mounts its own when there is none or when it is given `options`, and, once the
 * story's view is made (or its page player is registered), seeks it: `seekScene(scene, beat, t)` for a view, or `seek(ms, log)` for the
 * page with a page player (the player has no view to seek alone; its time is the page's). `scene` is the scene's id or its definition.
 * A seek halts the live loop, so the story is a still.
 *
 *     export default { decorators: [withStage({ scene: "track", beat: 1, t: 0.5 })] };
 *     export default { decorators: [withStage({ player: "film", ms: 9000, log: [{ t: 0, kind: "input", owner: "film" }] })] };
 */
export declare function withStage(args: ({
    scene: string | SceneDef;
    beat: number;
    t: number;
} | {
    player: string;
    ms: number;
    log?: readonly InputEvent[];
}) & {
    options?: StageOptions;
}): StageDecorator;
