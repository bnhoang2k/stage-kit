// The road after the roof, changes C to G. Seconds and units (the town: 1 unit is about 5 m). Every number is by eye.
// C: a gust turns the plane down the wet slope; it slides off the eave and drops into the gutter of the lane below.
// D: the gutter runs into a culvert in the wall at the lane's end; the pipe comes out in a stream (the next place, seen through its far end).
import type { Fold } from "./paper.js";
import { ease } from "./paper.js";

export type V = [number, number, number];
const clamp = (x: number, a: number, b: number): number => Math.min(Math.max(x, a), b);

/** A smooth curve through keys `[t, ...values]`. The slope at a key is the finite difference of its neighbours; it is 0 at the ends and where a key repeats a neighbour (a hold). */
export function curve(keys: number[][], t: number): number[] {
  const n = keys.length;
  const x = clamp(t, keys[0]![0]!, keys[n - 1]![0]!);
  let i = 0;
  while (i < n - 2 && x > keys[i + 1]![0]!) i++;
  const a = keys[i]!;
  const b = keys[i + 1]!;
  const h = b[0]! - a[0]!;
  const u = h > 0 ? (x - a[0]!) / h : 0;
  const same = (p: number[], q: number[]): boolean => p.every((v, j) => j === 0 || v === q[j]);
  const slope = (k: number, c: number): number => {
    if (k <= 0 || k >= n - 1) return 0;
    const p = keys[k - 1]!;
    const q = keys[k + 1]!;
    if (same(p, keys[k]!) || same(q, keys[k]!)) return 0;
    return (q[c]! - p[c]!) / (q[0]! - p[0]!);
  };
  const u2 = u * u;
  const u3 = u2 * u;
  return a.slice(1).map((_, j) => {
    const c = j + 1;
    return (2 * u3 - 3 * u2 + 1) * a[c]! + (u3 - 2 * u2 + u) * h * slope(i, c) + (-2 * u3 + 3 * u2) * b[c]! + (u3 - u2) * h * slope(i + 1, c);
  });
}

// ---- the lane and its culvert (town coordinates) ----
export const LANE_X = -2.6; // the gutter's middle
export const WATER_Y = -8.9;
export const STREET_Y = -8.95;
export const END_Z = -34; // the face of the wall across the lane's end
// Wide enough that the boat (half a unit across) and the camera behind it pass clear of the rim. Its floor stays at the gutter's bed.
export const PIPE_R = 0.55;
/** The pipe's middle line, from the arch in the wall to its outlet in the stream bank. */
export const PIPE: V[] = [
  [LANE_X, -8.47, END_Z + 0.02],
  [LANE_X, -8.52, -35.0],
  [LANE_X, -9.5, -36.3],
  [LANE_X, -10.05, -38.0],
  [LANE_X, -10.15, -41.0],
];
export const MOUTH: V = [LANE_X, -8.47, END_Z];
/** The lane's plan across x (street.ts lays its slabs from these; the lane floor's shader, coded.ts LANE, reads the same): the setts from
 * ROAD to the gutter, the gutter's two edges, the pavement from the gutter to the landing house's wall (KERB) and on to HOUSE_BACK, where
 * the lane houses past the landing house stand back. LANE_NEAR_Z: where the lane starts, toward the town's middle. */
export const LANE_PLAN = { road: -4.45, gutter: [LANE_X - 0.35, LANE_X + 0.35] as const, kerb: -1.9, houseBack: -1.5, nearZ: -15 } as const;
/** The end wall's coping: its foot, over the culvert's middle (the wall's face runs up to MOUTH y + 1.0). */
export const COPE_Y = MOUTH[1] + 1.0;
// ---- the coast (D to F) and the room behind its door (G). Here the letter is life size: 2.316 units a metre. ----
export const SEA_Y = -10.6; // the stream's and the sea's rest level
export const SILL = -10.25; // the quay, the doorstep and the room's floor
export const DOOR = { x: 5, z: -80.5, w: 2.1, h: 4.6, gap: 0.12 }; // z: the door's outer face; gap: under the door
export const HOUSE = { x0: 1, x1: 15, z0: -80.5, z1: -73.5, eaves: 7 };
export const DESK = { x: 5.7, z: -74.8, top: SILL + 0.75 * 2.316 };
export const OUTLET: V = PIPE[PIPE.length - 1]!;

/** How much daylight reaches a point in the pipe: 1 at either end, nearly 0 deep inside. The pipe's surface uses the same rule (coded.ts `pipe`). */
export function pipeLight(p: V): number {
  const d = (q: V): number => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  return clamp(Math.exp(-d(MOUTH) * 2.2) + Math.exp(-d(OUTLET) * 1.7) + 0.015, 0, 1);
}

