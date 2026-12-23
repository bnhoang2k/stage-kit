// `?look=real` only: where the street's life stands. People leave things in groups, against a wall, by a door, at a corner, with bare
// ground between; so the lane is set out as scenes (a chandler's, a bakery, a tea table, a mooring), not as an even scatter. Positions
// come from the town's layout (houses.ts laneFaces, laneFeet) and a hash, never a random draw. Every number is by eye.
import type * as T from "three";
import { LANDING_ROOF, laneFaces, laneFeet, type HouseAt, type LaneFace } from "./houses.js";
import { lifeHash, type LifeArgs, type LifeKind } from "./lifekit.js";
import { hillAt, outskirts, placeOf, townFeet } from "./oldtown.js";
import { clearOf, townPlan, type Box2 } from "./townplan.js";
import { COPE_Y, END_Z, LANE_PLAN, LANE_X, WATER_Y } from "./route.js";

type V = [number, number, number];
/** Town units to a metre: a 2 m door is 0.44 (houses.ts, a door 0.4 to 0.45). */
export const UPM = 0.22;
/** The ground a thing stands on: the setts, the pavement, the closes. */
export const GROUND = { setts: -8.857, pavement: -8.813, close: -8.95 } as const;
/** Which part of the street a piece belongs to. */
export type Side = "setts" | "pavement" | "end" | "close" | "town";
export type LifeAt = {
  kind: LifeKind;
  args: LifeArgs;
  side: Side;
  /** Its foot (or, on a wall, its fixing), town units; its turn about y; a small lean; its size over life. */
  at: V;
  turn: number;
  tilt: number;
  s: number;
  /** Half its footprint in metres (x, z), for the dark under it; none for what hangs. */
  foot: readonly [number, number] | null;
};
/** Half footprints in metres, by kind; what is not here hangs on a wall or lies flat. */
const FEET: Partial<Record<LifeKind, readonly [number, number]>> = {
  bicycle: [0.85, 0.2], rope: [0.24, 0.24], crate: [0.27, 0.2], fruit: [0.27, 0.2], crates: [0.28, 0.22], barrel: [0.31, 0.31], sack: [0.26, 0.22], pot: [0.18, 0.18], trough: [0.5, 0.13], chair: [0.22, 0.24], chairs: [0.24, 0.28],
  table: [0.3, 0.3], cart: [0.95, 0.5], bollard: [0.13, 0.13], aboard: [0.3, 0.26], postbox: [0.27, 0.27], lamp: [0.15, 0.15], shed: [0.92, 0.75], butt: [0.3, 0.3], van: [1.8, 0.85], tree: [0.3, 0.3], bucket: [0.14, 0.14],
  basket: [0.22, 0.22], bottles: [0.19, 0.15], bush: [0.4, 0.35], plank: [0.35, 0.3], mat: [0.31, 0.18],
};
/** A patch of light a lit window or lamp throws on the ground: its middle, half extents and strength. */
/** `wall`: it lies on an upright face instead, whose outside is turned this far about y (0: +z); hz is then its half height. */
export type SpillAt = { at: V; hx: number; hz: number; k: number; wall?: number };
/** A street lamp's light: its place and its strength (the night's field, life.ts). */
export type LampLight = { at: V; k: number };
export type LifePlan = { items: LifeAt[]; spills: SpillAt[]; lamps: LampLight[]; /** Every house's foot, turned as it stands. */ feet: Box2[]; /** The chimney tops that smoke. */ fires: V[] };

const PI = Math.PI;

