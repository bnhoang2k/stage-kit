// The lane under the roof, for changes C and D. Made in code; every surface is named in surfaces.ts. Every number is by eye.
// A pavement along the house, a gutter of running rainwater, setts, and a stone wall across the lane's end with a culvert in it.
// The culvert is a pipe that comes out in a stream bank. Its far end is an opening: the town draws nothing there (alpha 0),
// so the next place shows through it, as the room's window did in change A.
import type * as T from "three";
import type { Pictures } from "./surfaces.js";
import type { CodeUniforms } from "./coded.js";
import { END_Z, LANE_X, MOUTH, OUTLET, PIPE, PIPE_R, STREET_Y, WATER_Y } from "./route.js";

const NEAR_Z = -15; // where the lane starts, toward the town's middle
const GUTTER: [number, number] = [LANE_X - 0.35, LANE_X + 0.35];
const KERB = -1.9; // the landing house's wall
const ROAD = -4.45;

export type Street = { group: T.Group; portal: T.Mesh; update(time: number, camera: T.Camera): void };

export function makeStreet(THREE: typeof T, pics: Pictures): Street {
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
  slab([GUTTER[1], STREET_Y - 0.1, END_Z], [KERB, STREET_Y + 0.13, NEAR_Z], stone); // the pavement, its kerb at the gutter
  slab([ROAD, STREET_Y - 0.1, END_Z], [GUTTER[0], STREET_Y + 0.09, NEAR_Z], pics.of("CobbleWet"));
  slab([GUTTER[0], STREET_Y - 0.1, END_Z], [GUTTER[1], STREET_Y - 0.02, NEAR_Z], stone); // the gutter's bed

  const water = pics.of("GutterWater");
  const wu = water.userData["u"] as CodeUniforms;
  wu.uFlow.value.set(0, -1.6);
  wu.uRain.value = 1;
  const surface = add(new THREE.PlaneGeometry(GUTTER[1] - GUTTER[0], NEAR_Z - END_Z).rotateX(-Math.PI / 2), water);
  surface.position.set(LANE_X, WATER_Y, (NEAR_Z + END_Z) / 2);
  surface.castShadow = false;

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
  const wall = add(new THREE.ExtrudeGeometry(face, { depth: DEEP, bevelEnabled: false, curveSegments: 40 }), stone);
  wall.position.set(mx, my, END_Z - DEEP);
  slab([ROAD - 0.5, my + 1.0, END_Z - DEEP - 0.05], [KERB + 0.7, my + 1.09, END_Z + 0.06], stone); // its coping

  // The pipe, seen from inside only. Its surface knows where its two ends are, so light fades as it goes in.
  const pipeMat = pics.of("Pipe");
  pipeMat.side = THREE.BackSide;
  const pu = pipeMat.userData["u"] as CodeUniforms;
  pu.uA.value.set(...MOUTH);
  pu.uB.value.set(...OUTLET);
  pu.uFlow.value.set(0, -1.2);
  const path = new THREE.CatmullRomCurve3(PIPE.map((p) => new THREE.Vector3(...p)));
  const pipe = add(new THREE.TubeGeometry(path, 120, PIPE_R, 40, false), pipeMat);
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
    update(time) {
      wu.uTime.value = time;
      pu.uTime.value = time;
    },
  };
}
