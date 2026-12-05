import { createBeatClock } from "../clock/beat-clock.js";
/** A view more than this many window heights from the window is parked. Parking: a view more than about two screens away is parked. */
export const PARK_SCREENS = 2;
/** A view within this many window heights of the window is warmed. Warm-up: a view within about one screen. */
export const WARM_SCREENS = 1;
/**
 * Where in a beat a warm draw sits: its start and its middle. src: each beat's start and middle; 0.5 is the deck study, "once at full beat progress and once at 0.5".
 */
export const WARM_BEAT_AT = [0, 0.5];
/** The hand-off progress values a warm draw uses. src: the deck study, "transition probe p [0.2,0.5,0.8]". */
export const WARM_PROBES = [0.2, 0.5, 0.8];
/** The step a warm draw gives a scene, seconds. src: the deck study, "steps by 1e-4 s". */
export const WARM_DT = 1e-4;
/**
 * The vertical gap between a box and the drawn band (the window, and `margin` CSS px above and below it), in CSS px. 0 when they overlap.
 * `box` is in window coordinates. With margin 0 the band is the window.
 */
export function gapFromWindow(box, winH, margin = 0) {
    if (box.y > winH + margin)
        return box.y - winH - margin;
    if (box.y + box.h < -margin)
        return -margin - (box.y + box.h);
    return 0;
}
/** True when the view is more than `PARK_SCREENS` window heights from the drawn band. */
export const isFar = (box, winH, margin = 0) => gapFromWindow(box, winH, margin) > PARK_SCREENS * winH;
/** True when the view is within `WARM_SCREENS` window heights of the drawn band. */
export const isNear = (box, winH, margin = 0) => gapFromWindow(box, winH, margin) < WARM_SCREENS * winH;
/**
 * A fresh clock put at the start (`at` 0) or part-way (`at` 0.5) through beat `beat`, every earlier beat complete, then given one
 * step of `WARM_DT`. src: the deck study, "resets state to complete, steps by 1e-4 s and renders".
 */
export function clockAt(sheet, beat, at) {
    const c = createBeatClock(sheet);
    c.place(beat, at);
    c.step(WARM_DT);
    return c;
}
/**
 * Draws the view once at each beat's start and middle, with each shadow-map type seen, then its arriving hand-offs at the probe
 * points. Between draws it waits one frame, and longer while `admitted()` is false. It stops quietly when `live()` turns false.
 */
export async function warm(view) {
    const draws = [];
    const shadows = view.shadows();
    const types = shadows.length > 0 ? [...shadows] : [null];
    view.sheet.beats.forEach((_, beat) => {
        for (const at of WARM_BEAT_AT) {
            const clock = clockAt(view.sheet, beat, at);
            for (const type of types)
                draws.push(() => view.draw(clock, type));
        }
    });
    draws.push(...view.arrivingDraws(WARM_PROBES));
    let drew = false;
    // The first draw comes on the frame after the ask, so warm-up never runs inside the stage's own frame step.
    await view.nextFrame();
    try {
        for (const draw of draws) {
            // A denied build waits a frame at a time, and draws again once admitted (or stops if the view goes).
            if (!view.live())
                return;
            while (!view.admitted()) {
                await view.nextFrame();
                if (!view.live())
                    return;
            }
            drew = true;
            draw();
            await view.nextFrame();
        }
    }
    finally {
        // A stop part-way gives the scene its state back too, as a full run does.
        if (drew)
            view.done();
    }
}
