import { writeAnimations } from "./waapi.js";
/** Cue-driven writes to page content. The stage calls `run` before it reads any box, so a box never trails its placeholder. */
export function createBindings() {
    const list = new Set();
    return {
        add(el, owner, cueId, write) {
            const b = { el, owner, cueId, write };
            list.add(b);
            return () => {
                list.delete(b);
            };
        },
        run(clockOf) {
            for (const b of [...list]) {
                const clock = clockOf(b.owner);
                if (!clock)
                    continue;
                try {
                    b.write(b.el, clock.k(b.cueId));
                }
                catch (e) {
                    list.delete(b);
                    console.error(`stage-kit: binding of cue "${b.cueId}" on "${b.owner}" failed and was removed: ${e instanceof Error ? e.message : String(e)}`);
                }
            }
        },
        dropOwner(owner) {
            for (const b of [...list])
                if (b.owner === owner)
                    list.delete(b);
        },
        clear: () => list.clear(),
        elements: () => [...new Set([...list].map((b) => b.el))],
        clocked: () => [...new Set([...list].filter((b) => b.write !== writeAnimations).map((b) => b.el))],
    };
}
