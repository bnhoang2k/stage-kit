import { jsx as _jsx, Fragment as _Fragment } from "react/jsx-runtime";
import { Suspense, createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { createStage } from "../stage/stage.js";
/** The stage a `<View>` binds to. It is null until the provider has made it (a stage needs the browser). Exported so a page that owns its stage can provide it. */
export const StageContext = createContext(null);
/**
 * True below a `StageProvider`, from its first render: the stage itself is null until the provider's mount effect makes it, so `useStage()`
 * cannot tell "no provider" from "not made yet". `withStage` reads it to reuse an enclosing provider rather than make a second stage.
 */
export const InStageContext = createContext(false);
/** The stage of the nearest provider, or null before it exists. */
export function useStage() {
    return useContext(StageContext);
}
export { withStage } from "./story.js";
/**
 * Makes one stage for the tree below it, after the first mount, and disposes it on unmount. `options` are the options of `createStage`,
 * including a `scheduler` built before the stage. They are read once, when the stage is made. `commit` defaults to `flushSync`.
 */
export function StageProvider({ options, children }) {
    const [stage, setStage] = useState(null);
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
    return (_jsx(InStageContext.Provider, { value: true, children: _jsx(StageContext.Provider, { value: stage, children: children }) }));
}
/** A placeholder `div` that binds `scene` to the stage when it mounts and disposes the view when it unmounts. */
export function View({ scene, edges, className }) {
    const stage = useStage();
    const ref = useRef(null);
    // The edges are compared by value, so a new object with the same sides does not bind again.
    const edgesKey = JSON.stringify(edges ?? null);
    useEffect(() => {
        if (!stage || !ref.current)
            return;
        const handle = stage.view(ref.current, scene, edges ? { edges } : undefined);
        return () => handle.dispose();
        // `edges` is read through `edgesKey`.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [stage, scene, edgesKey]);
    return _jsx("div", { ref: ref, ...(className !== undefined && { className }) });
}
/**
 * A `Suspense` boundary whose loading is pending work for the stage (`Stage.pending`): registered when the boundary mounts, settled once
 * its children have committed (their effects, and so the views they register, ran first). A seek, or a log the gate feeds, then holds
 * its clock until a lazily mounted section is in, so the section lands at the same page-clock moment in every replay. Live play never waits.
 * `label` names the work in `state().pending`.
 */
export function StageSuspense({ label, fallback = null, children }) {
    const stage = useStage();
    const release = useRef(null);
    useLayoutEffect(() => {
        if (!stage)
            return;
        let done = () => { };
        stage.pending(new Promise((r) => (done = r)), label);
        release.current = done;
        return () => {
            done();
            release.current = null;
        };
    }, [stage, label]);
    return (_jsx(Suspense, { fallback: fallback, children: _jsx(Landed, { onLand: () => release.current?.(), children: children }) }));
}
/** Calls `onLand` after each commit of its children (a passive effect runs after the children's own). */
function Landed({ onLand, children }) {
    useEffect(() => onLand());
    return _jsx(_Fragment, { children: children });
}
