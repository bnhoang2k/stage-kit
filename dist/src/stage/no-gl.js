// The stage of a browser with no WebGL2. three.js cannot make its renderer there, and `createStage` throws. A film page must still show
// its video (`Stage.film`: "with no WebGL2 the video plays the whole film"), so a page that sets `StageOptions.filmFallback` gets this
// stage instead: it draws nothing, its calls do nothing, and only `film` does work. The error is logged once. A page that did not ask
// still gets the throw.
import { createBeatClock } from "../clock/beat-clock.js";
import { createPageClock } from "../clock/page-clock.js";
import { createFilmRun } from "./film-run.js";
import { isReduced } from "./reduced.js";
export function createNoGlStage(error, flags) {
    console.warn(`stage-kit: no WebGL2 here, so the stage draws nothing (${error instanceof Error ? error.message : String(error)})`);
    const clock = createPageClock();
    let film = null;
    const none = () => undefined;
    return {
        view: (el, def) => ({ id: def.id, clock: createBeatClock(def.sheet), dispose: none }),
        actor: () => ({ setOn: none, allowed: false, dispose: none }),
        handoff: () => ({ p: 0, queued: 0, press: none, back: none }),
        guest: () => ({ dispose: none }),
        setFlag: none,
        onFlag: () => none,
        onContext: () => none,
        setValue: none,
        value: () => undefined,
        onValue: () => none,
        bind: () => none,
        bindAnimations: () => none,
        bound: () => [],
        player: (sheet) => ({ clock: createBeatClock(sheet), dispose: none }),
        seek: () => Promise.resolve(),
        pending: none,
        film(el, opts) {
            const why = flags.stageTest ? "?stage-test" : flags.seek ? "?seek" : flags.headless ? "?headless" : isReduced() ? "reduced motion" : null;
            if (why !== null || film !== null) {
                console.info(`stage-kit: film off: ${why ?? "a stage runs one film"}`);
                return { state: () => "off", dispose: none };
            }
            // No live to take over: the machine keeps the video to its end, and the stage runs no frames, so `tick` is never called.
            const run = createFilmRun(el, opts, {
                clock,
                live: false,
                view: () => null,
                others: () => false,
                pendingDone: () => true,
                frame: () => false,
                run: () => null,
                runAt: () => null,
                pinRun: none,
                redraw: none,
                wake: none,
                log: (m) => console.info(`stage-kit: ${m}`),
            });
            film = run;
            return {
                state: () => run.state(),
                dispose() {
                    run.dispose();
                    // The stage may run another film.
                    if (film === run)
                        film = null;
                },
            };
        },
        seekScene: none,
        ready: () => new Promise(none),
        reduced: isReduced(),
        replaying: false,
        now: () => clock.t,
        get renderer() {
            throw error;
        },
        dispose() {
            film?.dispose();
        },
    };
}
