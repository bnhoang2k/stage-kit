import { exercised } from "./check.js";
/**
 * Passes when, after every scene's update and render, the renderer's settings match, no method is replaced and the context lives. The stage
 * records each broken rule per view (`state().hygiene`); this reads the list at every scroll stop. With `--log` the walk plays the log first,
 * so a view an input opens is read too. `tested`: the wanted views exercised at some stop (`exercised`).
 */
export const check = {
    name: "renderer-hygiene",
    subject: "view",
    watch(ctx) {
        const seen = new Map();
        const tested = new Set();
        return {
            visit({ state }) {
                for (const v of state.views)
                    if (ctx.wants(v.id) && exercised(state, v.id))
                        tested.add(v.id);
                for (const e of state.hygiene) {
                    if (!ctx.wants(e.view))
                        continue;
                    const key = `${e.view}\u0000${e.phase}`;
                    const keys = seen.get(key) ?? new Set();
                    for (const k of e.keys)
                        keys.add(k);
                    seen.set(key, keys);
                }
            },
            found: () => ({
                failures: [...seen].map(([key, keys]) => {
                    const [view, phase] = key.split("\u0000");
                    return `renderer-hygiene: scene "${view}" broke a rule in ${phase}: ${[...keys].join(", ")}`;
                }),
                tested: [...tested],
            }),
        };
    },
};
