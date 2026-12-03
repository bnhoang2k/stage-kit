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
 * reads `p`, `beat` and `k` as before. A seek drives the real clock and never this one, so a replay logs nothing.
 */
export function logNavigation(clock, owner, record, now) {
    const wrapped = Object.create(clock);
    const nav = (kind, run) => () => {
        record({ t: now(), kind, owner });
        run();
    };
    return Object.assign(wrapped, {
        advance: nav("step", () => clock.advance()),
        back: nav("back", () => clock.back()),
        input: nav("input", () => clock.input()),
        go: (beat) => {
            record({ t: now(), kind: "go", owner, beat });
            clock.go(beat);
        },
    });
}
