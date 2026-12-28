// The take's camera crew: the shot list. Each shot is a camera of its own that flies along with the letter (stage-kit's createShots, trail and
// sway); the picture cuts from one to the next. Places are town coordinates, seconds are the take's. Every number is by eye.
import { createShots, sway, trail } from "../../../src/index.js";
import { ease } from "./paper.js";
import { DOOR, LANE_X, SEA_Y, WATER_Y, lateLetter } from "./route.js";
import { realSeaHeight, realSwellShare } from "./realcoast.js";
import { waterLevel } from "./water.js";
const mix = (a, b, k) => a + (b - a) * k;
const add = (a, ...bs) => bs.reduce((s, b) => [s[0] + b[0], s[1] + b[1], s[2] + b[2]], a);
const lerp = (a, b, k) => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];
const unit = (v) => {
    const l = Math.hypot(...v);
    return [v[0] / l, v[1] / l, v[2] / l];
};
/** The cut from night to dawn: the plane crosses the moon, and the next camera sees it by day. */
export const DAYBREAK = 8.6;
/**
 * The shot list. `letter`: where the letter is at `t` (take.ts letterAt). `size`: its size as a share of the desk's (take.ts realScale).
 */
export function makeCrew(letter, size) {
    const fly = trail(letter, 0.35, { within: [4, 13.4] });
    const tight = trail(letter, 0.2, { within: [4, 13.4] });
    const fall = trail(letter, 0.14, { within: [15.2, 17.75] });
    const afloat = trail(letter, 0.4, { within: [17.7, 36.4] });
    const river = trail(letter, 0.3, { within: [24.6, 36.4] });
    /** How far the swell lifts the boat, a moment late: the camera is in a boat of its own. */
    const ride = (t) => {
        let y = 0;
        for (let i = 0; i < 6; i++) {
            const q = letter(t - i * 0.08);
            y += (realSeaHeight(q[0], q[2], t - i * 0.08) * realSwellShare(t - i * 0.08, q[2])) / 6;
        }
        return y;
    };
    const step = trail(letter, 0.4, { within: [36, 38.9] });
    const inside = trail(letter, 0.3, { within: [38.6, 46] });
    /** The way to the drawn moon (look.ts REAL_NIGHT sky.to). */
    const moon = unit([0.21, 0.215, -0.95]);
    const list = [
        // The desk, the fold, out of the window: one ride.
        { id: "desk", from: 0, frame: (t, { base }) => ({ ...base, eye: add(base.eye, sway(t, 0.006, 1)) }) },
        // Out over the roofs, close behind it.
        {
            id: "chase",
            from: 5.2,
            frame: (t) => {
                const p = fly(t);
                const s = size(t) / 0.3;
                const k = ease(t, 5.2, 7.1);
                return { eye: add(p, [-0.2 - 0.1 * k, (0.24 + 0.12 * k) * s, (0.46 + 0.08 * k) * s], sway(t, 0.006, 2)), look: add(p, [0.12, -0.1 - 0.06 * k, -0.6]), fov: 50, roll: -0.09 * k };
            },
            aperture: 0.003,
        },
        // From under it, across the moon.
        {
            id: "moon",
            from: 7.1,
            frame: (t) => {
                const p = fly(t);
                const k = (t - 7.1) / 1.5;
                const a = mix(0.3, -0.12, k);
                const d = [moon[0] * Math.cos(a) - moon[2] * Math.sin(a), 0.16, moon[0] * Math.sin(a) + moon[2] * Math.cos(a)];
                return { eye: add(p, [-d[0] * 0.6, -d[1] * 0.6 - 0.02, -d[2] * 0.6], sway(t, 0.005, 3)), look: add(p, [d[0] * 0.4, 0.05, d[2] * 0.4]), fov: 40, roll: 0.05 };
            },
            aperture: 0.004,
        },
        // Day, from the side: the town under it.
        {
            id: "daybreak",
            from: DAYBREAK,
            frame: (t) => {
                const p = fly(t);
                const k = ease(t, DAYBREAK, 11);
                return { eye: add(p, [-0.6 - 0.06 * k, -0.07 + 0.05 * k, 0.5 - 0.3 * k], sway(t, 0.006, 4)), look: add(p, [0.3, 0.02 - 0.03 * k, -0.14]), fov: 46 };
            },
            aperture: 0.003,
        },
        // The rain finds it.
        {
            id: "rain",
            from: 11,
            frame: (t) => {
                const p = tight(t);
                const k = ease(t, 11, 12.5);
                return { eye: add(p, [0.34 - 0.08 * k, 0.12, 0.4 + 0.04 * k], sway(t, 0.004, 5)), look: add(p, [-0.05, -0.01, -0.2]), fov: 40, roll: 0.05 };
            },
            aperture: 0.007,
        },
        // Down on the slates, below the letter: it looks up the slope to the ridge and the stack under the storm. The camera waits; the letter lands in its
        // picture, and later comes down at it.
        {
            id: "roof",
            from: 12.5,
            frame: (t) => {
                const k = ease(t, 12.6, 15);
                const p = letter(Math.max(t, 13.5));
                return { eye: add([-1.06 + 0.1 * k, -2.55 + 0.02 * k, -26.86 - 0.06 * k], sway(t, 0.004, 6)), look: [mix(-0.3, p[0], 0.5), -2.32 + 0.5 * (p[1] + 2.42), mix(-27.38, p[2], 0.5)], fov: 40, roll: -0.03 };
            },
            aperture: 0.006,
        },
        // Above it as it slides for the edge, the lit town below.
        {
            id: "slide",
            from: 15.12,
            frame: (t) => {
                const p = trail(letter, 0.16, { within: [12.5, 16] })(t);
                const k = ease(t, 15.1, 16);
                // Over 0.12 off the slates.
                return { eye: add(p, [0.3 - 0.05 * k, 0.36 + 0.03 * k, 0.34], sway(t, 0.004, 17)), look: add(p, [-0.16, -0.06 * k, -0.24]), fov: 46, roll: 0.05 * k };
            },
            aperture: 0.004,
        },
        // Over the edge with it.
        {
            id: "fall",
            from: 16.05,
            frame: (t) => {
                const p = fall(t);
                const q = letter(Math.min(Math.max(t - 0.13, 15.4), 17.7));
                const k = ease(t, 17, 17.7);
                return {
                    eye: add([mix(q[0], p[0], 0.6) - 0.1 + 0.16 * k, Math.max(q[1] + mix(0.34, 0.18, k), WATER_Y + 0.18), q[2] + mix(0.34, 0.2, k)], sway(t, 0.004, 7)),
                    look: add(p, [0, -0.05 * (1 - k) + 0.03 * k, -0.12 - 0.1 * k]),
                    fov: mix(58, 46, k),
                };
            },
            aperture: 0.003,
            shutter: 1 / 60,
        },
        // On the water: from right above, close, as it opens; then the camera sinks to the water, and the pipe's mouth rises behind the boat.
        {
            id: "gutter",
            from: 17.6,
            frame: (t) => {
                const p = afloat(t);
                const k = ease(t, 18.9, 20.4);
                const above = Math.max(letter(t)[1] - WATER_Y, 0);
                return {
                    // At the end it rises a little: over 0.09 off the moored boat.
                    eye: add([LANE_X + mix(-0.27, -0.15, k), WATER_Y + mix(0.5, 0.18, k) + 0.015 * ease(t, 20.6, 21.4), p[2] + mix(0.24, 0.48, k)], sway(t, 0.004, 8)),
                    look: [LANE_X + 0.03 * k, WATER_Y + mix(0, 0.1, k) + 0.3 * above, p[2] - mix(0.02, 0.25, k)],
                    fov: 44,
                    roll: 0.1 * (1 - k),
                };
            },
            aperture: 0.005,
        },
        // Behind it into the culvert: one ride out to the light.
        {
            id: "culvert",
            from: 21.5,
            frame: (t) => {
                const p = afloat(t);
                const z = p[2] + 0.52;
                const drop = ease(t, 21.5, 22.4);
                // Over the lip of the drop the camera stands up and looks down after it, so the water's edge never hides the boat.
                const over = ease(t, 21.4, 22) * (1 - ease(t, 22.7, 23.4));
                const y = letter(t)[1];
                return { eye: add([LANE_X - 0.05, waterLevel(z) + mix(0.2, 0.17, drop) + 0.17 * over, z], sway(t, 0.003, 9)), look: [LANE_X, mix(waterLevel(p[2] - 0.5) + 0.09, y + 0.02, over), p[2] - mix(0.5, 0.1, over)], fov: 47 };
            },
            aperture: 0.005,
        },
        // In front of it in the brook, the arch behind.
        {
            id: "brook",
            from: 25,
            frame: (t) => {
                const p = river(t);
                const k = ease(t, 25, 27.1);
                return { eye: add([p[0] - mix(0.46, 0.52, k), SEA_Y + 0.14 + 0.02 * k, p[2] - mix(0.4, 0.05, k)], sway(t, 0.004, 10)), look: add([p[0] + 0.1, SEA_Y + 0.09, p[2] + mix(0.06, -0.05, k)]), fov: 44 };
            },
            aperture: 0.005,
        },
        // Along the bank with it, out to the open water.
        {
            id: "bank",
            from: 27.1,
            frame: (t) => {
                const p = river(t);
                const k = ease(t, 27, 30.4);
                return { eye: add([p[0] - 0.24 - 0.08 * k, SEA_Y + 0.2 + 0.05 * k, p[2] + 0.6 + 0.16 * k], sway(t, 0.005, 11)), look: [p[0] + 0.14 + 0.12 * k, SEA_Y + 0.13 + 0.03 * k, p[2] - 1.2], fov: 45 };
            },
            aperture: 0.0045,
        },
        // The sea: low over the swell, the sun ahead.
        {
            id: "sea",
            from: 30.2,
            frame: (t) => {
                const p = river(t);
                const y = SEA_Y + 0.88 * ride(t);
                const k = ease(t, 30.2, 33.3);
                // Then it swings round the boat, from the sun to the cottage it is turning to: one picture holds both.
                const g = ease(t, 32.5, 35);
                const away = unit([p[0] - 6.4, 0, p[2] - DOOR.z]);
                const from = Math.atan2(mix(0.26, 0.42, k), 0.72);
                const to = Math.atan2(away[0], away[2]);
                const turn = ((((to - from) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
                const a = from + turn * g;
                const s = size(t) / 0.3;
                const d = mix(0.8, mix(0.95, 1.05, g) * mix(1, s, 0.75), g);
                const e = [Math.sin(a) * d, 0, Math.cos(a) * d];
                const r = [Math.cos(a), 0, -Math.sin(a)];
                const o = mix(-0.12 - 0.1 * k, 0.12, g);
                return { eye: add([p[0] + e[0], y + mix(0.2 + 0.03 * k, 0.26 * mix(1, s, 0.5), g), p[2] + e[2]], sway(t, 0.006, 12)), look: [p[0] - e[0] * 0.8 + r[0] * o, y + mix(0.17, 0.27 * mix(1, s, 0.5), g), p[2] - e[2] * 0.8 + r[2] * o], fov: mix(43, 47, g), roll: 0.018 * Math.sin(t * 1.3) };
            },
            aperture: 0.004,
        },
        // The doorstep, from the side: it opens, folds and slides at the light under the door.
        {
            id: "doorstep",
            from: 36,
            frame: (t) => {
                const k = ease(t, 36.1, 38.5);
                const p = step(t);
                return { eye: add([mix(3.95, 4.3, k), mix(-9.4, -9.72, k), mix(-83.2, -82.2, k)], sway(t, 0.006, 14)), look: [mix(p[0], 5, 0.4) + 0.24, mix(-10.06, -10.14, k), mix(p[2], -80.6, 0.4)], fov: 42 };
            },
            aperture: 0.008,
        },
        // From inside: it comes in under the door.
        {
            id: "inside",
            from: 38.7,
            frame: (t) => {
                const k = ease(t, 38.7, 40.2);
                return { eye: add([mix(5.9, 5.75, k), mix(-9.85, -9.7, k), mix(-77.2, -76.9, k)], sway(t, 0.005, 15)), look: [5.02, -10.14, mix(-79.9, -78.7, k)], fov: 42 };
            },
            aperture: 0.009,
        },
        // Up with it, over the desk and down: one ride.
        {
            id: "home desk",
            from: 40.35,
            frame: (t, { base }) => {
                const p = inside(t);
                const k = ease(t, 41.2, 43);
                return { eye: add(lerp(add(base.eye, [0.5, -0.1, -0.2]), base.eye, k), sway(t, 0.006, 16)), look: lerp(lerp(base.look, p, 0.6), base.look, k), fov: mix(44, 38, k) };
            },
        },
    ];
    return createShots(list);
}
/** The letter after the roof, without its bob: what the crew follows (take.ts letterAt joins it to the flight's road). */
export const latePlace = (t) => {
    const p = lateLetter(t).p;
    return [p[0], p[1], p[2]];
};
