import { createStage } from "./stage/stage.js";
/** The stage `mountScene` shares, and how many views are bound to it. */
let shared = null;
/**
 * Binds `def` to the placeholder `el` on a plain page. It creates the page's stage if none exists. It returns the function that removes the view;
 * the shared stage goes with its last view. A plain page needs no React and no other setup:
 *
 *     import { mountScene } from "stage-kit/embed";
 *     import { scene } from "./scene.js";
 *     mountScene(document.getElementById("view"), scene);
 */
export function mountScene(el, def, opts = {}) {
    const own = opts.stage;
    const created = !own && !shared;
    if (created)
        shared = { stage: createStage(opts.stageOptions), mounted: 0 };
    const use = own ? null : shared;
    const stage = own ?? use.stage;
    let handle;
    try {
        handle = stage.view(el, def, { ...(opts.edges && { edges: opts.edges }), ...(opts.arriving && { arriving: opts.arriving }) });
    }
    catch (e) {
        // A stage this call made, with no view, would hold a canvas for nothing.
        if (created && use) {
            use.stage.dispose();
            shared = null;
        }
        throw e;
    }
    if (use)
        use.mounted++;
    let done = false;
    return () => {
        if (done)
            return;
        done = true;
        handle.dispose();
        if (own || !use)
            return;
        use.mounted--;
        if (use.mounted === 0 && shared === use) {
            use.stage.dispose();
            shared = null;
        }
    };
}