export function lifePlan(THREE: typeof T, houses: readonly HouseAt[]): LifePlan {
  const town = townPlan();
  const standing = townFeet(houses);
  const all: Box2[] = [...standing, ...town.plots, ...town.landmarks];
  const items: LifeAt[] = [];
  const spills: SpillAt[] = [];
  const lamps: LampLight[] = [];
  let n = 0;
  const j = (a: number): number => (lifeHash(n++, 3) - 0.5) * 2 * a;
  const put = (side: Side, kind: LifeKind, at: V, turn: number, args: LifeArgs = {}, s = 1, tilt = 0): void => {
    const f = FEET[kind];
    const foot = f ? ([kind === "trough" ? (args.w ?? 1) / 2 : f[0] * (kind === "pot" ? (args.w ?? 0.18) / 0.18 : 1), f[1]] as const) : null;
    items.push({ kind, args, side, at, turn, tilt, s, foot });
  };
  const faces = laneFaces(THREE, houses);
  const face = (i: number): LaneFace | undefined => faces.find((f) => f.i === i);
  /** What stands or hangs along one front: z along the lane, `out` in metres from the wall. */
  const front = (f: { x: number; out: number }, side: Side) => {
    const turn = f.out > 0 ? PI / 2 : -PI / 2;
    const y = f.out > 0 ? GROUND.setts : GROUND.pavement;
    return {
      stand: (kind: LifeKind, z: number, out: number, args: LifeArgs = {}, yaw = 0, s = 1, tilt = 0): void => put(side, kind, [f.x + f.out * out * UPM, y, z], turn + yaw, args, s, tilt),
      hang: (kind: LifeKind, z: number, up: number, args: LifeArgs = {}, out = 0, s = 1): void => put(side, kind, [f.x + f.out * out * UPM, y + up * UPM, z], turn, args, s),
      spill: (z: number, w: number, k: number): void => void spills.push({ at: [f.x + f.out * 0.3, y, z], hx: 0.34, hz: w * UPM * 0.62, k }),
    };
  };
  const door = (f: LaneFace): number => f.bays.find((b) => b.kind === 0)?.z ?? (f.z0 + f.z1) / 2;
  const bin = GROUND.setts;

  // ---- the lane's far end, seen from the water (18 to 22 s) ----

  // The chandler's, on 123: from past its door and bin to its far corner. Its goods stand out on the setts, tight to the front.
  const h123 = face(123);
  if (h123) {
    const w = front(h123, "setts");
    const [a, b] = [door(h123) - 0.22, h123.z1 + 0.05];
    const mid = (a + b) / 2;
    const wide = (a - b) / UPM;
    w.stand("shop", mid, 0, { w: wide, shop: { fascia: "chandler", window: "winGoods", c: 0x27425a, lit: 0.85, door: false } });
    w.spill(mid, wide, 0.9);
    w.hang("sign", a + 0.05, 3.15, { sign: "signAnchor", c: 0x1d3246 });
    w.hang("wallLamp", b + 0.02, 3.05, { g: 5 });
    lamps.push({ at: [h123.x + 0.1, bin + 0.67, b], k: 0.7 });
    w.stand("barrel", b + 0.12, 0.62, { n: 1 }, 0.3);
    w.stand("barrel", b + 0.02, 1.22, {}, 1.1);
    w.stand("sack", b + 0.2, 1.02, {}, 0.4);
    w.stand("sack", b + 0.27, 0.66, { c: 0x8d7a5a }, 1.4, 0.92);
    w.stand("fruit", mid + 0.02, 0.58, { w: 0.6, h: 0.3, c: 0x8f3324, n: 1 }, 0.06, 1, 0);
    w.stand("fruit", mid + 0.16, 0.6, { w: 0.56, h: 0.34, c: 0xb58a2c, n: 0 }, -0.08);
    w.stand("crates", mid + 0.3, 0.52, { n: 2 }, 0.12);
    w.stand("broom", a - 0.03, 0.27, {}, 0.1);
    w.stand("mat", door(h123), 0.15);
    w.hang("cable", (h123.z0 + h123.z1) / 2, 3.3, { w: (h123.z0 - h123.z1) / UPM - 0.4 });
    w.stand("pot", door(h123) + 0.17, 0.32, { w: 0.17, c: 0x49682f, n: 0xb8453a });
    put("setts", "aboard", [h123.x + 0.52, GROUND.setts, b + 0.24], 0.28, { sign: "chalk2" });
    put("setts", "drift", [h123.x + 0.05, GROUND.setts, b + 0.33], 0, { w: 0.5, h: 1.6, n: 34 });
  }

  // The close between 123 and the corner house: a handcart left in its mouth, and what waits to go on it.
  const h135 = face(135);
  if (h123 && h135) {
    const z = (h123.z1 + h135.z0) / 2;
    const x = h135.x;
    put("setts", "cart", [x + 0.14, GROUND.setts, z + 0.02], 0.42, {});
    put("close", "crates", [x - 0.3, GROUND.close, z + 0.2], 0.2, { n: 4 });
    put("close", "crates", [x - 0.45, GROUND.close, z + 0.24], -0.3, { n: 3 });
    put("close", "barrel", [x - 0.32, GROUND.close, z - 0.1], 0, {});
    put("close", "butt", [x - 0.62, GROUND.close, z - 0.24], 0.4, {});
    put("close", "washing", [x - 0.55, -7.35, z], PI / 2, { w: 3.3 });
    put("close", "bush", [x - 1.0, GROUND.close, z + 0.05], 0, { w: 1.6, h: 2.0, c: 0x3f5a2a, n: 700 });
    put("setts", "postbox", [x + 0.115, GROUND.setts, h135.z0 + 0.115], 0.5, {});
    put("setts", "weed", [x + 0.02, GROUND.setts, h135.z0 + 0.03], 0, { h: 0.2 });
  }

  // The wall across the end: ivy in its corner, paper pasted on it, a lamp, and the tea room's last table under them.
  const wallZ = END_Z + 0.012;
  const ex = h135 ? h135.x : -4.3;
  put("end", "ivy", [ex + 0.2, GROUND.setts, wallZ], 0, { w: 1.7, h: 4.6, n: 2400 });
  put("end", "poster", [ex + 0.47, GROUND.setts + 0.37, wallZ], 0, { w: 0.6, h: 0.84, sign: "poster1" });
  put("end", "poster", [ex + 0.625, GROUND.setts + 0.35, wallZ], 0, { w: 0.6, h: 0.84, sign: "poster2" });
  put("end", "poster", [ex + 0.76, GROUND.setts + 0.4, wallZ], 0, { w: 0.42, h: 0.6, sign: "poster3" });
  put("end", "wallLamp", [ex + 0.9, GROUND.setts + 0.66, wallZ], 0, { g: 6 });
  lamps.push({ at: [ex + 0.9, GROUND.setts + 0.67, END_Z + 0.12], k: 0.9 });
  spills.push({ at: [ex + 0.9, GROUND.setts, END_Z + 0.22], hx: 0.42, hz: 0.36, k: 0.7 });
  put("setts", "table", [ex + 0.66, GROUND.setts, END_Z + 0.33], 0.3, {});
  put("setts", "chair", [ex + 0.5, GROUND.setts, END_Z + 0.29], 1.75, { c: 0x2f4a40 });
  put("setts", "chair", [ex + 0.78, GROUND.setts, END_Z + 0.42], -2.3, { c: 0x2f4a40 });
  put("setts", "chairs", [ex + 0.4, GROUND.setts, END_Z + 0.09], 0.12, { c: 0x2f4a40 });
  put("setts", "pot", [ex + 0.98, GROUND.setts, END_Z + 0.075], 0, { w: 0.26, c: 0x3c5a2c, h: 1.5 });
  put("setts", "pot", [ex + 1.075, GROUND.setts, END_Z + 0.06], 0, { w: 0.17, c: 0x5a7434, n: 0xd8c25a });
  put("setts", "bucket", [ex + 0.29, GROUND.setts, END_Z + 0.09], 0.4, {});
  put("setts", "drift", [ex + 0.3, GROUND.setts, END_Z + 0.08], 0, { w: 2.4, h: 0.6, n: 60 });
  // Over the culvert, plants root in the coping; to its right a buoy on its board, a meter and more ivy.
  for (let i = 0; i < 9; i++) put("end", "weed", [LANE_X - 1.5 + i * 0.36 + j(0.12), COPE_Y + 0.09, END_Z - 0.02], j(3), { h: 0.22 + 0.12 * lifeHash(i, 9) });
  put("end", "ivy", [LANE_X + 0.93, GROUND.pavement, wallZ], 0, { w: 1.1, h: 3.8, n: 1300 });
  put("end", "lifebuoy", [LANE_X + 0.72, GROUND.pavement + 0.31, wallZ + 0.004], 0, {});

  // House 125: pots at the door, a bicycle against the wall, a flower box at the lit window, a sign over the corner.
  const h125 = face(125);
  if (h125) {
    const w = front(h125, "pavement");
    const d = door(h125);
    const win = h125.bays.find((b) => b.kind !== 0)?.z ?? h125.z0 - 0.5;
    w.stand("bicycle", (win + d) / 2 + 0.03, 0.1, { c: 0x6b2220 }, PI + 0.03);
    w.hang("trough", win, 0.72, { w: 1.3, c: 0xc24a35 }, 0.2);
    w.stand("pot", d + 0.2, 0.26, { w: 0.2, c: 0x4b6a35, n: 0 , h: 1.7 });
    w.stand("pot", d - 0.235, 0.24, { w: 0.15, c: 0x5a7434, n: 0xd9d2e6 });
    w.stand("bottles", d - 0.14, 0.55, {}, 0.2);
    w.hang("sign", h125.z1 + 0.06, 3.0, { sign: "signCup", c: 0xb9ab86 });
    w.hang("wallLamp", d + 0.16, 2.85, { g: 5 });
    lamps.push({ at: [h125.x - 0.1, GROUND.pavement + 0.62, d + 0.16], k: 0.7 });
    w.hang("cable", (h125.z0 + h125.z1) / 2, 3.4, { w: (h125.z0 - h125.z1) / UPM - 0.5 });
    w.hang("meter", h125.z0 - 0.09, 1.25, {});
    w.stand("mat", d, 0.36);
    put("pavement", "drift", [h125.x - 0.04, GROUND.pavement, win + 0.12], 0, { w: 0.4, h: 1.8, n: 30 });
  }
  // The gap past 125: planks and barrels that came off a boat; then 137's trough and baskets.
  const h137 = face(137);
  if (h125 && h137) {
    const z = h125.z1;
    put("pavement", "crates", [h125.x + 0.0, GROUND.pavement, z - 0.1], -PI / 2 + 0.2, { n: 4 });
    put("pavement", "crates", [h125.x + 0.13, GROUND.pavement, z - 0.13], -PI / 2 - 0.1, { n: 5 });
    put("pavement", "barrel", [h125.x - 0.03, GROUND.pavement, z - 0.26], 0.7, {});
    put("pavement", "barrel", [h125.x + 0.11, GROUND.pavement, z - 0.3], 0, { n: 1 });
    put("pavement", "sack", [h125.x - 0.05, GROUND.pavement, z - 0.39], 0, {});
    put("pavement", "bush", [h125.x + 0.5, GROUND.pavement, z - 0.34], 0, { w: 1.9, h: 2.4, c: 0x46602c, n: 460 });
    const w = front(h137, "pavement");
    const pend = h137.bays.find((b) => b.kind === 1)?.z ?? h137.z0 - 0.5;
    w.stand("trough", h137.z0 - 0.17, 0.2, { w: 1.0, c: 0xd9c9d8 });
    w.stand("basket", pend - 0.26, 0.4, {}, 0.3);
    w.stand("fruit", pend - 0.13, 0.75, { w: 0.55, h: 0.3, c: 0x7f8a3a, n: 2 }, 0.2);
    w.stand("barrel", END_Z + 0.09, 0.38, {}, 0.3);
    w.hang("wallLamp", h137.z0 - 0.12, 2.9, { g: 5 });
    lamps.push({ at: [h137.x - 0.1, GROUND.pavement + 0.62, h137.z0 - 0.12], k: 0.7 });
    put("pavement", "aboard", [h137.x - 0.2, GROUND.pavement, h137.z0 - 0.02], -0.3, { sign: "chalk" }, 0.92);
  }

  // The water's edge. Bollards along the setts, chained in pairs; rings in the channel's wall, a ladder, and a tender tied up.
  const [gx0, gx1] = LANE_PLAN.gutter;
  const edge = gx0 - 0.13;
  [-28.9, -29.52, -30.7, -31.32, -32.5, -33.12].forEach((z, i) => {
    put("setts", "bollard", [edge + j(0.006), GROUND.setts, z], PI / 2 + j(0.02), i % 2 ? {} : { w: 0.62 / UPM }, 0.86, j(0.03));
  });
  for (const z of [-29.9, -31.9, -33.4]) put("setts", "ring", [gx0 + 0.004, WATER_Y + 0.055, z], PI / 2, {}, 0.8);
  for (const z of [-30.4, -32.5]) put("pavement", "ring", [gx1 - 0.004, WATER_Y + 0.055, z], -PI / 2, {}, 0.8);
  put("pavement", "ladder", [gx1 - 0.002, GROUND.pavement, -31.62], -PI / 2, {}, 0.8);
  put("setts", "boat", [gx0 + 0.098, WATER_Y + 0.004, -32.8], -PI / 2 - 0.04, {}, 0.95);
  // What the feet, carts and rain have left on the ground.
  put("setts", "cover", [-3.62, GROUND.setts + 0.002, -31.35], 0.4, {});
  put("setts", "grate", [-3.27, GROUND.setts + 0.002, -32.9], 0.05, {});
  put("setts", "grate", [-3.27, GROUND.setts + 0.002, -30.3], -0.04, {});
  // Weeds come up in clumps where water lies and no one walks: at the posts, the ladder, the corners.
  const clumps: readonly [number, number][] = [[-28.92, 5], [-29.6, 6], [-30.72, 4], [-31.36, 7], [-32.48, 5], [-33.2, 8], [-33.85, 7]];
  clumps.forEach(([z, c], a) => {
    for (let i = 0; i < c; i++) put("setts", "weed", [gx0 - 0.035 - 0.11 * lifeHash(a * 20 + i, 21), GROUND.setts + 0.004, z + j(0.13)], j(3), { h: 0.05 + 0.1 * lifeHash(a * 20 + i, 22) ** 2 });
    for (let i = 0; i < c - 2; i++) put("pavement", "weed", [gx1 + 0.03 + 0.05 * lifeHash(a * 20 + i, 23), GROUND.pavement + 0.002, z - 0.3 + j(0.1)], j(3), { h: 0.04 + 0.08 * lifeHash(a * 20 + i, 24) ** 2 });
  });
  put("setts", "rope", [edge - 0.12, GROUND.setts + 0.004, -32.44], 0.6, {});
  put("setts", "rope", [edge - 0.14, GROUND.setts + 0.004, -29.62], 2.2, {});
  put("setts", "crates", [edge - 0.24, GROUND.setts, -30.62], 0.5, { n: 2 });
  put("setts", "basket", [edge - 0.2, GROUND.setts, -30.86], 0.5, {});
  for (const [z, k] of [[-29.4, 24], [-31.05, 40], [-32.1, 26], [-33.75, 46]] as const) put("setts", "drift", [gx0 - 0.16, GROUND.setts + 0.004, z], j(0.3), { w: 0.7, h: 1.5, n: k });
  for (const [z, k] of [[-30.35, 30], [-31.8, 18], [-33.6, 34]] as const) put("pavement", "drift", [gx1 + 0.12, GROUND.pavement, z], 0, { w: 0.5, h: 1.4, n: k });
  // Lines over the lane: bulbs near the end, low enough to hang in the picture and in the water; none where the letter falls.
  put("end", "festoon", [(ex + (h137?.x ?? -1.6)) / 2, -7.98, -33.62], 0.04, { w: ((h137?.x ?? -1.6) - ex) / UPM - 0.2, h: 0.55, g: 5 });
  put("end", "festoon", [(ex + (h125?.x ?? -1.9)) / 2, -7.72, -32.2], -0.05, { w: ((h125?.x ?? -1.9) - ex) / UPM - 0.2, h: 0.5, g: 5 });
  put("end", "festoon", [(ex + (h125?.x ?? -1.9)) / 2, -7.55, -30.85], 0.05, { w: ((h125?.x ?? -1.9) - ex) / UPM - 0.2, h: 0.5, g: 5 });

  // ---- the lane under the fall, seen from above (16 to 17.5 s) ----

  const h111 = face(111);
  if (h111) {
    const w = front(h111, "setts");
    const [a, b] = [door(h111) - 0.5, h111.z1 + 0.04];
    const mid = (a + b) / 2;
    const wide = (a - b) / UPM;
    w.stand("shop", mid, 0, { w: wide, shop: { fascia: "bakery", window: "winBread", c: 0x23453a, lit: 0.95, door: false } });
    w.hang("awning", mid, 3.05, { w: wide, h: 1.35, c: 0x2c5a44, c2: 0xd8cfb8 });
    w.spill(mid, wide, 1);
    lamps.push({ at: [h111.x + 0.14, GROUND.setts + 0.4, mid], k: 0.6 });
    w.stand("table", mid + 0.02, 2.2, {}, 0.4);
    w.stand("chair", mid + 0.16, 2.15, { c: 0x7a2a22 }, 0.3);
    w.stand("chair", mid - 0.12, 2.35, { c: 0x7a2a22 }, 2.6);
    w.stand("fruit", b + 0.1, 0.6, { w: 0.55, h: 0.3, c: 0xb27a3c, n: 1 }, 0.1);
    w.stand("trough", door(h111) + 0.26, 0.25, { w: 0.9, c: 0xb8453a });
    w.stand("mat", door(h111), 0.15);
    put("setts", "aboard", [h111.x + 0.62, GROUND.setts, a + 0.12], 0.5, { sign: "chalk" });
  }
  const h99 = face(99);
  if (h99) {
    const w = front(h99, "setts");
    const [a, b] = [door(h99) - 0.22, h99.z1 + 0.05];
    const mid = (a + b) / 2;
    const wide = (a - b) / UPM;
    w.stand("shop", mid, 0, { w: wide, shop: { fascia: "books", window: "winBooks", c: 0x5a2320, lit: 0.9, door: true } });
    w.hang("awning", mid, 3.05, { w: wide, h: 1.2, c: 0x7c2a24, c2: 0xcdbf9f });
    w.spill(mid, wide, 0.9);
    lamps.push({ at: [h99.x + 0.14, GROUND.setts + 0.4, mid], k: 0.6 });
    w.stand("crate", mid + 0.1, 0.62, { w: 0.6, h: 0.35, n: 1 }, 0.1);
    w.stand("crate", mid + 0.26, 0.62, { w: 0.55, h: 0.35, n: 2 }, -0.05);
    w.stand("pot", door(h99) + 0.2, 0.3, { w: 0.22, c: 0x49682f, h: 1.5 });
    w.stand("bicycle", h99.z0 - 0.02, 0.1, { c: 0x2f4d5c }, 0.02);
  }
  // The closes between them: a shed and butts, a van, washing, a tree, and lights strung over the second.
  if (h99 && h111) {
    const z = (h99.z1 + h111.z0) / 2;
    const x = h111.x;
    put("close", "van", [x - 1.0, GROUND.close, z + 0.16], 0.04, { c: 0x27473f });
    put("close", "crates", [x - 0.3, GROUND.close, z + 0.36], 0.2, { n: 3 });
    put("close", "crates", [x - 0.45, GROUND.close, z + 0.38], -0.1, { n: 2 });
    put("close", "butt", [x - 0.6, GROUND.close, z - 0.38], 0, {});
    put("close", "barrel", [x - 0.76, GROUND.close, z - 0.4], 0, {});
    put("close", "tree", [x - 1.75, GROUND.close, z], 0, { h: 6.5, c: 0x4d6630, g: 3 });
    put("close", "drift", [x - 0.9, GROUND.close, z - 0.3], 0, { w: 4, h: 1.4, n: 90 });
  }
  if (h111 && h123) {
    const z = (h111.z1 + h123.z0) / 2;
    const x = h123.x;
    put("close", "shed", [x - 1.05, GROUND.close, z + 0.24], PI, {});
    put("close", "butt", [x - 0.78, GROUND.close, z + 0.36], 0, {});
    put("close", "cart", [x - 0.45, GROUND.close, z - 0.1], 0.5, {});
    put("close", "plank", [x - 0.4, GROUND.close, z + 0.44], PI, {});
    put("close", "sack", [x - 0.62, GROUND.close, z - 0.34], 0, {});
    put("close", "sack", [x - 0.72, GROUND.close, z - 0.3], 2, { c: 0x8d7a5a });
    put("close", "barrel", [x - 0.25, GROUND.close, z - 0.36], 0, { n: 1 });
    put("close", "washing", [x - 0.75, -7.0, z], PI / 2, { w: 3.8 });
    put("close", "bush", [x - 1.5, GROUND.close, z - 0.15], 0, { w: 2, h: 1.8, c: 0x3f5a2a, n: 360 });
    put("close", "festoon", [x - 0.12, -7.6, z], PI / 2, { w: 3.9, h: 0.4, g: 5 });
    put("close", "drift", [x - 0.6, GROUND.close, z - 0.36], 0, { w: 3, h: 0.9, n: 70 });
  }
  // The landing house's long wall on the pavement, and the gap past it.
  const feet = laneFeet(houses, LANDING_ROOF);
  const land = feet.pavement.find((f) => f[2] === LANE_PLAN.kerb);
  if (land) {
    const w = front({ x: land[2], out: -1 }, "pavement");
    w.stand("trough", land[1] + 0.35, 0.2, { w: 1.4, c: 0xb8453a });
    w.stand("chair", land[1] + 0.75, 0.4, { c: 0x35463c }, 0.15);
    w.stand("pot", land[1] + 0.95, 0.24, { w: 0.2, c: 0x49682f, h: 1.4 });
    w.stand("bicycle", land[1] + 1.5, 0.1, { c: 0x2f3f35 }, PI);
    w.stand("crates", land[1] + 2.1, 0.35, { n: 2 });
    w.stand("barrel", land[1] + 2.3, 0.4, {});
    w.hang("ivy", land[1] + 0.12, 0, { w: 1.6, h: 5, n: 1300 });
    w.hang("cable", (land[0] + land[1]) / 2, 3.5, { w: (land[0] - land[1]) / UPM - 0.6 });
    const z = land[1] - 0.18;
    put("pavement", "lamp", [land[2] - 0.06, GROUND.pavement, z], 0, { h: 3.3, g: 5 });
    lamps.push({ at: [land[2] - 0.06, GROUND.pavement + 0.76, z], k: 1 });
    spills.push({ at: [land[2] - 0.06, GROUND.pavement, z], hx: 0.3, hz: 0.5, k: 0.5 });
    put("pavement", "crates", [land[2] + 0.12, GROUND.pavement, z - 0.2], 0.2, { n: 3 });
    put("pavement", "barrel", [land[2] + 0.0, GROUND.pavement, z - 0.38], 0, {});
    put("pavement", "sack", [land[2] + 0.02, GROUND.pavement, z - 0.52], 0, {});
    put("pavement", "bush", [land[2] + 0.6, GROUND.pavement, z - 0.4], 0, { w: 2.2, h: 2.2, c: 0x46602c, n: 420 });
  }

  // ---- the rest of the lane, up toward the town (seen from the roofs) ----

  const upper = (list: readonly (readonly [number, number, number, number])[], out: number, side: Side): void => {
    for (const [z0, z1, x] of list) {
      if (z1 < -25) continue;
      const w = front({ x, out }, side);
      const q = Math.round(-z0 * 10);
      const len = z0 - z1;
      const h = (s: number): number => lifeHash(q, s);
      const mid = z0 - len * 0.62;
      if (h(1) < 0.7) {
        const wide = (len * 0.55) / UPM;
        const c = [0x7c2a24, 0x2c4a5c, 0x8a6a2c, 0x2c5a44][Math.floor(h(2) * 4)]!;
        w.stand("shop", mid, 0, { w: wide, shop: { fascia: (["bakery", "books", "chandler", "teas"] as const)[Math.floor(h(3) * 4)]!, window: (["winBread", "winBooks", "winGoods"] as const)[Math.floor(h(4) * 3)]!, c: new THREE.Color(c).multiplyScalar(0.8).getHex(), lit: 0.9, door: wide > 3.4 } });
        w.hang("awning", mid, 3.05, { w: wide, h: 1.2, c, c2: 0xcfc6b2 });
        w.spill(mid, wide, 0.9);
        lamps.push({ at: [x + out * 0.14, GROUND.setts + 0.4, mid], k: 0.6 });
      }
      w.stand("barrel", z0 - 0.12, 0.4, {});
      w.stand("crates", z0 - 0.26, 0.35, { n: 2 + Math.floor(h(5) * 3) });
      w.stand("pot", z1 + 0.14, 0.32, { w: 0.24, c: 0x49682f, h: 1.5 });
      if (h(6) < 0.5) w.stand("bicycle", z0 - len * 0.3, 0.1, { c: 0x2f4d5c });
      if (out > 0) w.stand("table", mid + 0.1, 2.3, {});
      // A lamp at each house's corner: the row of lights that shows the street from the air.
      let lx = x + out * 0.16;
      // Clear of every house: next door may stand farther out than this one.
      while (standing.some((f) => clearOf(f, lx, z1 - 0.2) < 0.05)) lx += out * 0.02;
      const y = out > 0 ? GROUND.setts : GROUND.pavement;
      put(side, "lamp", [lx, y, z1 - 0.2], 0, { h: 3.4, g: 5 });
      lamps.push({ at: [lx, y + 0.78, z1 - 0.2], k: 1 });
      spills.push({ at: [lx, y, z1 - 0.2], hx: 0.5, hz: 0.6, k: 0.5 });
    }
  };
  upper(feet.setts, 1, "setts");
  upper(feet.pavement, -1, "pavement");

  // ---- the town's other streets: a lamp at each of the plan's places (townplan.ts), on the hill's own ground ----

  town.lamps.forEach(([x, z], q) => {
    const y = GROUND.close + hillAt(x, z);
    put("town", "lamp", [x, y, z], lifeHash(q, 1) * 3, { h: 3.6, g: 7 });
    lamps.push({ at: [x, y + 0.83, z], k: 0.9 + 0.4 * lifeHash(q, 4) });
  });
  // One chimney in seven smokes, where the roofs are seen from.
  const fires: V[] = [];
  for (const u of [...houses.flatMap((h) => (h.stand ? (h.units ?? []) : [])), ...outskirts()]) {
    const s = u.stacks[0];
    if (!s || lifeHash(u.i * 8 + u.k, 9) > 0.15) continue;
    const [x, z] = placeOf(u, s.x, s.z);
    // Not in the letter's way, nor under the lens.
    if (Math.abs(x) > 24 || z < -70 || (Math.abs(x) < 3.4 && z > -31)) continue;
    fires.push([x, s.y1 + 0.13, z]);
  }
  // Each lamp on a wall lights the wall round it.
  for (const l of items)
    if (l.kind === "wallLamp") {
      const [dx, dz] = [Math.sin(l.turn), Math.cos(l.turn)];
      spills.push({ at: [l.at[0] + dx * 0.034, l.at[1] - 0.04, l.at[2] + dz * 0.034], hx: 0.36, hz: 0.42, k: l.side === "pavement" ? 2.6 : 1.5, wall: l.turn });
      if (l.side !== "end") spills.push({ at: [l.at[0] + dx * 0.16, l.side === "setts" ? GROUND.setts : GROUND.pavement, l.at[2]], hx: 0.3, hz: 0.38, k: 0.8 });
    }
  return { items, spills, lamps, feet: all, fires };
}
