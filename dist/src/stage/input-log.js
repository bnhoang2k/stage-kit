export function createInputLog() {
    let list = [];
    return {
        push: (e) => void list.push(e),
        events: () => list,
        load(e) {
            list = [...e];
        },
        clear() {
            list = [];
        },
    };
}
/**
 * A beat clock whose `advance`, `back`, `input` and `go` also call `record` (`go` as a "go" event with its beat: a direct pick cuts). Everything else is the clock itself, so a page
 * reads `p`, `beat` and `k` as before. A seek drives the real clock and never this one, so a replay logs nothing. `touch`, when given, runs first on
 * each navigation and on `scroll` (the stage wakes there, and catches its clock up before the event's time is read).
 */
export function logNavigation(clock, owner, record, now, touch) {
    const wrapped = Object.create(clock);
    const nav = (kind, run) => () => {
        touch?.();
        record({ t: now(), kind, owner });
        run();
    };
    return Object.assign(wrapped, {
        advance: nav("step", () => clock.advance()),
        back: nav("back", () => clock.back()),
        input: nav("input", () => clock.input()),
        go: (beat) => {
            touch?.();
            record({ t: now(), kind: "go", owner, beat });
            clock.go(beat);
        },
        scroll: (progress) => {
            touch?.();
            clock.scroll(progress);
        },
    });
}
