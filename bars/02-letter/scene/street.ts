// The lane under the roof, for changes C and D. Made in code; every surface is named in surfaces.ts. Every number is by eye.
// A pavement along the house, a gutter of running rainwater, setts, and a culvert in the wall across the lane's end (the wall is kitlane.ts's).
// The culvert is a pipe that comes out in a stream bank. Its far end is an opening: the town draws nothing there (alpha 0),
// so the next place shows through it, as the room's window did in change A.
import type * as T from "three";
import type { Pictures } from "./surfaces.js";
import { setWaterLight, type CodeUniforms, type WaterLight, type WaterUniforms } from "./coded.js";
import { aimWater, gridIndex, townWaterStrip } from "./water.js";
import type { HouseAt } from "./houses.js";
import { makeProps, propPlan, type PropAssets, type Props } from "./props.js";
import { LANE_PLAN, MOUTH, OUTLET, PIPE, PIPE_R, STREET_Y } from "./route.js";

const NEAR_Z = LANE_PLAN.nearZ; // where the lane starts, toward the town's middle
const GUTTER = LANE_PLAN.gutter;
const HOUSE_BACK = LANE_PLAN.houseBack; // the lane's edge on the pavement's side (houses.ts townLayout): the houses there have their fronts short of it
const ROAD = LANE_PLAN.road;

export type Street = { group: T.Group; portal: T.Mesh; props: Props | null; update(time: number, camera: T.Camera): void };

/** The lane's end is the kit's (kitlane.ts), its wall and the culvert's mouth with it: the floor's slabs start at `nearZ` (the kit ground's near end)
 * in the kit's own setts, flags and kerb stone, and the pipe starts at `barrelBack` (the kit barrel's back). */
export type StreetKit = { nearZ: number; barrelBack: number; ground: { setts: T.Material; flags: T.Material; kerb: T.Material; uvs(g: T.BufferGeometry, at: readonly [number, number, number]): void } };

/** waterLight: the dawn's light on the water, and the coast's first light beyond the pipe's outlet (take.ts).
 * dress: the town's layout, which the lane's props are placed from (props.ts), and their loaded model (without it the lane is bare, as
 * the street's own tests build it).
 * real: the realistic look, whose boat folds more slowly (route.ts lateLetter). */
