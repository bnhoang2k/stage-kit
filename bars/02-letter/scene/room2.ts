// The room behind the cottage door, for change G. The second desk, under a lamp at night, framed like the first.
// The desk and lamp are lifted from a throwaway three.js code desk, built in metres and scaled to the letter.
// Its walls face inward only, so from outside, through the gap under the door, the camera sees the floor and the lamp's light on it.
import type * as T from "three";
import type { Pictures } from "./surfaces.js";
import { Set3 } from "./set.js";
import { DESK, DOOR, HOUSE, SILL } from "./route.js";

const K = 2.316; // units a metre
type V = [number, number, number];
export type Kit = { Rounded?: new (w: number, h: number, d: number, segments: number, radius: number) => T.BufferGeometry };

/** The code desk and its lamp, in metres; the desk's top at y 0.75. */
function codeDesk(THREE: typeof T, pics: Pictures, kit: Kit): { g: T.Group; bulb: T.Object3D; lining: T.MeshBasicMaterial; bulbMat: T.MeshBasicMaterial } {
  const g = new THREE.Group();
  const top = pics.of("DeskOak");
  const leg = pics.of("DeskOakLeg");
  const side = pics.of("DeskOakSide");
  const box = (a: V, b: V, m: T.Material, r: number): void => {
    const s = b.map((v, i) => v - a[i]!) as V;
    const geo = kit.Rounded ? new kit.Rounded(s[0], s[1], s[2], 4, r) : new THREE.BoxGeometry(...s);
    const o = new THREE.Mesh(geo, m);
    o.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    o.castShadow = o.receiveShadow = true;
    g.add(o);
  };
  box([-0.6, 0.725, -0.3], [0.6, 0.75, 0.3], top, 0.006);
  box([-0.525, 0.625, 0.2375], [-0.2005, 0.725, 0.2575], top, 0.0015);
  box([0.2005, 0.625, 0.2375], [0.525, 0.725, 0.2575], top, 0.0015);
  box([-0.2005, 0.709, 0.2375], [0.2005, 0.725, 0.2575], top, 0.001);
  box([-0.2005, 0.625, 0.2375], [0.2005, 0.639, 0.2575], top, 0.001);
  box([-0.198, 0.6405, -0.09], [0.198, 0.7075, 0.2605], top, 0.0035);
  box([-0.525, 0.625, -0.2575], [0.525, 0.725, -0.2375], top, 0.0015);
  for (const x of [-0.5475, 0.5475]) {
    box([x - 0.01, 0.625, -0.225], [x + 0.01, 0.725, 0.225], side, 0.0015);
    for (const z of [-0.2475, 0.2475]) box([x - 0.0225, 0, z - 0.0225], [x + 0.0225, 0.725, z + 0.0225], leg, 0.003);
  }
  const V3 = (x: number, y: number, z: number): T.Vector3 => new THREE.Vector3(x, y, z);
  const brass = pics.of("Brass");
  const lathe = (pts: number[][], m: T.Material, seg = 48): T.Mesh => new THREE.Mesh(new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), seg), m);
  const knob = lathe([[0, 0], [0.008, 0], [0.006, 0.006], [0.005, 0.014], [0.009, 0.02], [0.0135, 0.026], [0.0125, 0.031], [0.007, 0.0335], [0, 0.034]], brass);
  knob.rotation.x = Math.PI / 2;
  knob.position.set(0, 0.674, 0.2605);
  g.add(knob);
  const paint = pics.of("LampPaint");
  const iron = pics.of("LampIron");
  const L = new THREE.Group();
  L.position.set(-0.2, 0.75, -0.14);
  g.add(L);
  const foot = lathe([[0, 0], [0.083, 0], [0.085, 0.002], [0.085, 0.009], [0.082, 0.014], [0.06, 0.02], [0.024, 0.024], [0.016, 0.028], [0.014, 0.034], [0, 0.035]], iron, 96);
  foot.castShadow = true;
  L.add(foot);
  const rod = (a: T.Vector3, b: T.Vector3, r: number, m: T.Material): void => {
    const d = b.clone().sub(a);
    const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), 24), m);
    o.position.copy(a).add(b).multiplyScalar(0.5);
    o.quaternion.setFromUnitVectors(V3(0, 1, 0), d.normalize());
    o.castShadow = true;
    L.add(o);
  };
  const p0 = V3(0, 0.03, 0);
  const p1 = V3(-0.058, 0.257, -0.069);
  const p2 = V3(0.103, 0.293, 0.124);
  const n = V3(0.767, 0, -0.643);
  for (const k of [-0.009, 0.009]) {
    const o = n.clone().multiplyScalar(k);
    rod(p0.clone().add(o), p1.clone().add(o), 0.004, paint);
    rod(p1.clone().add(o), p2.clone().add(o), 0.004, paint);
  }
  for (const p of [p0, p1, p2]) {
    rod(p.clone().addScaledVector(n, -0.017), p.clone().addScaledVector(n, 0.017), 0.0085, iron);
    rod(p.clone().addScaledVector(n, 0.016), p.clone().addScaledVector(n, 0.021), 0.006, brass);
  }
  const d = V3(0.321, -0.866, 0.383).normalize();
  const pts = [[0.012, -0.018], [0.02, -0.016], [0.024, 0.012], [0.026, 0.03], [0.032, 0.05], [0.046, 0.085], [0.06, 0.13], [0.0645, 0.15], [0.066, 0.152], [0.064, 0.1525], [0.059, 0.131], [0.044, 0.085], [0.03, 0.05], [0.023, 0.03]];
  const shadeMat = paint.clone();
  shadeMat.side = THREE.DoubleSide;
  const lining = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.3, 0.9, 0.45), side: THREE.DoubleSide });
  for (const o of [lathe(pts.slice(0, 10), shadeMat, 96), lathe(pts.slice(9), lining, 96)]) {
    o.position.copy(p2);
    o.quaternion.setFromUnitVectors(V3(0, 1, 0), d);
    o.castShadow = o.material === shadeMat;
    L.add(o);
  }
  const bulbMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 6.6, 3.2) });
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.025, 32, 24), bulbMat);
  bulb.position.set(0.1547, 0.1598, 0.1843);
  L.add(bulb);
  return { g, bulb, lining, bulbMat };
}

