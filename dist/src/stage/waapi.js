/**
 * Sets every web animation under `root` to the cue's value: paused, with `currentTime` at `k` of the animation's length.
 * Each animation's fill is forced to "both", so the end state holds. The cue's ease shapes the motion, so author the animation itself with `linear` timing. An animation that starts later
 * (a class added) is paused on the next frame. Nothing here reads wall time.
 */
export function writeAnimations(root, k) {
    for (const a of root.getAnimations({ subtree: true })) {
        if (a.playState !== "paused")
            a.pause();
        if (!a.effect)
            continue;
        // At k = 1 the time sits at the animation's end, past its active phase. Without a fill the effect would then drop out and
        // the element snap back to its base style, so every bound animation holds both ends, whatever the author wrote.
        if (a.effect.getTiming().fill !== "both")
            a.effect.updateTiming({ fill: "both" });
        const t = a.effect.getComputedTiming();
        // An endless animation has no end time: one iteration is its length.
        const len = Number.isFinite(t.endTime) ? Number(t.endTime) : Number(t.duration);
        a.currentTime = k * len;
    }
}
