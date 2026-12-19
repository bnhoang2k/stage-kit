import type { ReactElement, ReactNode } from "react";
import type { Stage, StageOptions } from "../stage/stage.js";
import type { FadeEdges, SceneDef } from "../types.js";
/** The stage a `<View>` binds to. It is null until the provider has made it (a stage needs the browser). Exported so a page that owns its stage can provide it. */
export declare const StageContext: import("react").Context<Stage | null>;
/**
 * True below a `StageProvider`, from its first render: the stage itself is null until the provider's mount effect makes it, so `useStage()`
 * cannot tell "no provider" from "not made yet". `withStage` reads it to reuse an enclosing provider rather than make a second stage.
 */
export declare const InStageContext: import("react").Context<boolean>;
/** The stage of the nearest provider, or null before it exists. */
export declare function useStage(): Stage | null;
export { withStage } from "./story.js";
export type { StageDecorator, StoryMoment } from "./story.js";
/**
 * Makes one stage for the tree below it, after the first mount, and disposes it on unmount. `options` are the options of `createStage`,
 * including a `scheduler` built before the stage. They are read once, when the stage is made. `commit` defaults to `flushSync`.
 */
export declare function StageProvider({ options, children }: {
    options?: StageOptions;
    children?: ReactNode;
}): ReactElement;
/** A placeholder `div` that binds `scene` to the stage when it mounts and disposes the view when it unmounts. */
export declare function View({ scene, edges, className }: {
    scene: SceneDef;
    edges?: FadeEdges;
    className?: string;
}): ReactElement;
/**
 * A `Suspense` boundary whose loading is pending work for the stage (`Stage.pending`): registered when the boundary mounts, settled once
 * its children have committed (their effects, and so the views they register, ran first). A seek, or a log the gate feeds, then holds
 * its clock until a lazily mounted section is in, so the section lands at the same page-clock moment in every replay. Live play never waits.
 * `label` names the work in `state().pending`.
 */
export declare function StageSuspense({ label, fallback, children }: {
    label: string;
    fallback?: ReactNode;
    children?: ReactNode;
}): ReactElement;