export function makeRoom2(THREE: typeof T, pics: Pictures, kit: Kit): { s: Set3; at(t: number): void } {
  const s = new Set3(THREE, 0x05070b, [0x2a3350, 0x120a06, 0.3], undefined, pics.paper);
  const x0 = HOUSE.x0 + 0.4;
  const x1 = HOUSE.x1 - 0.4;
  const zf = HOUSE.z0 + 0.4; // the front wall's inner face
  const zb = HOUSE.z1 - 0.4;
  const H = HOUSE.eaves;
  const plane = (w: number, h: number, mat: T.Material, at: V, turn: V): T.Mesh => {
    const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    o.position.set(...at);
    o.rotation.set(...turn);
    o.receiveShadow = true;
    s.scene.add(o);
    return o;
  };
  // The floor runs out under the door to the wall's outer face, so it shows through the gap.
  plane(x1 - x0, zb - DOOR.z, pics.of("Boards"), [(x0 + x1) / 2, SILL, (DOOR.z + zb) / 2], [-Math.PI / 2, 0, 0]);
  const lime = pics.of("Limewash");
  plane(x1 - x0, H, lime, [(x0 + x1) / 2, SILL + H / 2, zb], [0, Math.PI, 0]);
  plane(zb - zf, H, lime, [x0, SILL + H / 2, (zf + zb) / 2], [0, Math.PI / 2, 0]);
  plane(zb - zf, H, lime, [x1, SILL + H / 2, (zf + zb) / 2], [0, -Math.PI / 2, 0]);
  plane(x1 - x0, zb - zf, lime, [(x0 + x1) / 2, SILL + H, (zf + zb) / 2], [Math.PI / 2, 0, 0]);
  // The front wall from inside (it faces +z, so from outside it is not drawn), with the door's opening.
  const front = new THREE.Shape();
  front.moveTo(x0, 0).lineTo(x1, 0).lineTo(x1, H).lineTo(x0, H).closePath();
  const hole = new THREE.Path();
  hole.moveTo(DOOR.x - DOOR.w / 2, 0).lineTo(DOOR.x - DOOR.w / 2, DOOR.h).lineTo(DOOR.x + DOOR.w / 2, DOOR.h).lineTo(DOOR.x + DOOR.w / 2, 0).closePath();
  front.holes.push(hole);
  const fw = new THREE.Mesh(new THREE.ShapeGeometry(front), lime);
  fw.position.set(0, SILL, zf);
  s.scene.add(fw);
  // The door as the coast has it, and its reveal: seen from outside only through the gap, it must match.
  const paint = pics.of("DoorPaint");
  // Its underside faces the floor, where no lamp reaches it, and the room has no fill: it drew pure black, a dark band
  // across the picture as the camera passes under. Real light comes back off the lit boards, so it gets that dim warm glow.
  const under = new THREE.MeshBasicMaterial({ color: 0x4a3020 });
  const door = new THREE.Mesh(new THREE.BoxGeometry(DOOR.w, DOOR.h - DOOR.gap, 0.12), [paint, paint, paint, under, paint, paint]);
  door.position.set(DOOR.x, SILL + DOOR.gap + (DOOR.h - DOOR.gap) / 2, DOOR.z + 0.06);
  door.castShadow = door.receiveShadow = true;
  s.scene.add(door);
  for (const dx of [-1, 1]) plane(zf - DOOR.z, DOOR.h, lime, [DOOR.x + (dx * DOOR.w) / 2, SILL + DOOR.h / 2, (zf + DOOR.z) / 2], [0, (-dx * Math.PI) / 2, 0]);
  // A window behind the desk, night outside.
  const night = new THREE.MeshBasicMaterial({ color: 0x0a1226 });
  plane(1.8, 2.4, night, [DESK.x + 0.4, SILL + 3.6, zb - 0.01], [0, Math.PI, 0]);
  const frame = pics.of("DoorPaint");
  for (const [w, h, dx, dy] of [[1.95, 0.1, 0, 1.2], [1.95, 0.1, 0, -1.2], [1.95, 0.08, 0, 0], [0.1, 2.5, 0.92, 0], [0.1, 2.5, -0.92, 0], [0.07, 2.4, 0, 0]] as const) {
    const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.08), frame);
    o.position.set(DESK.x + 0.4 + dx, SILL + 3.6 + dy, zb - 0.05);
    s.scene.add(o);
  }

  // The desk, its back to the window, and the lamp: one light that casts and one that does not.
  const desk = codeDesk(THREE, pics, kit);
  desk.g.scale.setScalar(K);
  desk.g.position.set(DESK.x, SILL, DESK.z);
  desk.g.rotation.y = Math.PI;
  s.scene.add(desk.g);
  desk.g.updateMatrixWorld(true);
  const bulb = desk.bulb.getWorldPosition(new THREE.Vector3());
  const spot = new THREE.SpotLight(0xffc283, 2.3 * 12, 0, 1.1, 0.85, 1.7);
  spot.position.copy(bulb);
  spot.target.position.set(DESK.x + 0.2, DESK.top, DESK.z - 0.6);
  spot.castShadow = true;
  spot.shadow.mapSize.set(2048, 2048);
  spot.shadow.camera.near = 0.05;
  spot.shadow.camera.far = 14;
  spot.shadow.bias = -0.0006;
  spot.shadow.normalBias = 0.01;
  spot.shadow.radius = 4;
  const glow = new THREE.PointLight(0xffb066, 3, 0, 2);
  glow.position.copy(bulb).add(new THREE.Vector3(0, 0.1, -0.2));
  // The lamp's light, thrown back off the desk and the floor, reaches the door: the gold line seen from outside.
  const spill = new THREE.PointLight(0xffa860, 2.2, 0, 2);
  spill.position.set(DESK.x - 0.3, SILL + 0.8, DESK.z - 2.4);
  s.scene.add(spot, spot.target, glow, spill);
  return {
    s,
    at() {},
  };
}