// The letter after the roof: [t, x, y, z, pitch, yaw, roll]. The nose is the sheet's +z; yaw -PI/2 points it down the slope (-x).
const PI = Math.PI;
const LETTER: number[][] = [
  [14.4, -0.3, -2.42, -27.4, -0.15, 0, 0],
  [14.9, -0.42, -2.55, -27.42, 0.2, -0.8, 0.05],
  [15.3, -0.85, -2.81, -27.45, 0.5, -1.5, 0],
  [15.7, -1.75, -3.35, -27.5, 0.54, -1.57, 0],
  [15.95, -2.3, -3.62, -27.55, 0.7, -1.6, 0.1],
  [16.4, -2.9, -4.6, -27.7, 1.0, -1.7, 0.45],
  [16.9, -3.2, -6.2, -28.0, 0.75, -2.3, -0.5],
  [17.35, -2.95, -7.8, -28.3, 0.45, -2.9, 0.3],
  [17.7, -2.62, -8.86, -28.55, 0, -PI, 0],
  [18.2, -2.6, -8.88, -28.8, 0, -PI, 0],
  [19.2, -2.6, -8.88, -29.9, 0, -PI, 0],
  [20.2, -2.6, -8.88, -31.5, 0, -PI, 0],
  [21.2, -2.6, -8.88, -33.1, 0, -PI, 0],
  [21.7, -2.6, -8.92, -34.0, 0, -PI, 0],
  [22.3, -2.6, -8.96, -35.0, 0.15, -PI, 0],
  [22.9, -2.6, -9.8, -36.3, 0.5, -PI, 0],
  [23.5, -2.6, -10.35, -38.0, 0.1, -PI, 0],
  [24.1, -2.6, -10.45, -40.0, 0, -PI, 0],
  [24.5, -2.6, -10.45, -41.0, 0, -PI, 0],
  [24.9, -2.6, -10.6, -42.0, 0.2, -PI, 0],
  [25.4, -2.6, -10.6, -43.6, 0, -PI, 0],
  [26.5, -2.55, -10.6, -48.5, 0, -PI - 0.1, 0],
  [28.0, -2.7, -10.6, -57, 0, -PI + 0.15, 0],
  [29.4, -2.55, -10.6, -66.5, 0, -PI, 0],
  [30.4, -2.6, -10.6, -74.5, 0, -PI - 0.2, 0],
  [31.4, -2.2, -10.6, -81, 0, -PI - 0.5, 0],
  [32.5, -0.6, -10.6, -85.2, 0, -PI - 1.0, 0],
  [33.6, 1.6, -10.6, -86.0, 0, -PI - 1.8, 0],
  [34.7, 3.6, -10.6, -84.6, 0, -2 * PI + 0.2, 0],
  [35.5, 4.7, -10.5, -83.2, 0, -2 * PI, 0],
  [35.95, 4.95, -10.2, -82.45, -0.3, -2 * PI, 0],
  [36.4, 5.0, -10.24, -81.9, 0, -2 * PI, 0],
  [37.2, 5.0, -10.245, -81.2, 0, -2 * PI, 0],
  [37.6, 5.0, -10.245, -81.0, 0, -2 * PI, 0],
  [38.1, 5.0, -10.245, -81.0, 0, -2 * PI, 0],
  [38.9, 5.0, -10.245, -79.9, 0, -2 * PI, 0],
  [39.7, 5.1, -10.245, -78.6, 0, -2 * PI + 0.1, 0],
  // It slows and lies open on the floor; a draught from under the door lifts it. It swings side to side like a falling leaf, rises
  // in front of the desk to above its top (the desk's front edge is at z -75.49), drifts over and drops onto it from above.
  [40.2, 5.2, -10.245, -78.0, 0, -2 * PI + 0.1, 0],
  [40.6, 5.3, -9.9, -77.4, -0.45, -2 * PI + 0.2, 0.35],
  [41.1, 5.75, -9.0, -76.8, 0.3, -2 * PI + 0.3, -0.45],
  [41.6, 6.25, DESK.top + 0.3, -76.2, -0.25, -2 * PI + 0.35, 0.4], // beside the lamp in the picture, not across it
  [42.1, 6.15, DESK.top + 0.2, -75.5, 0.2, -2 * PI + 0.3, -0.35],
  [42.6, 5.8, DESK.top + 0.09, -75.2, -0.1, -2 * PI + 0.3, 0.15],
  [43.0, 5.65, DESK.top + 0.004, -75.1, 0, -2 * PI + 0.3, 0],
  [46, 5.65, DESK.top + 0.004, -75.1, 0, -2 * PI + 0.3, 0],
];
/** The letter is on the open sea (it rides the swells) between these times. */
export const AT_SEA: [number, number] = [30.6, 35.9];
export const SLIDE = 14.4; // the plane starts to move again

