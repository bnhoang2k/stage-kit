import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useContext, useEffect } from "react";
import { InStageContext, StageProvider, useStage } from "./index.js";
/**
 * Seeks to the moment once its view's scene is made or its player is registered (`Stage.ready`), so a view that page code registers after
 * its own async work (imports, a fetch, an engine build) is seeked when it lands, not missed at mount. Nothing happens after unmount.
 */
function Seek({ moment }) {
    const stage = useStage();
    const key = JSON.stringify(moment);
    useEffect(() => {
        if (!stage)
            return;
        let live = true;
        const id = "scene" in moment ? moment.scene : moment.player;
        void stage.ready(id).then(() => {
            if (!live)
                return;
            if ("scene" in moment)
                stage.seekScene(moment.scene, moment.beat, moment.t);
            else
                void stage.seek(moment.ms, moment.log ?? []);
        });
        return () => {
            live = false;
        };
        // `moment` is read through `key`.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [stage, key]);
    return null;
}
/**
 * The stage the story seeks: an enclosing provider's when there is one and no `options` are given (one stage per story: a second one
 * would cost a second WebGL context and a second loop), else a provider of its own.
 */
function Scope({ options, children }) {
    const inside = useContext(InStageContext);
    if (inside && !options)
        return _jsx(_Fragment, { children: children });
    return _jsx(StageProvider, { ...(options && { options }), children: children });
}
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
export function withStage(args) {
    const moment = "scene" in args
        ? { scene: typeof args.scene === "string" ? args.scene : args.scene.id, beat: args.beat, t: args.t }
        : { player: args.player, ms: args.ms, ...(args.log && { log: args.log }) };
    const decorator = (Story) => (_jsxs(Scope, { options: args.options, children: [_jsx(Story, {}), _jsx(Seek, { moment: moment })] }));
    return Object.assign(decorator, { moment });
}
