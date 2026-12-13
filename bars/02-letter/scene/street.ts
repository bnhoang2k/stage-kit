// The lane under the roof, for changes C and D. Made in code; every surface is named in surfaces.ts. Every number is by eye.
// A pavement along the house, a gutter of running rainwater, setts, and a stone wall across the lane's end with a culvert in it.
// The culvert is a pipe that comes out in a stream bank. Its far end is an opening: the town draws nothing there (alpha 0),
// so the next place shows through it, as the room's window did in change A.
import type * as T from "three";
import type { Pictures } from "./surfaces.js";
import { setLaneFeet, setPropFloor, setWaterLight, type CodeUniforms, type WaterLight, type WaterUniforms } from "./coded.js";
import { aimWater, gridIndex, townWaterStrip } from "./water.js";
import type { HouseAt, LaneFoot } from "./houses.js";
import { makeProps, propPlan, type PropAssets, type PropPlan, type Props } from "./props.js";
import { COPE_Y, END_Z, LANE_PLAN, MOUTH, OUTLET, PIPE, PIPE_R, STREET_Y } from "./route.js";

const NEAR_Z = LANE_PLAN.nearZ; // where the lane starts, toward the town's middle
const GUTTER = LANE_PLAN.gutter;
const KERB = LANE_PLAN.kerb; // the landing house's wall
const HOUSE_BACK = LANE_PLAN.houseBack; // the lane's edge on the pavement's side (houses.ts townLayout): the houses there have their fronts short of it
const ROAD = LANE_PLAN.road;

export type Street = { group: T.Group; portal: T.Mesh; props: Props | null; update(time: number, camera: T.Camera): void };

/** The kit proof (?look=kit, kitlane.ts) stands in for the lane's end: the floor's slabs start at `nearZ` (the kit ground's near end),
 * the end wall and its coping are left out, and the pipe starts at `barrelBack` (the kit barrel's back). The water, its light and the
 * pipe's far opening stay. */
export type StreetKit = { nearZ: number; barrelBack: number; ground?: { setts: T.Material; flags: T.Material; kerb: T.Material; uvs(g: T.BufferGeometry, at: readonly [number, number, number]): void } };

/** waterLight: the dawn's light on the water, and the coast's midday beyond the pipe's outlet (take.ts). feet: the fronts
 * along each side (houses.ts laneFeet), which the lane's floor darkens toward. dress: the town's layout, which the lane's props are
 * placed from (props.ts), and their loaded model (without it the lane is bare, as the street's own tests build it). */
export function makeStreet(THREE: typeof T, pics: Pictures, waterLight: { town: WaterLight; outlet: WaterLight }, feet: { setts: readonly LaneFoot[]; pavement: readonly LaneFoot[] }, dress?: { houses: readonly HouseAt[]; assets: PropAssets; plan?: (p: PropPlan) => PropPlan }, kit?: StreetKit): Street {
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
  const stone = pics.of("StoneWet");
  setLaneFeet(stone, feet);
  setLaneFeet(pics.of("CobbleWet"), feet);
  // The lane's props, and what of them the floor paints: their contact darkening, the manhole, the gully and the covers.
  let props: Props | null = null;
  if (dress) {
    const plan = (dress.plan ?? ((p: PropPlan) => p))(propPlan(THREE, dress.houses));
    for (const n of ["StoneWet", "CobbleWet", "Yard"]) setPropFloor(pics.of(n), plan.feet, plan.decals);
    props = makeProps(THREE, plan, pics, dress.assets);
    group.add(props.group);
  }
  const Z0 = kit ? kit.nearZ : END_Z;
  const kg = kit?.ground;
  if (kg) {
    // Under a kit look the rest of the lane's ground is the kit's own (a look that sets the bake's light): its setts, flags and kerb stone at
    // the kit's size and levels, the setts' pattern running on from the kit ground's, so the two meet without a line across the lane.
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
  } else {
    slab([GUTTER[1], STREET_Y - 0.1, Z0], [KERB, STREET_Y + 0.13, NEAR_Z], stone); // the pavement, its kerb at the gutter
    // The pavement on to the lane's houses past the landing house, which stand back from its wall (to x -1.6): their doors and pends
    // open on to it (houses.ts laneFronts), not on to the bare ground under it. Under a house it is hidden.
    slab([KERB, STREET_Y - 0.1, Z0], [HOUSE_BACK, STREET_Y + 0.13, NEAR_Z], stone);
    slab([ROAD, STREET_Y - 0.1, Z0], [GUTTER[0], STREET_Y + 0.09, NEAR_Z], pics.of("CobbleWet"));
  }
  slab([GUTTER[0], STREET_Y - 0.1, Z0], [GUTTER[1], STREET_Y - 0.02, NEAR_Z], stone); // the gutter's bed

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

  // The wall across the lane's end, with a round culvert at the gutter. It is only as deep as the pipe runs level: a straight bore
  // any deeper cut across the pipe where it bends down, and its stone showed inside. (The pipe is drawn from inside only, so the
  // wall need not hide it.)
  const DEEP = 0.6;
  const [mx, my] = [MOUTH[0], MOUTH[1]];
  const face = new THREE.Shape();
  face.moveTo(ROAD - 0.4 - mx, STREET_Y - 0.25 - my).lineTo(KERB + 0.6 - mx, STREET_Y - 0.25 - my).lineTo(KERB + 0.6 - mx, 1.0).lineTo(ROAD - 0.4 - mx, 1.0).closePath();
  const hole = new THREE.Path();
  hole.absarc(0, 0, PIPE_R + 0.02, 0, Math.PI * 2, true);
  face.holes.push(hole);
  if (!kit) {
    const wall = add(new THREE.ExtrudeGeometry(face, { depth: DEEP, bevelEnabled: false, curveSegments: 40 }), stone);
    wall.position.set(mx, my, END_Z - DEEP);
    slab([ROAD - 0.5, COPE_Y, END_Z - DEEP - 0.05], [KERB + 0.7, my + 1.09, END_Z + 0.06], stone); // its coping
  }

  // The pipe, seen from inside only. Its surface knows where its two ends are, so light fades as it goes in.
  const pipeMat = pics.of("Pipe");
  pipeMat.side = THREE.BackSide;
  const pu = pipeMat.userData["u"] as CodeUniforms;
  pu.uA.value.set(...MOUTH);
  pu.uB.value.set(...OUTLET);
  pu.uFlow.value.set(0, -1.2);
  const path = new THREE.CatmullRomCurve3(PIPE.map((p) => new THREE.Vector3(...p)));
  const tube = new THREE.TubeGeometry(path, 120, PIPE_R, 40, false);
  if (kit) keepBehind(tube, kit.barrelBack);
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
      aimWater(ww, time);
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