// The camera after the roof: [t, eye x, y, z, look x, y, z]. The first key is where the flight's camera comes to rest on the roof.
const CAMERA: number[][] = [
  [13.9, -0.3, -1.93, -26.45, -0.3, -2.36, -27.4],
  [14.9, 0.5, -1.05, -26.0, -0.6, -2.6, -27.45],
  [15.6, -0.2, -1.55, -26.4, -1.8, -3.4, -27.5],
  [16.1, -1.3, -2.25, -26.8, -2.8, -4.5, -27.65],
  [16.7, -2.35, -3.3, -27.0, -3.1, -6.2, -28.0],
  [17.3, -2.4, -5.9, -27.0, -2.9, -8.0, -28.4],
  [17.9, -2.5, -7.95, -27.1, -2.62, -8.9, -28.9],
  [18.7, -2.55, -8.45, -27.6, -2.6, -8.85, -29.6],
  [19.7, -2.6, -8.55, -28.9, -2.6, -8.85, -31.1],
  [20.7, -2.6, -8.6, -30.5, -2.6, -8.87, -32.9],
  [21.5, -2.6, -8.65, -32.0, -2.6, -8.85, -34.6],
  [22.1, -2.6, -8.62, -33.4, -2.6, -8.9, -35.8],
  [22.7, -2.6, -8.75, -34.9, -2.6, -9.5, -37.0],
  [23.3, -2.6, -9.4, -36.4, -2.6, -10.1, -38.6],
  [23.9, -2.6, -9.95, -38.2, -2.6, -10.2, -41.0],
  [24.5, -2.6, -10.1, -40.2, -2.6, -10.25, -43.0],
  [25.0, -2.6, -10.15, -41.4, -2.6, -10.35, -44.0],
  [26.0, -2.6, -10.05, -44.6, -2.6, -10.45, -48.0],
  // Out to sea it stays about 3 behind the boat and low, so the boat keeps in the frame's lower half with the sunset above it
  // (closer, the camera caught it up and the boat slid out under the frame).
  [27.5, -2.5, -9.95, -51.5, -2.6, -10.4, -56.5],
  [29.0, -2.4, -9.95, -60.8, -2.7, -10.3, -68],
  [30.2, -2.6, -9.95, -69.6, -3.0, -10.3, -80],
  [31.2, -2.8, -9.85, -76.3, -4, -10.1, -90],
  // It swings round the letter at a steady distance. Straight from one side to the other, the eye crossed over the point it looks at
  // and for a moment looked straight down into the water.
  [32.5, -1.8, -9.5, -82.2, -1.5, -10.3, -88],
  [33.0, -4.2, -9.3, -86.3, 0.3, -10.3, -86.2],
  [33.5, 2.6, -9.0, -90.5, 2.5, -10.2, -84.5],
  [34.5, 3.6, -9.6, -89, 4.6, -9.6, -82],
  [35.5, 4.6, -9.7, -86.5, 5, -10.1, -81.5],
  [36.5, 4.9, -9.75, -84.0, 5, -10.2, -80.8],
  [37.5, 5, -9.95, -82.6, 5, -10.22, -80.5],
  [38.3, 5, -10.12, -81.4, 5, -10.19, -79],
  [38.8, 5, -10.19, -80.6, 5, -10.19, -78],
  [39.2, 5, -10.19, -79.8, 5.05, -10.15, -77],
  [40.2, 5.1, -9.6, -79.0, 5.4, -9.7, -76],
  [41.4, 5.5, -8.2, -78.4, 5.6, -8.6, -75.6],
  [42.6, 5.6, -7.35, -77.5, 5.7, -8.45, -75.2],
  [46, 5.75, -7.3, -77.2, 5.72, -8.47, -75.15],
];
export const LATE_CAM = 13.4; // the flight's camera hands over to these keys from here, over a second

export function lateCamera(t: number): { eye: V; look: V } {
  const c = curve(CAMERA, t);
  return { eye: [c[0]!, c[1]!, c[2]!], look: [c[3]!, c[4]!, c[5]!] };
}

/** `real`: the realistic look's letter, whose cameras are near enough to watch it fold: it takes its time. */
export function lateLetter(t: number, real = false): { p: V; r: V; fold: Fold; light: number } {
  const c = curve(LETTER, t);
  // It rocks on the water once it is down, and stops once it is out of the water at the doorstep (it rocked on the desk too).
  const afloat = ease(t, 17.7, 18.4) * (1 - ease(t, 35.9, 36.5));
  const p: V = [c[0]!, c[1]! + afloat * 0.012 * Math.sin(t * 3.1), c[2]!];
  const r: V = [c[3]! + afloat * 0.05 * Math.sin(t * 2.3), c[4]!, c[5]! + afloat * 0.07 * Math.sin(t * 2.7 + 1)];
  // Wet through, it opens flat on the water, then folds itself into a boat.
  let fold: Fold = { form: "plane", k: 0.9 * (1 - ease(t, 17.8, 18.6)) };
  if (t > 18.6) fold = { form: "boat", k: ease(t, 18.7, 19.6) * (1 - ease(t, 36.4, 37.0)) };
  // On the doorstep it opens, folds in half, and goes under the door; on the floor it opens flat for the draught to lift.
  if (t > 37.05) fold = { form: "half", k: ease(t, 37.1, 37.9) * (1 - ease(t, 39.5, 40.3)) };
  if (real) {
    if (t > 18.75) fold = { form: "boat", k: ease(t, 18.85, 20.7) * (1 - ease(t, 36.3, 37.5)) };
    if (t > 37.55) fold = { form: "half", k: ease(t, 37.55, 38.35) * (1 - ease(t, 39.5, 40.3)) };
  }
  return { p, r, fold, light: p[2] < END_Z + 0.5 && p[2] > OUTLET[2] ? pipeLight(p) : 1 };
}
