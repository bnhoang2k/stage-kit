import { Suspense, createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { ReactElement, ReactNode } from "react";
import { createStage } from "../stage/stage.js";
import type { Stage, StageOptions } from "../stage/stage.js";
import type { FadeEdges, SceneDef } from "../types.js";

/** The stage a `<View>` binds to. It is null until the provider has made it (a stage needs the browser). Exported so a page that owns its stage can provide it. */
export const StageContext = createContext<Stage | null>(null);

/**
 * True below a `StageProvider`, from its first render: the stage itself is null until the provider's mount effect makes it, so `useStage()`
 * cannot tell "no provider" from "not made yet". `withStage` reads it to reuse an enclosing provider rather than make a second stage.
 */
export const InStageContext = createContext(false);

/** The stage of the nearest provider, or null before it exists. */
export function useStage(): Stage | null {
  return useContext(StageContext);
}

export { withStage } from "./story.js";
export type { StageDecorator, StoryMoment } from "./story.js";

/**
 * Makes one stage for the tree below it, after the first mount, and disposes it on unmount. `options` are the options of `createStage`,
 * including a `scheduler` built before the stage. They are read once, when the stage is made. `commit` defaults to `flushSync`.
 */
export function StageProvider({ options, children }: { options?: StageOptions; children?: ReactNode }): ReactElement {
  const [stage, setStage] = useState<Stage | null>(null);
  const first = useRef(options);
  useEffect(() => {
    // React commits inside each live frame and each seek step (StageOptions.commit), so content that follows the stage lands in its step.
    const s = createStage({ commit: flushSync, ...first.current });
    setStage(s);
    return () => {
      s.dispose();
      setStage(null);
    };
  }, []);
  return (
    <InStageContext.Provider value={true}>
      <StageContext.Provider value={stage}>{children}</StageContext.Provider>
    </InStageContext.Provider>
  );
}

/** A placeholder `div` that binds `scene` to the stage when it mounts and disposes the view when it unmounts. */
export function View({ scene, edges, className }: { scene: SceneDef; edges?: FadeEdges; className?: string }): ReactElement {
  const stage = useStage();
  const ref = useRef<HTMLDivElement>(null);
  // The edges are compared by value, so a new object with the same sides does not bind again.
  const edgesKey = JSON.stringify(edges ?? null);
  useEffect(() => {
    if (!stage || !ref.current) return;
    const handle = stage.view(ref.current, scene, edges ? { edges } : undefined);
    return () => handle.dispose();
    // `edges` is read through `edgesKey`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, scene, edgesKey]);
  return <div ref={ref} {...(className !== undefined && { className })} />;
}

/**
 * A `Suspense` boundary whose loading is pending work for the stage (`Stage.pending`): registered when the boundary mounts, settled once
 * its children have committed (their effects, and so the views they register, ran first). A seek, or a log the gate feeds, then holds
 * its clock until a lazily mounted section is in, so the section lands at the same page-clock moment in every replay. Live play never waits.
 * `label` names the work in `state().pending`.
 */
export function StageSuspense({ label, fallback = null, children }: { label: string; fallback?: ReactNode; children?: ReactNode }): ReactElement {
  const stage = useStage();
  const release = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    if (!stage) return;
    let done = (): void => {};
    stage.pending(new Promise<void>((r) => (done = r)), label);
    release.current = done;
    return () => {
      done();
      release.current = null;
    };
  }, [stage, label]);
  return (
    <Suspense fallback={fallback}>
      <Landed onLand={() => release.current?.()}>{children}</Landed>
    </Suspense>
  );
}

/** Calls `onLand` after each commit of its children (a passive effect runs after the children's own). */
function Landed({ onLand, children }: { onLand: () => void; children?: ReactNode }): ReactElement {
  useEffect(() => onLand());
  return <>{children}</>;
}