export function makeStreet(THREE: typeof T, pics: Pictures, waterLight: { town: WaterLight; outlet: WaterLight }, kit: StreetKit, dress?: { houses: readonly HouseAt[]; assets: PropAssets }, real = false): Street {
  const group = new THREE.Group();
  const add = (geo: T.BufferGeometry, mat: T.Material): T.Mesh => {
    const o = new THREE.Mesh(geo, mat);
    o.castShadow = o.receiveShadow = true;
    group.add(o);
    return o;
  };
  /** A box between two corners. */
  const slab = (a: [number, number, number], b: [number, number, number], mat: T.Material): T.Mesh => {
    const o = add(new THREE.BoxGeometry(b[0] - a[0], b[1] - a[1], b[2] - a[2]), mat);
    o.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    return o;
  };
  const props = dress ? makeProps(THREE, propPlan(THREE, dress.houses), pics, dress.assets) : null;
  if (props) group.add(props.group);
  // The lane's ground is the kit's own: its setts, flags and kerb stone at the kit's size and levels, the setts' pattern running on from the kit
  // ground's, so the two meet without a line across the lane.
  const Z0 = kit.nearZ;
  const kg = kit.ground;
  const ks = (a: [number, number, number], b: [number, number, number], mat: T.Material): void => {
    const o = slab(a, b, mat);
    kg.uvs(o.geometry, [o.position.x, o.position.y, o.position.z]);
  };
  // The kit ground's own lines (measured on its bake): the setts end at x -3.045 and the flags start at -2.19, a kerb between each
  // and the channel; the setts' top is the street's, the kerbs' and the flags' a little over it.
  const [SETTS_X, FLAGS_X, SETTS_Y, KERB_Y, FLAGS_Y] = [-3.045, -2.19, STREET_Y + 0.09, STREET_Y + 0.13, STREET_Y + 0.139];
  ks([ROAD, STREET_Y - 0.1, Z0], [SETTS_X, SETTS_Y, NEAR_Z], kg.setts);
  ks([SETTS_X, STREET_Y - 0.1, Z0], [GUTTER[0] - 0.015, SETTS_Y + 0.004, NEAR_Z], kg.kerb); // the channel's kerb on the road's side
  ks([GUTTER[1], STREET_Y - 0.1, Z0], [FLAGS_X, KERB_Y, NEAR_Z], kg.kerb); // the pavement's kerb
  ks([FLAGS_X, STREET_Y - 0.1, Z0], [HOUSE_BACK, FLAGS_Y, NEAR_Z], kg.flags);
  ks([GUTTER[0], STREET_Y - 0.1, Z0], [GUTTER[1], STREET_Y - 0.02, NEAR_Z], kg.kerb); // the channel's bed, under its water

  // The water: one strip from the lane's near end down the culvert to its outlet, at the water's one level (water.ts).
  // Past the outlet the coast's brook takes it on at the same level and in the same shader.
  const water = pics.of("GutterWater");
  const wu = water.userData["u"] as CodeUniforms;
  wu.uA.value.set(...MOUTH);
  wu.uB.value.set(...OUTLET);
  setWaterLight(water, waterLight.town, waterLight.outlet);
  const ww = water.userData["water"] as WaterUniforms;
  const strip = townWaterStrip(GUTTER, NEAR_Z);
  const wg = new THREE.BufferGeometry();
  wg.setAttribute("position", new THREE.BufferAttribute(strip.pos, 3));
  wg.setIndex(gridIndex(strip.across, strip.rows));
  wg.computeVertexNormals();
  const surface = add(wg, water);
  surface.castShadow = surface.receiveShadow = false;

  // The pipe, seen from inside only. Its surface knows where its two ends are, so light fades as it goes in.
  const pipeMat = pics.of("Pipe");
  pipeMat.side = THREE.BackSide;
  const pu = pipeMat.userData["u"] as CodeUniforms;
  pu.uA.value.set(...MOUTH);
  pu.uB.value.set(...OUTLET);
  pu.uFlow.value.set(0, -1.2);
  const path = new THREE.CatmullRomCurve3(PIPE.map((p) => new THREE.Vector3(...p)));
  const tube = new THREE.TubeGeometry(path, 120, PIPE_R, 40, false);
  keepBehind(tube, kit.barrelBack);
  const pipe = add(tube, pipeMat);
  pipe.castShadow = false;

  // The pipe's far end. It writes nothing but alpha 0, so the stream behind it shows through.
  const hide = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, blending: THREE.NoBlending, fog: false, depthWrite: true });
  const portal = new THREE.Mesh(new THREE.CircleGeometry(PIPE_R + 0.01, 48), hide);
  portal.position.set(...OUTLET);
  portal.renderOrder = 10;
  group.add(portal);

  return {
    group,
    portal,
    props,
    update(time) {
      wu.uTime.value = time;
      pu.uTime.value = time;
      aimWater(ww, time, 0, real);
    },
  };
}


/** Drops every triangle of `g` (indexed) whose three corners all lie in front of z (greater): the kit barrel stands there. */
export function keepBehind(g: T.BufferGeometry, z: number): void {
  const p = g.getAttribute("position");
  const idx = g.index!;
  const keep: number[] = [];
  for (let i = 0; i < idx.count; i += 3) {
    const [a, b, c] = [idx.getX(i), idx.getX(i + 1), idx.getX(i + 2)];
    if (p.getZ(a) > z && p.getZ(b) > z && p.getZ(c) > z) continue;
    keep.push(a, b, c);
  }
  g.setIndex(keep);
}
