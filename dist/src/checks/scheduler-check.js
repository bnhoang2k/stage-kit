const isOn = (s, id) => s.participants.some((p) => p.id === id && p.on);
/** True when every condition of a hold holds, read from the scheduler's own flags and on-states. */
function applies(s, hold) {
    return hold.when.every((c) => ("flag" in c ? (s.flags[c.flag] ?? false) === c.is : c.state === "on" ? isOn(s, c.participant) : !isOn(s, c.participant)));
}
/**
 * Passes when at most `maxHeavy` heavy participants update in a frame and every hold holds: while all of a hold's conditions are true, none of
 * the participants it names updates. It judges what ran in the last frame (the views the stage really updated) against the scheduler's own rules
 * and inputs (`scheduler.inspect()`), at every scroll stop, so the rules are not read from the code under test.
 */
export const check = {
    name: "scheduler",
    subject: "page",
    watch() {
        const failures = new Set();
        let any = false;
        return {
            visit({ state: { scheduler: s } }) {
                any ||= s.participants.length > 0;
                // What ran: the views whose update the stage really called, and the actors the scheduler allowed (an actor's update is the page's own code).
                const actors = new Set(s.participants.filter((p) => p.kind === "actor").map((p) => p.id));
                const updating = new Set([...s.ran, ...s.decisions.filter((d) => d.mode === "update" && actors.has(d.id)).map((d) => d.id)]);
                const heavy = s.participants.filter((p) => p.cost === "heavy" && updating.has(p.id));
                if (!(heavy.length <= s.maxHeavy)) {
                    failures.add(`scheduler: ${heavy.length} heavy participants updated in one frame (${heavy.map((p) => p.id).join(", ")}); maxHeavy is ${s.maxHeavy}`);
                }
                for (const hold of s.holds) {
                    if (!applies(s, hold))
                        continue;
                    for (const id of hold.hold)
                        if (updating.has(id))
                            failures.add(`scheduler: "${id}" updated while a hold names it`);
                }
            },
            found: () => ({ failures: [...failures], ...(!any && { na: "the page gives its scheduler nothing to run" }) }),
        };
    },
};
