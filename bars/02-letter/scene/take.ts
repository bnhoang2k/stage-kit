// The take: the whole story, 46 s, as one camera move that never stops (changes A to G). Every number is by eye.
// A: the room has a real opening. Its sash slides up as a real object, and the next place is seen through the hole by the same camera.
// B: the plane itself passes close to the lens. The line where night turns to dawn is the plane's own spine, so the wings always cover it.
// Change A is a real hand-off (room to flight). Change B is drawn inside the flight scene, because the stage holds one hand-off per view.
import type * as T from "three";
import type { Box, HandoffDef, SceneInstance, StageContext, Target } from "../../../src/index.js";
import { ease, type Fold } from "./paper.js";
import { Set3, type Pose } from "./set.js";
import { DAWN_ZENITH, moonMaterial, setYardFeet, type CodeUniforms, type WaterLight } from "./coded.js";
import { HOUSE_TYPES, LANDING_AT, LANDING_CHIMNEY, LANDING_ROOF, STREET_LEVEL, buildHouse, groundFeet, houseMatrix, landingDressing, landingFoot, landingHouse, landingSkews, laneFeet, laneFronts, townLayout, type HouseAt } from "./houses.js";
import { ROOF_DAWN, ROOF_NIGHT, TOWN_DAWN, TOWN_NIGHT, type Pictures } from "./surfaces.js";
import { DOOR, END_Z, LANE_X, LATE_CAM, OUTLET, SLIDE, WATER_Y, lateCamera, lateLetter } from "./route.js";
import { SINK, boatOnWater, boatSwell } from "./water.js";
import { KIT_BARREL_BACK, KIT_BODIES, KIT_HOUSES, KIT_NEAR_Z, kitBodyGeometry, kitGroundUVs, kitLanternAt, makeKitLane, type KitAssets } from "./kitlane.js";
import { BROOK_HELD, coastDay, makeCoast, newWaterLight, onSwell, waterLight, type CoastLight } from "./coast.js";
import { makeRoom2, type Kit } from "./room2.js";
import { makeStreet } from "./street.js";
import { makeRoofProps, roofPlan, type PropAssets, type PropPlan } from "./props.js";
import { chimney, join, type Part } from "./shapes.js";
import { makeKitCoast, type KitCoastAssets } from "./kitcoast.js";
import { LOOKS, applyLook, isLook, lookUniforms, softRain, type LookParams, type LookUniforms } from "./look.js";

export const TAKE = 46;
const ROOM_LEFT = 7; // seconds: from here the first room is far behind the camera
const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
const clamp = (x: number, a: number, b: number): number => Math.min(Math.max(x, a), b);
type V = [number, number, number];
const ROOF: V = LANDING_ROOF;

// The plane's road, seconds and metres. It is one curve from the desk to the wet roof.
const ROAD: [number, number, number, number][] = [
  [0, 0.25, 0.015, -0.1],
  [2.2, 0.25, 0.02, -0.1],
  [2.9, 0.3, 0.3, 0.06],
  [3.7, 0.37, 0.62, -0.28],
  [4.5, 0.36, 0.74, -1.45],
  [5.3, 0.05, 0.98, -3.9],
  [6.3, -0.5, 0.55, -7.6],
  [7.3, 0.9, -0.75, -11.6],
  [8.3, 1.7, -0.7, -15.2],
  [9.3, 0.9, -0.1, -18.6],
  [10.4, -0.2, -0.45, -21.6],
  [11.6, -0.8, -1.5, -24.3],
  [12.8, -0.45, -2.2, -26.6],
  [13.5, ROOF[0], ROOF[1], ROOF[2]],
  [16, ROOF[0], ROOF[1], ROOF[2]],
];
/** A smooth curve through the keys with a steady speed at each one (Hermite, finite-difference tangents). Exported for the props test (the
 * letter flies it until it lands on the roof). */
export function road(t: number): V {
  const n = ROAD.length;
  const x = clamp(t, ROAD[0]![0], ROAD[n - 1]![0]);
  let i = 0;
  while (i < n - 2 && x > ROAD[i + 1]![0]) i++;
  const a = ROAD[i]!;
  const b = ROAD[i + 1]!;
  const h = b[0] - a[0];
  const u = (x - a[0]) / h;
  const slope = (k: number, c: number): number => {
    if (k <= 1 || k >= n - 2) return 0;
    return (ROAD[k + 1]![c]! - ROAD[k - 1]![c]!) / (ROAD[k + 1]![0] - ROAD[k - 1]![0]);
  };
  const at = (c: number): number => {
    const u2 = u * u;
    const u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * a[c]! + (u3 - 2 * u2 + u) * h * slope(i, c) + (-2 * u3 + 3 * u2) * b[c]! + (u3 - u2) * h * slope(i + 1, c);
  };
  return [at(1), at(2), at(3)];
}

// `swap`: the spine has left the picture, so all of it is dawn.
const PASS = { from: 8.35, to: 9.45, swap: 9.26 };
const IN_LANE = 18.5; // from here the camera is down in the lane, below the end wall's top

/** Puts the camera and the letter where they are at time t. Every scene calls it, so they all agree. */
function pose(s: Set3, t: number): void {
  const p = road(t);
  const d = 0.12;
  const q = road(t + d);
  const o = road(t - d);
  const vx = (q[0] - o[0]) / (2 * d);
  const vy = (q[1] - o[1]) / (2 * d);
  const vz = (q[2] - o[2]) / (2 * d);
  const ax = (q[0] + o[0] - 2 * p[0]) / (d * d);
  const speed = Math.hypot(vx, vy, vz);
  const go = ease(t, 2.4, 3.6); // off the desk
  const land = ease(t, 12.6, 13.6);

  // The camera: a slow drift over the desk, then it follows the plane a moment late, and it leans into the turns.
  const lag = 0.4;
  const c = road(t - lag);
  const la = road(t + 0.22);
  const w = ease(t, 2.2, 4.1);
  const drift = t * 0.045;
  let eye: V = [mix(0.3 - drift, c[0], w), mix(1.15 - drift * 0.6, c[1] + mix(0.1, 0.24, ease(t, 5, 6.5)) + 0.25 * land, w), mix(2.15 - drift * 1.6, c[2] + mix(0.75, 0.95, land), w)];
  let look: V = [mix(0.16, la[0], w), mix(0.36, la[1] + 0.06, w), mix(-0.4, la[2] - 0.7 * (1 - land), w)];
  // After the roof the camera follows its own keys (route.ts); it takes them over in flight, so it never stops.
  if (t > LATE_CAM) {
    const k = ease(t, LATE_CAM, LATE_CAM + 1);
    const late = lateCamera(t);
    eye = eye.map((v, j) => mix(v, late.eye[j]!, k)) as V;
    look = look.map((v, j) => mix(v, late.look[j]!, k)) as V;
  }
  s.look(eye, look);
  const bank = clamp(-ax * 0.16, -0.75, 0.75) * go * (1 - land);
  s.camera.rotateZ(bank * 0.4 * w);
  s.camera.updateMatrixWorld();

  // The plane on its road: nose along its way, banked, with a small live wobble; heavy and unsteady once it is wet.
  const wet = ease(t, 9.8, 11.5) * (1 - land);
  const wob = 0.05 * Math.sin(t * 5.1) + wet * 0.22 * Math.sin(t * 8.3) * Math.sin(t * 3.1);
  // Its heading fades out as it stops, so it settles and does not snap.
  const going = ease(speed, 0.1, 2.2);
  const yaw = speed > 0.05 ? Math.atan2(-vx, -vz) * going : 0;
  const pitch = speed > 0.05 ? Math.asin(clamp(vy / speed, -1, 1)) * going : 0;
  const turn = mix(0.25, 0, ease(t, 2.4, 3.2));
  let a = s.world([p[0], p[1] + wet * 0.05 * Math.sin(t * 6.7), p[2]], [(pitch * 0.8 + 0.1) * go - 0.25 * land, yaw * go + turn, (bank + wob) * go], 0.5);

  // The pass: the plane lifts up beside the lens and slides across it, so near that its wings fill the picture.
  const k = ease(t, 7.75, PASS.from + 0.1) * (1 - ease(t, PASS.swap, 10.0));
  if (k > 0) {
    const u = clamp((t - PASS.from) / (PASS.to - PASS.from), -0.5, 1.04);
    const near = s.seen([mix(-0.4, 0.38, u), 0.02 - 0.06 * u, mix(-0.5, -0.44, u)], [1.15 - 0.15 * u, mix(0.45, -0.35, u), mix(0.35, -0.3, u)], 0.5);
    a = s.mixPose(a, near, k);
  }
  let fold: Fold = { form: "plane", k: 1 };
  if (t < 2.5) fold = { form: "plane", k: clamp((t - 0.35) / 1.95, 0, 1) };
  else if (t > 9.6) fold = { form: "plane", k: 1 - 0.1 * ease(t, 10, 13.5) };
  let light = 1;
  if (t > SLIDE) {
    const late = lateLetter(t);
    a = s.mixPose(a, s.world(late.p, late.r, 0.5), ease(t, SLIDE, SLIDE + 0.5));
    fold = late.fold;
    light = late.light;
  }
  s.letter.tint(new s.THREE.Color().setScalar(light).getHex());
  s.put(a, fold);
}

/** The letter's spine (its middle crease) on the screen, as two points in uv. */
function spine(THREE: typeof T, s: Set3): [number, number, number, number] {
  const m = s.letter.group;
  m.updateMatrixWorld(true);
  const a = new THREE.Vector3(0, 0, -0.647).applyMatrix4(m.matrixWorld).project(s.camera);
  const b = new THREE.Vector3(0, 0, 0.647).applyMatrix4(m.matrixWorld).project(s.camera);
  return [a.x * 0.5 + 0.5, a.y * 0.5 + 0.5, b.x * 0.5 + 0.5, b.y * 0.5 + 0.5];
}

// ---- the room: model-kit's desk, lamp, window, books and pencil, with a real hole for the window ----

export type Models = { study: T.Group; window: T.Group; things: T.Group };
// The letter is 0.5 wide here and 0.2159 m wide in life (US letter, 8.5 in), so a metre is this long.
const K = 0.5 / 0.2159;
const TOP = 0.75; // the desk's top, metres (study_build.py DESK_H)
const DESK_Z = -0.4;
const WALL_Z = -1.2;
const WIN_X = 0.36;
const OUTSIDE = WALL_Z - 0.1159 * K; // the wall's outer face (window_build.py WALL_T)

function makeRoom(THREE: typeof T, models: Models, pics: Pictures): { s: Set3; at(t: number): void } {
  const s = new Set3(THREE, 0, [0x5a6488, 0x3a2a1c, 0.42], undefined, pics.paper);
  s.scene.background = null;
  /** Puts a model in at `at` (units), filled from the slots. */
  const place = (from: T.Object3D, at: V, turn = 0): T.Object3D => {
    const o = from.clone(true);
    o.position.set(...at);
    o.rotation.y = turn;
    o.scale.setScalar(K);
    o.traverse((n) => {
      const m = n as T.Mesh;
      if (!m.isMesh || Array.isArray(m.material)) return;
      const name = m.material.name;
      if (name !== "BulbGlass" && name !== "ShadeInside") m.material = pics.of(name);
      m.castShadow = name !== "Glass";
      m.receiveShadow = true;
      // The wall's outer face casts too: with the inner face alone, moonlight leaked onto the sill where it meets the wall.
      if (name === "Plaster") m.material.shadowSide = THREE.DoubleSide;
    });
    s.scene.add(o);
    return o;
  };
  const take = (g: T.Object3D, name: string): T.Object3D => {
    const n = g.getObjectByName(name);
    if (!n) throw new Error("bar 02: no model named " + name);
    return n;
  };
  place(take(models.study, "Desk"), [0, -TOP * K, DESK_Z]);
  const lamp = place(take(models.study, "Lamp"), [-0.62, 0, -0.52], 0.6);
  const win = place(take(models.window, "Window"), [WIN_X, -TOP * K, WALL_Z]);
  place(take(models.things, "BookRed"), [-0.93, 0, 0.02], 0.5 + Math.PI / 2);
  place(take(models.things, "BookGreen"), [-0.9, 0.03 * K, 0.0], 0.15 + Math.PI / 2);
  place(take(models.things, "Pencil"), [0.78, 0, -0.02], 1.15);
  const sash = take(win, "SashLower");
  // Thin glass: the next place shows through it, a little darker.
  const pane = new THREE.MeshLambertMaterial({ color: 0x2a1c12, transparent: true, opacity: 0.16, depthWrite: false });
  win.traverse((n) => {
    const m = n as T.Mesh;
    if (m.isMesh && (m.material as T.Material).name === "Glass") m.material = pane;
  });

  // The lamp: a bulb far above white, a warm lining, one light that casts shadows and one that does not.
  const bulbMat = new THREE.MeshBasicMaterial();
  bulbMat.color.setRGB(10, 7.2, 3.4);
  const inside = new THREE.MeshBasicMaterial(); // pushed back a hair: the shade is under a millimetre thick and the lining fought its outside
  inside.polygonOffset = true;
  inside.polygonOffsetFactor = 2;
  inside.polygonOffsetUnits = 8;
  inside.color.setRGB(0.9, 0.58, 0.24);
  lamp.traverse((n) => {
    const m = n as T.Mesh;
    if (!m.isMesh || Array.isArray(m.material)) return;
    m.castShadow = m.name === "LampBase" || m.name.startsWith("Arm") || m.name === "Cable";
    if (m.material.name === "BulbGlass") m.material = bulbMat;
    if (m.material.name === "ShadeInside") m.material = inside;
  });
  lamp.updateMatrixWorld(true);
  const bulb = take(lamp, "Bulb").getWorldPosition(new THREE.Vector3());
  const spot = new THREE.SpotLight(0xffc283, 2.3, 0, 1.12, 0.85, 1.7);
  spot.position.copy(bulb);
  spot.target.position.set(0.16, 0, -0.16);
  spot.castShadow = true;
  spot.shadow.mapSize.set(2048, 2048);
  spot.shadow.camera.near = 0.05;
  spot.shadow.camera.far = 6;
  spot.shadow.bias = -0.0006;
  spot.shadow.normalBias = 0.006;
  spot.shadow.radius = 4;
  const glow = new THREE.PointLight(0xffb066, 0.55, 0, 2);
  glow.position.copy(bulb).add(new THREE.Vector3(0.06, 0.02, 0.1));
  // The warm light the desk throws back up at the wall and the window.
  const bounce = new THREE.PointLight(0xffa868, 0.5, 0, 2);
  bounce.position.set(0.1, 0.5, -0.1);
  // Moonlight through the panes: the bars throw their shadow on the desk.
  const moon = new THREE.SpotLight(0x8fb0ee, 30, 0, 0.42, 0.4, 1.6);
  moon.position.set(1.3, 4.4, -5.4);
  moon.target.position.set(0.4, 0, -0.1);
  moon.castShadow = true;
  moon.shadow.mapSize.set(1024, 1024);
  moon.shadow.camera.near = 1;
  moon.shadow.camera.far = 14;
  moon.shadow.bias = -0.0008;
  moon.shadow.normalBias = 0.03;
  moon.shadow.radius = 7;
  s.scene.add(spot, spot.target, glow, bounce, moon, moon.target);
  return {
    s,
    at(t) {
      pose(s, t);
      // From ROOM_LEFT the room's picture is no longer used (the hand-off draws side B alone), but it is still drawn (skipping that
      // draw once showed the room's first picture): its two shadow maps stop refreshing there, a pure function of the take's time, so
      // a seek back before it refreshes them every frame again.
      spot.shadow.autoUpdate = moon.shadow.autoUpdate = t < ROOM_LEFT;
      // Past the sill the plane belongs to the night: the flight scene draws it, through the hole.
      s.letter.group.visible = s.letter.group.position.z > OUTSIDE;
      // It sticks, gives, then runs: a heavy wooden sash. Metres.
      sash.position.y = 0.012 * ease(t, 2.5, 2.85) + 0.5 * ease(t, 2.8, 4.1);
    },
  };
}

// ---- one town, at night and at dawn: made in code ----

/** The sky: a dome darker overhead, paler at the horizon, brighter toward the moon. */
function skyDome(THREE: typeof T, zen: number, hor: number, glow: V, glowCol: number): T.Mesh {
  const c = (h: number): T.Vector3 => {
    const k = new THREE.Color(h);
    return new THREE.Vector3(k.r, k.g, k.b);
  };
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: { uZ: { value: c(zen) }, uH: { value: c(hor) }, uG: { value: c(glowCol) }, uD: { value: new THREE.Vector3(...glow).normalize() } },
    vertexShader: "varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader:
      "uniform vec3 uZ; uniform vec3 uH; uniform vec3 uG; uniform vec3 uD; varying vec3 vD; void main(){ float y = max(vD.y, 0.0); vec3 c = mix(uH, uZ, pow(y, 0.55)); c += uG * pow(max(dot(vD, uD), 0.0), 24.0); gl_FragColor = vec4(c, 1.0); }",
  });
  const o = new THREE.Mesh(new THREE.SphereGeometry(118, 32, 16), m);
  o.frustumCulled = false;
  o.renderOrder = -1;
  return o;
}

const MOON: V = [13, 14, -78];

// The dawn's light: light with structure. The lit surfaces take their sky light from an overcast sky's shape
// (CIE: L = Lz (1 + 2y) / 3 above the horizon, the zenith three times the horizon) over a dark ground (rho * 7/9 * Lz, a warm grey),
// not from the visible dome. Indirect light up : vertical : down comes to about 1 : 0.5 : 0.17 (it was 1 : 0.8 : 0.58), so tops are
// lit and undersides dark. The visible sky, the fog and the key (a weak, soft light from [-6, 9, -4]) are as they were: a
// brighter sky needs the height fog, which is what lets it land.
const DAWN = {
  zenith: [...DAWN_ZENITH] as V, // the lighting dome's zenith radiance, linear: half way from the visible sky's blue to neutral
  ground: 0.2, // the ground's albedo under it
  groundTint: [1.043, 1, 0.875] as V,
  hemi: [0xdcdcdc, 0x2b2a27, 0.6] as [number, number, number],
  env: 1,
};

/** The dawn town's surfaces that wet themselves on the take's clock (surfaces.ts `rain`). */
export const RAIN_CLOCK = ["SlateWet", "CobbleWet", "StoneWet", "Yard"] as const;

/** One town's lights at load: what lights its surfaces, and (dawn only) the light on its water and beyond the pipe's outlet. */
type TownLight = { env: T.Texture; water?: { town: WaterLight; outlet: WaterLight } };

/** look: a look test's light and lens (look.ts, ?look=); the dawn town only. Without it the town is drawn as before. kit: the kit
 * proof's lane end (kitlane.ts), with the look `kit` only. */
function makeTown(
  THREE: typeof T,
  dawn: boolean,
  pics: Pictures,
  light: TownLight,
  assets?: PropAssets,
  look?: LookParams,
  kit?: KitAssets,
): { s: Set3; at(t: number, time: number): void; pre?: (r: T.WebGLRenderer, w: number, h: number) => boolean } {
  const kitOn = !!(dawn && look?.kit && kit);
  const s = dawn ? new Set3(THREE, 0x98a2ad, DAWN.hemi, undefined, pics.paper) : new Set3(THREE, 0x16243f, [0x6e86bd, 0x161c2b, 0.6], undefined, pics.paper);
  s.camera.far = 140;
  s.scene.environment = light.env;
  s.scene.environmentIntensity = dawn ? DAWN.env : 0.5;
  const fog = dawn ? 0x98a2ad : 0x1d2c4c;
  s.scene.fog = dawn ? new THREE.Fog(fog, 4, 30) : new THREE.Fog(fog, 14, 60);
  const sky = dawn ? (look ? skyDome(THREE, look.sky.zen, look.sky.hor, look.key.to, look.sky.glow) : skyDome(THREE, 0x7c8792, 0x98a2ad, [0, 0.3, -1], 0x101010)) : skyDome(THREE, 0x05080f, 0x1d2c4c, MOON, 0x1a2848);
  s.scene.add(sky);
  const wet = dawn ? "Wet" : "";
  // Wall, slate, clay, window, dressing, iron (houses.ts SLOTS).
  const mats = (dawn ? TOWN_DAWN : TOWN_NIGHT).map((n) => pics.of(n));

  // The houses: five types, one instanced draw for each type in each band of three rows. Their places come from the town's own
  // generator, which the stars draw from next. Each draw knows its own bounds, so a band out of the picture, or out of the moon's
  // shadow box, is not drawn (drawn whole, the town's thousands of vertices cost a third of a software frame down in the lane).
  const layout = townLayout(ROOF, OUTLET[2]);
  const rnd = layout.rnd;
  // The kit proof: the houses its fronts stand for are drawn apart, so that while the camera is down at the lane's end they can draw
  // nothing but their shadow (ghost), and the kit fronts show in their place, reveals and all.
  const kitHouse = (h: HouseAt): boolean => kitOn && KIT_HOUSES.includes(h.i);
  const ghosts: { mesh: T.InstancedMesh; mats: T.Material[]; ghost: T.Material[] }[] = [];
  const ghost = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  for (const type of HOUSE_TYPES) {
    const geo = buildHouse(THREE, type);
    const bands = new Map<number, HouseAt[]>();
    const apart = layout.houses.filter((h) => h.stand && h.type === type && kitHouse(h));
    if (apart.length) {
      const houses = new THREE.InstancedMesh(geo, mats, apart.length);
      apart.forEach((h, k) => houses.setMatrixAt(k, houseMatrix(THREE, h)));
      houses.computeBoundingSphere();
      houses.castShadow = houses.receiveShadow = true;
      s.scene.add(houses);
      ghosts.push({ mesh: houses, mats, ghost: mats.map(() => ghost) });
    }
    for (const h of layout.houses) if (h.stand && h.type === type && !kitHouse(h)) bands.set(Math.floor(h.row / 3), [...(bands.get(Math.floor(h.row / 3)) ?? []), h]);
    for (const these of bands.values()) {
      const houses = new THREE.InstancedMesh(geo, mats, these.length);
      these.forEach((h, k) => houses.setMatrixAt(k, houseMatrix(THREE, h)));
      houses.computeBoundingSphere();
      houses.castShadow = houses.receiveShadow = true;
      s.scene.add(houses);
    }
  }

  // The roof it comes down on, and its chimney. The house is one solid of stone from the street to its gable's apex (houses.ts).
  const ch = chimney(THREE, LANDING_CHIMNEY.size, LANDING_CHIMNEY.base);
  const landing = new THREE.Group();
  for (const geo of [landingHouse(THREE), landingDressing(THREE)]) {
    const o = new THREE.Mesh(geo, mats);
    o.castShadow = o.receiveShadow = true;
    landing.add(o);
  }
  // The near gable's skews lie flush with the slates over their ends (houses.ts landingSkews): drawn a few depth steps nearer, so where
  // the cope and the slates meet in one plane the stone shows, at every distance. The dressed stone's own setting is put back after.
  const flush = new THREE.Mesh(landingSkews(THREE), mats[4]);
  flush.castShadow = flush.receiveShadow = true;
  let keep = false;
  let keepF = 0;
  let keepU = 0;
  flush.onBeforeRender = (_r, _s, _c, _g, m) => {
    keep = m.polygonOffset;
    keepF = m.polygonOffsetFactor;
    keepU = m.polygonOffsetUnits;
    m.polygonOffset = true;
    m.polygonOffsetFactor = -1;
    m.polygonOffsetUnits = -4;
  };
  flush.onAfterRender = (_r, _s, _c, _g, m) => {
    m.polygonOffset = keep;
    m.polygonOffsetFactor = keepF;
    m.polygonOffsetUnits = keepU;
  };
  landing.add(flush);
  landing.position.set(...LANDING_AT); // the plane's spine rests on the slates
  s.scene.add(landing);
  // The lane's fronts (houses.ts): sills, plinth, string course, door surrounds, bars and downpipes on the lane houses' street walls.
  const fronts = new THREE.Mesh(laneFronts(THREE, kitOn ? layout.houses.filter((h) => !kitHouse(h)) : layout.houses), mats);
  fronts.castShadow = fronts.receiveShadow = true;
  s.scene.add(fronts);
  for (const [geo, mat] of [...ch.wall.map((g) => [g, pics.of("Brick" + wet)] as const), ...ch.clay.map((g) => [g, mats[2]] as const)]) {
    const o = new THREE.Mesh(geo, mat);
    o.castShadow = o.receiveShadow = true;
    s.scene.add(o);
  }
  // The ground, at street level. Over the culvert's run behind the lane's end wall it is a strip of its own: the pipe dips below
  // street level there, and seen from inside the pipe the ground cut across it as a flat grey floor. Once the camera is down in the
  // lane (below the wall's top) that strip can only be seen through the pipe, so from then on it is not drawn.
  // At dawn it is the closes' worn setts (Yard), darkening toward every house's foot and under the sky its walls leave.
  let groundCol: number | T.MeshStandardMaterial = 0x0d1322;
  if (dawn) {
    groundCol = pics.of("Yard");
    setYardFeet(THREE, groundCol, groundFeet(layout.houses), landingFoot(ROOF));
  }
  const [gx0, gx1, gz0, gz1] = [LANE_X - 0.65, LANE_X + 0.65, OUTLET[2] - 0.3, END_Z]; // the strip over the pipe
  s.box([200, 0.1, 140 + gz0], [0, -9, (-140 + gz0) / 2], groundCol);
  s.box([200, 0.1, 60 - gz1], [0, -9, (60 + gz1) / 2], groundCol);
  s.box([100 + gx0, 0.1, gz1 - gz0], [(-100 + gx0) / 2, -9, (gz0 + gz1) / 2], groundCol);
  s.box([100 - gx1, 0.1, gz1 - gz0], [(100 + gx1) / 2, -9, (gz0 + gz1) / 2], groundCol);
  const overPipe = s.box([gx1 - gx0, 0.1, gz1 - gz0], [(gx0 + gx1) / 2, -9, (gz0 + gz1) / 2], groundCol);

  // The moon's light, with shadows. Its shadow box follows the camera, so the roofs near it shade each other.
  const sun = new THREE.DirectionalLight(dawn ? 0xe6e2da : 0x9fb6e8, dawn ? 0.6 : 1.1);
  const toLight = new THREE.Vector3(...(dawn ? (look ? look.key.to : ([-6, 9, -4] as V)) : MOON)).normalize();
  if (look) {
    sun.color.set(look.key.color);
    sun.intensity = look.key.i;
  }
  // Dawn is overcast: its shadow is soft, but it still sets the letter down on the slates.
  sun.castShadow = true;
  // Dawn's map is half the night's: its shadow is blurred wide anyway (the radius halves with it, so the blur is as wide on the slates).
  sun.shadow.mapSize.set(dawn ? 1024 : 2048, dawn ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 1, far: 90 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  if (dawn) sun.shadow.radius = look ? look.key.radius : 3;
  s.scene.add(sun, sun.target);

  // Above the street: aerials, dishes, cowls, wires and the washing, the same in both towns.
  const roofProps = makeRoofProps(THREE, roofPlan(THREE, layout.houses), pics, dawn ? ROOF_DAWN : ROOF_NIGHT);
  s.scene.add(roofProps.group);

  let rain: ((t: number) => void) | null = null;
  // The kit proof's lane end carries its own lantern, bin and name plate (on 135 and 125), and its own downpipe shoes on 125.
  const kitPlan = (p: PropPlan): PropPlan => ({
    ...p,
    lamps: p.lamps.filter((l) => l.k !== "L3"),
    bins: p.bins.filter((b) => b.k !== "B3"),
    shoes: p.shoes.filter((q) => !(Math.abs(q.at[0] + 1.876) < 0.02 && q.at[2] < -30.5 && q.at[2] > -32.4)),
    plate: null,
  });
  // The kit lane comes first: under a light of the lights (a look that sets the bake's light) the street takes its ground from it.
  const kitLane = kitOn ? makeKitLane(THREE, kit!, pics.of("Plate").map, look!.skyK, look!.kitLight) : null;
  const kitGround = kitLane && look!.kitLight ? { ...kitLane.ground, uvs: kitGroundUVs } : undefined;
  const street =
    dawn && light.water && assets
      ? kitOn
        ? makeStreet(THREE, pics, light.water, laneFeet(layout.houses, ROOF), { houses: layout.houses, assets, plan: kitPlan }, { nearZ: KIT_NEAR_Z, barrelBack: KIT_BARREL_BACK, ...(kitGround ? { ground: kitGround } : {}) })
        : makeStreet(THREE, pics, light.water, laneFeet(layout.houses, ROOF), { houses: layout.houses, assets })
      : null;
  if (street) s.scene.add(street.group);
  if (kitLane) s.scene.add(kitLane.group);
  // A front-only kit piece's house body (kitlane.ts KIT_BODIES): drawn while its code house is a ghost, so the house behind the front
  // and its end wall stand. Its shadow is the ghost's.
  const kitBodies: T.Mesh[] = [];
  if (kitLane)
    for (const [i, piece] of KIT_BODIES) {
      const h = layout.houses[i]!;
      const f = kitLane.fronts.get(piece);
      if (!f) throw new Error("bar 02: the kit scene has no " + piece + " piece");
      const body = new THREE.Mesh(kitBodyGeometry(THREE, [f.max.x - 0.01, f.min.y, f.min.z], [h.x + 0.5 * h.w * h.sx, f.max.y, f.max.z]), kitLane.brick);
      body.name = "kitBody:" + piece;
      body.receiveShadow = true;
      body.visible = false;
      s.scene.add(body);
      kitBodies.push(body);
    }
  if (!dawn) {
    // The lamp's light reaches a little way out of the window.
    const sill = new THREE.PointLight(0xffa868, 1.0, 5, 2);
    sill.position.set(-0.1, 0.4, -0.2);
    s.scene.add(sill);
    const moon = new THREE.Mesh(new THREE.SphereGeometry(4.2, 48, 32), moonMaterial(THREE));
    moon.position.set(...MOON);
    moon.lookAt(0, 0, 0);
    s.scene.add(moon);
    const stars: number[] = [];
    for (let i = 0; i < 240; i++) {
      const a = (rnd() - 0.5) * 2.4;
      stars.push(Math.sin(a) * 90, 3 + rnd() * 50, -Math.cos(a) * 90);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(stars, 3));
    s.scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xc9d4e6, size: 1.6, sizeAttenuation: false, fog: false })));
  } else if (!look) {
    const n = 700;
    const rp = new Float32Array(n * 6);
    const ra = new THREE.BufferAttribute(rp, 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", ra);
    const lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xe9f0f5, transparent: true, opacity: 0.5 }));
    lines.frustumCulled = false;
    s.scene.add(lines);
    rain = (t) => {
      // No rain falls inside the culvert.
      lines.visible = s.camera.position.z > END_Z + 0.1;
      // A box of drops that stays round the camera while each drop keeps its own place in the air: the camera flies through them.
      const c = s.camera.position;
      const wrap = (v: number, mid: number, size: number): number => mid + ((((v - mid) % size) + size * 1.5) % size) - size / 2;
      for (let i = 0; i < n; i++) {
        const x = wrap(((i * 73.13) % 97) * 0.13, c.x, 8);
        const z = wrap(((i * 41.77) % 89) * 0.17, c.z - 3, 9);
        const y = wrap(((i * 17.39) % 71) * 0.1 - t * 7.5, c.y, 6);
        rp.set([x, y, z, x - 0.02, y + 0.26, z], i * 6);
      }
      ra.needsUpdate = true;
    };
  }
  // A look test (look.ts): its fill, its soft rain, and every surface of the dawn town patched to read it.
  let lookRain: { value: number } | null = null;
  let lookRainMesh: T.Mesh | null = null;
  let lookU: LookUniforms | null = null;
  if (dawn && look) {
    s.scene.traverse((o) => {
      const hl = o as T.HemisphereLight;
      if (hl.isHemisphereLight) {
        hl.color.set(look.hemi[0]);
        hl.groundColor.set(look.hemi[1]);
        hl.intensity = look.hemi[2];
      }
    });
    s.scene.environmentIntensity = look.env;
    // Each lantern's glass box, in the middle of its four panes (props.ts lantern, LAMP_SCALE 1.2): 0.126 out from its wall, 0.082 up.
    const lamps = (street?.props?.plan.lamps ?? []).map((l) => [l.at[0] + l.out * 0.126, l.at[1] + 0.082, l.at[2]] as V);
    // The kit lane's own lantern (its bake's piece light) comes first: the look reads three.
    const kitLamp = kitOn ? kitLanternAt(kit!.info) : null;
    if (kitLamp) lamps.unshift(kitLamp);
    const u = lookUniforms(THREE, look, STREET_LEVEL - 0.1, lamps);
    const rain2 = softRain(THREE, look, u);
    s.scene.add(rain2.mesh);
    lookRain = rain2.uT;
    lookRainMesh = rain2.mesh;
    lookU = u;
    applyLook(THREE, s.scene, sky, u, [rain2.mesh], kitOn, s.letter.group);
    s.scene.traverse((o) => {
      const m = (o as T.Mesh).material as T.MeshStandardMaterial | undefined;
      if (m && !Array.isArray(m) && m.name === "GutterWater" && m.envMap) m.envMapIntensity = look.waterEnv;
    });
  }
  // The kit look's water mirrors the lane (it was a black mirror of nothing but the boat). Before the town is drawn, while
  // the camera is down at the lane's end, the town is drawn once more from the camera mirrored in the water's plane, into a
  // half-size picture, with an oblique near plane at the water so nothing under it shows (three.js Reflector's method). The water
  // and the rain are not drawn in it, and it is not graded (uLkRaw: the water grades what it shows).
  const water: T.Object3D[] = [];
  s.scene.traverse((o) => {
    const m = (o as T.Mesh).material as T.Material | undefined;
    if (m && !Array.isArray(m) && m.name === "GutterWater") water.push(o);
  });
  const mirror = kitOn && lookU ? kitMirror(THREE, s, lookU, [...water, ...(lookRainMesh ? [lookRainMesh] : [])]) : null;
  // The rain's surfaces (coded.ts RAIN) ring and splash on the take's clock.
  const rainClock = dawn ? RAIN_CLOCK.map((n) => (pics.of(n).userData["u"] as CodeUniforms).uTime) : [];
  const ahead = new THREE.Vector3();
  return {
    s,
    ...(mirror ? { pre: mirror } : {}),
    at(t, time) {
      pose(s, t);
      // Inside the room the room draws the letter; past the pipe's outlet the coast does.
      const lz = s.letter.group.position.z;
      s.letter.group.visible = lz <= OUTSIDE && lz > OUTLET[2];
      s.camera.getWorldDirection(ahead);
      ahead.multiplyScalar(9).add(s.camera.position);
      sun.target.position.copy(ahead);
      sun.position.copy(ahead).addScaledVector(toLight, 40);
      rain?.(time);
      if (lookRain && lookRainMesh) {
        lookRain.value = time;
        lookRainMesh.visible = s.camera.position.z > END_Z + 0.1;
      }
      for (let i = 0; i < rainClock.length; i++) rainClock[i]!.value = time;
      street?.update(time, s.camera);
      if (kitLane) {
        kitLane.update(time);
        // Down at the lane's end (below the kit fronts' tops, between the kit ground's ends) the two houses draw only their shadow.
        const c = s.camera.position;
        const low = c.y < -8.0 && c.z < KIT_NEAR_Z + 2 && c.z > END_Z - 1;
        for (const g of ghosts) g.mesh.material = low ? g.ghost : g.mats;
        for (const b of kitBodies) b.visible = low;
        if (lookU) {
          const b = boatOnWater(t);
          lookU.uLkWater.value.set(b.y + (b.boat > 0 ? SINK * b.boat - 0.02 * (1 - b.boat) : -0.02), 0, 0, b.on > 0.5 ? 1 : 0);
        }
      }
      overPipe.visible = t < IN_LANE;
      roofProps.laneOnly(t >= IN_LANE);
    },
  };
}

/**
 * The kit look's mirror pass (makeTown). Returns a function the side's render calls before it draws the town: it draws the mirror
 * picture and switches the water's mirror on (uLkReflK.w), or off when the camera is not down at the lane's end. It returns whether
 * it drew. Every value it sets is put back.
 */
function kitMirror(THREE: typeof T, s: Set3, u: LookUniforms, hide: readonly T.Object3D[]): (r: T.WebGLRenderer, w: number, h: number) => boolean {
  const cam = new THREE.PerspectiveCamera();
  const rt = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: true });
  rt.texture.minFilter = rt.texture.magFilter = THREE.LinearFilter;
  rt.texture.generateMipmaps = false;
  const n = new THREE.Vector3(0, 1, 0);
  const P = new THREE.Vector3(LANE_X, WATER_Y, END_Z);
  const C = new THREE.Vector3();
  const view = new THREE.Vector3();
  const look = new THREE.Vector3();
  const tgt = new THREE.Vector3();
  const rot = new THREE.Matrix4();
  const plane = new THREE.Plane();
  const clip = new THREE.Vector4();
  const q = new THREE.Vector4();
  u.uLkRefl.value = rt.texture;
  return (r, w, h) => {
    const c = s.camera;
    C.setFromMatrixPosition(c.matrixWorld);
    const on = C.y < -7.6 && C.z < KIT_NEAR_Z + 2 && C.z > END_Z - 1;
    u.uLkReflK.value.w = on ? 1 : 0;
    if (!on) return false;
    const rw = Math.max(2, Math.round(w / 2));
    const rh = Math.max(2, Math.round(h / 2));
    if (rt.width !== rw || rt.height !== rh) rt.setSize(rw, rh);
    // The mirrored camera (Reflector.js): its place and its aim reflected in the water's plane, its up reflected.
    view.subVectors(P, C).reflect(n).negate().add(P);
    rot.extractRotation(c.matrixWorld);
    look.set(0, 0, -1).applyMatrix4(rot).add(C);
    tgt.subVectors(P, look).reflect(n).negate().add(P);
    cam.position.copy(view);
    cam.up.set(0, 1, 0).applyMatrix4(rot).reflect(n);
    cam.lookAt(tgt);
    cam.near = c.near;
    cam.far = c.far;
    cam.updateMatrixWorld();
    cam.projectionMatrix.copy(c.projectionMatrix);
    u.uLkReflM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    // The oblique near plane: the water's plane, in the mirrored camera's view.
    plane.setFromNormalAndCoplanarPoint(n, P).applyMatrix4(cam.matrixWorldInverse);
    clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const e = cam.projectionMatrix.elements;
    q.set((Math.sign(clip.x) + e[8]!) / e[0]!, (Math.sign(clip.y) + e[9]!) / e[5]!, -1, (1 + e[10]!) / e[14]!);
    clip.multiplyScalar(2 / clip.dot(q));
    e[2] = clip.x;
    e[6] = clip.y;
    e[10] = clip.z + 1;
    e[14] = clip.w;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    const was = r.getRenderTarget();
    const vis = hide.map((o) => o.visible);
    for (const o of hide) o.visible = false;
    u.uLkRaw.value = 1;
    r.setRenderTarget(rt);
    r.clear(true, true, true);
    r.render(s.scene, cam);
    u.uLkRaw.value = 0;
    hide.forEach((o, i) => (o.visible = vis[i]!));
    r.setRenderTarget(was);
    return true;
  };
}

/** A sky, blurred, as an environment (built once, at load). */
function skyLight(THREE: typeof T, r: T.WebGLRenderer, sky: T.Mesh): T.Texture {
  const sc = new THREE.Scene();
  sc.add(sky);
  const pm = new THREE.PMREMGenerator(r);
  const tex = pm.fromScene(sc, 0.02).texture;
  pm.dispose();
  return tex;
}

/** The dawn's lighting dome, for the environment only (DAWN). Its radius sits inside the cube camera's far plane (100). */
function overcastDome(THREE: typeof T): T.Mesh {
  const z = new THREE.Vector3(...DAWN.zenith);
  const g = new THREE.Vector3(...DAWN.groundTint).multiplyScalar(DAWN.ground * (7 / 9) * (0.2126 * z.x + 0.7152 * z.y + 0.0722 * z.z));
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: { uZ: { value: z }, uG: { value: g } },
    vertexShader: "varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "uniform vec3 uZ; uniform vec3 uG; varying vec3 vD; void main(){ float y = normalize(vD).y; gl_FragColor = vec4(y > 0.0 ? uZ * (1.0 + 2.0 * y) / 3.0 : uG, 1.0); }",
  });
  return new THREE.Mesh(new THREE.SphereGeometry(10, 64, 32), m);
}

/** Each town's light. Night: its visible dome, blurred. Dawn: the overcast dome lights the town. Its water reflects the
 * visible dawn sky and is lit as the town is (the hemisphere's sky and the lighting dome's zenith); beyond the pipe's outlet it takes
 * the coast's midday (coast.ts waterLight, day 0). */
function townLights(THREE: typeof T, r: T.WebGLRenderer, day?: readonly CoastLight[]): { night: TownLight; dawn: TownLight } {
  const night = { env: skyLight(THREE, r, skyDome(THREE, 0x05080f, 0x1d2c4c, MOON, 0x1a2848)) };
  const town = newWaterLight(THREE);
  town.skyZ.set(0x7c8792);
  town.skyH.set(0x98a2ad);
  town.sun.set(0, 0.3, -1).normalize();
  town.amb.set(DAWN.hemi[0]).multiplyScalar(DAWN.hemi[2]).add(new THREE.Color().setRGB(...DAWN.zenith)).multiplyScalar(1 / Math.PI);
  const water = { town, outlet: waterLight(THREE, 0, 0.4, newWaterLight(THREE), day) };
  const dawn = { env: skyLight(THREE, r, overcastDome(THREE)), water };
  return { night, dawn };
}

// ---- the stage's sides and the two changes ----

function screen(ctx: StageContext, frag: string, uniforms: Record<string, { value: unknown }>): { draw(out: Target): void; u: Record<string, { value: unknown }> } {
  const THREE = ctx.THREE as typeof T;
  const mat = new THREE.ShaderMaterial({
    vertexShader: "varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }",
    fragmentShader: "varying vec2 vUv; uniform sampler2D uA; uniform sampler2D uB; " + frag,
    uniforms: { uA: { value: null }, uB: { value: null }, ...uniforms },
    depthTest: false,
    depthWrite: false,
    blending: THREE.NoBlending,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  mesh.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(mesh);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  return {
    u: mat.uniforms as Record<string, { value: unknown }>,
    draw(out) {
      const r = ctx.renderer;
      r.setRenderTarget(out);
      const auto = r.autoClear;
      r.autoClear = false;
      r.render(scene, cam);
      r.autoClear = auto;
    },
  };
}

function lens(sets: Set3[], b: Box): void {
  for (const s of sets) {
    s.camera.aspect = b.w / b.h;
    s.camera.updateProjectionMatrix();
  }
}

export function makeRoomSide(ctx: StageContext, models: Models, pics: Pictures, town: FlightSide): SceneInstance {
  const room = makeRoom(ctx.THREE as typeof T, models, pics);
  room.at(0);
  let t = 0;
  return {
    camera: room.s.camera,
    update() {},
    exit(p) {
      t = p * TAKE;
      room.at(t);
    },
    render(target) {
      const r = ctx.renderer;
      r.setRenderTarget(target);
      // Shadows are on for this draw only; the stage's own setting is put back.
      const { enabled, type } = r.shadowMap;
      r.shadowMap.enabled = true;
      r.shadowMap.type = (ctx.THREE as typeof T).PCFShadowMap;
      // The night town shows through the window, so the room alone is the take's first frame (the gate's endpoint-identity). Only
      // while the room still counts (before ROOM_LEFT): after that the hand-off draws side B alone and this picture is unused.
      if (t < ROOM_LEFT) {
        town.behind(target, t);
        const auto = r.autoClear;
        r.autoClear = false;
        r.clearDepth();
        r.clearStencil();
        r.render(room.s.scene, room.s.camera);
        r.autoClear = auto;
      } else r.render(room.s.scene, room.s.camera);
      r.shadowMap.enabled = enabled;
      r.shadowMap.type = type;
    },
    resize: (b) => lens([room.s], b),
    reset: () => room.at(0),
    dispose: () => room.s.letter.dispose(),
  };
}

/** True when the browser draws in software (SwiftShader, llvmpipe): the headless checks do. */
function softwareDrawing(r: T.WebGLRenderer): boolean {
  const gl = r.getContext();
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const name = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  return /swiftshader|llvmpipe|software/i.test(name);
}

/** The room behind the cottage door: it draws the letter once it is through. */
const IN_ROOM = 36;
const STRADDLE = 0.4; // more than half the sheet's length: within this of the door, part of it is on each side
const inRoom = (t: number, z: number): boolean => t > IN_ROOM && z > DOOR.z - 0.04;

/**
 * One warm-up that draws whole places in a frame: `load` (all of them, at creation), `off` (all of them, at the first draw after the film went off) or
 * `later` (the later places, once their non-blocking build is ready); the take's time, the film's state, and whether the film had shown live before it.
 */
export type WholeWarm = { kind: "load" | "off" | "later"; t: number; film: string; lived: boolean };

/**
 * `kitCoastCounts`: the kit coast's triangle and copy counts (kitcoast.ts makeKitCoast), when the look carries it. `warms` and `built`: the whole
 * warm-ups that ran and where the later places' build stands, for the page's film tests (page.ts `?film-probe`).
 */
export type FlightSide = SceneInstance & {
  behind(target: Target, t: number): void;
  kitCoastCounts?: Readonly<Record<string, number>>;
  warms: readonly WholeWarm[];
  built(): string;
};

/**
 * look: a look test's name (?look=L1, L2, L3; look.ts), for the dawn town. Anything else, or none, draws the take as it is.
 * filmOn: the page plays this take's film first (film.ts `filmOn`), so the stage warms the scene and the scene does not block on it here.
 * `"measure"` is the recorder's warm pass: as `true`, but the scene also keeps its own later build off, so a cold run shows every program.
 * film: the film's state now (`FilmHandle.state`), read with `filmOn` true. A film that goes off before the take's first live draw gets today's
 * blocking warm-up at that draw; while the film is on, or once live has drawn, no whole place is drawn in a frame.
 */
export function makeFlightSide(ctx: StageContext, pics: Pictures, kit: Kit, props: PropAssets, look?: string | null, kitLane?: KitAssets, kitCoastAssets?: KitCoastAssets, filmOn: boolean | "measure" = false, film?: () => string): FlightSide {
  const THREE = ctx.THREE as typeof T;
  // A look may set the coast's first light (look.ts `coast`): the lane's own sun carried out of the culvert.
  const lk = isLook(look) ? LOOKS[look] : undefined;
  const day = lk?.coast ? coastDay(lk.coast) : undefined;
  const lights = townLights(THREE, ctx.renderer, day);
  const night = makeTown(THREE, false, pics, lights.night);
  const dawn = makeTown(THREE, true, pics, lights.dawn, props, isLook(look) ? LOOKS[look] : undefined, kitLane);
  const coast = makeCoast(THREE, pics, day);
  // The kit coast (a look with `kitCoast`, kitcoast.ts) stands in for the code coast's cottage, quay, trees, bank face and ground.
  const kitCoast = lk?.kitCoast && kitCoastAssets ? makeKitCoast(THREE, coast, kitCoastAssets, ctx.renderer.capabilities.getMaxAnisotropy(), lk.coastGrade) : null;
  const room2 = makeRoom2(THREE, pics, kit);
  const coastAt = (t: number, time: number): void => {
    pose(coast.s, t);
    coast.at(t, time);
    const g = coast.s.letter.group;
    // While it slides under the door both places draw it, each its own side: the coast's gap hides the part already inside and
    // the room shows it through that gap. (Handing it over at its middle cut the sheet in two, then popped.)
    g.visible = g.position.z <= OUTLET[2] && !(t > IN_ROOM && g.position.z - STRADDLE > DOOR.z);
    // It rides the swell as far as the water under it does (water.ts boatSwell): the brook's far end, then the open sea.
    onSwell(g.position, g.quaternion, time, boatSwell(t, g.position.z), THREE);
    // After the letter is posed and on the swell: the kit coast's own clock (its grade, its glass, the letter's mirror on the sea).
    kitCoast?.update(t, time);
  };
  const roomAt = (t: number): void => {
    pose(room2.s, t);
    room2.s.letter.group.visible = t > IN_ROOM && room2.s.letter.group.position.z + STRADDLE > DOOR.z;
  };
  // Build every shader before its place shows (the town's first frame froze for 1.5 s). `compile` skips the shadow maps'
  // own shaders (each place's first shadowed frame froze for 2.2 s), so each place is also drawn once, small and off
  // screen, with shadows on, posed where it is first seen. On a real GPU all four are built here, at load, before the
  // run starts (built later, in play, the pane froze 4.2 s). Under software drawing (the headless checks) that made the
  // first frame take 29 s, past the lint's 15 s; there only the night town is built here and the rest once the run is
  // under way. Only the timing differs: the pictures are the same either way.
  const warm = ctx.target(64, 40);
  const warmUp = (list: [{ s: Set3 }, () => void][], sync: boolean): void => {
    const r = ctx.renderer;
    const { enabled, type } = r.shadowMap;
    const was = r.getRenderTarget();
    // The walls' scans go up to the GPU now, not on the first frame that shows a wall.
    for (const tex of pics.scans) r.initTexture(tex);
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    for (const [one, at] of list) {
      at();
      if (sync) r.compile(one.s.scene, one.s.camera);
      r.setRenderTarget(warm);
      r.render(one.s.scene, one.s.camera);
    }
    r.setRenderTarget(was);
    r.shadowMap.enabled = enabled;
    r.shadowMap.type = type;
  };
  // The coast twice: at 30 s with the brook out of the pipe, and past BROOK_HELD with the brook's held water (its program, built in play,
  // froze the frame at 33 s for 270 ms).
  const later: [{ s: Set3 }, () => void][] = [[dawn, () => dawn.at(12, 0)], [coast, () => coastAt(30, 0)], [coast, () => coastAt(BROOK_HELD + 1, 0)], [room2, () => roomAt(42)]];
  let built: "no" | "building" | "ready" | "warm" = "no";
  const warms: WholeWarm[] = [];
  /** The film has shown live: a whole warm-up drawn now would freeze a frame the viewer sees. */
  let lived = false;
  const first: [{ s: Set3 }, () => void] = [night, () => night.at(6, 0)];
  // The sky's light for shiny things is made once, wherever it is first asked for (it is a look, not a program).
  let envsMade = false;
  const envs = (): void => {
    if (envsMade) return;
    envsMade = true;
    coast.envs(ctx.renderer);
  };
  if (filmOn) {
    // The film (film.ts) plays the video first and the stage warms this scene from the sidecar's list behind it, a frame at a time, so no
    // blocking warm-up here: it was the load stall. Left at "no", the first update past 1 s runs the non-blocking `build` below, which is what
    // keeps a film that goes off later (a stale sidecar, a video that fails) from compiling everything in play; behind the video it costs
    // little, since the warm draws have compiled those programs. The recorder's warm pass ("measure") has none of it: it must see every program first built.
    envs();
    if (filmOn === "measure") built = "warm";
  } else if (softwareDrawing(ctx.renderer)) warmUp([[night, () => night.at(6, 0)]], true);
  else {
    envs();
    warmUp([first, ...later], true);
    built = "warm";
    warms.push({ kind: "load", t: 0, film: film?.() ?? "none", lived: false });
  }
  const build = (): void => {
    built = "building";
    envs();
    for (const [, at] of later) at();
    void Promise.all(later.map(([one]) => ctx.renderer.compileAsync(one.s.scene, one.s.camera))).then(() => {
      // A whole warm-up that ran meanwhile (a film gone off) has done this build's work.
      if (built === "building") built = "ready";
    });
  };
  let t = TAKE;
  let tn: Target | null = null;
  let td: Target | null = null;
  // Night stays on the spine's leading side, dawn on its trailing side. No blend: each pixel is one or the other.
  // Where the front place drew alpha 0 (an opening), the place behind it shows.
  const layer = screen(ctx, "void main(){ vec4 a = texture2D(uA, vUv); vec4 b = texture2D(uB, vUv); gl_FragColor = vec4(a.rgb * a.a + b.rgb * (1.0 - a.a), 1.0); }", {});
  const wipe = screen(ctx, "uniform vec4 uL; void main(){ vec2 d = uL.xy - uL.zw; vec2 q = vUv - uL.zw; float side = d.x * q.y - d.y * q.x; gl_FragColor = side > 0.0 ? texture2D(uB, vUv) : texture2D(uA, vUv); }", { uL: { value: new THREE.Vector4() } });
  const before = ctx.renderer.getRenderTarget();
  for (const q of [layer, wipe]) q.draw(warm);
  ctx.renderer.setRenderTarget(before);
  return {
    camera: night.s.camera,
    ...(kitCoast ? { kitCoastCounts: kitCoast.counts } : {}),
    warms,
    built: () => built,
    behind(target, at) {
      night.at(at, at);
      ctx.renderer.setRenderTarget(target);
      ctx.renderer.render(night.s.scene, night.s.camera);
    },
    // Rain and sea move with the take's own clock, not the page's: going forward the two run together, and a frame of the take
    // is then the same picture whichever way it is reached (the gate's reverse-mirror plays it backward).
    update() {
      if (built === "no" && t > 1 && t < TAKE) build();
      night.at(t, t);
      dawn.at(t, t);
      coastAt(t, t);
      roomAt(t);
    },
    enter(p) {
      t = p * TAKE;
    },
    render(target) {
      const r = ctx.renderer;
      if (filmOn === true) {
        const fs = film?.() ?? "off";
        if (fs === "live") lived = true;
        if (fs === "off" && !lived && built !== "warm") {
          // The film went off before live drew (a video that failed late, the start limit): the take warms as it does with no film, all at once and
          // before this first draw, not place by place in play.
          envs();
          warmUp([first, ...later], true);
          built = "warm";
          warms.push({ kind: "off", t, film: fs, lived });
          night.at(t, t);
          dawn.at(t, t);
          coastAt(t, t);
          roomAt(t);
        }
        // While the film is on, its warm list has drawn every place behind the video (the stage, one moment a frame), so the later build ends
        // here without drawing the four places in one frame, which could land in a live frame after the swap.
        if (built === "ready") built = "warm";
      }
      if (built === "ready") {
        warmUp(later, false);
        built = "warm";
        warms.push({ kind: "later", t, film: film?.() ?? "none", lived });
        // The warm-up posed them at other moments; put them back where they are now.
        dawn.at(t, t);
        coastAt(t, t);
        roomAt(t);
      }
      // Before ROOM_LEFT the room's picture covers the whole box (alpha 1: it draws the night town behind its own window), so the
      // hand-off shows none of this side, and it draws nothing.
      if (t < ROOM_LEFT) return;
      // Shadows are on for this draw only; the stage's own setting is put back.
      const { enabled, type } = r.shadowMap;
      r.shadowMap.enabled = true;
      r.shadowMap.type = THREE.PCFShadowMap;
      const done = (): void => {
        r.shadowMap.enabled = enabled;
        r.shadowMap.type = type;
      };
      const w = target.width;
      const h = target.height;
      // The kit look's mirror pass (kitMirror), before the dawn town draws.
      const mirrored = (): void => {
        dawn.pre?.(r, w, h);
      };
      const two = (a: { s: Set3 }, b: { s: Set3 }): [Target, Target] => {
        tn ??= ctx.target(w, h);
        td ??= ctx.target(w, h);
        for (const [tg, one] of [[tn, a], [td, b]] as const) {
          if (tg.width !== w || tg.height !== h) tg.setSize(w, h);
          r.setRenderTarget(tg);
          r.clear(true, true, true);
          r.render(one.s.scene, one.s.camera);
        }
        return [tn, td];
      };
      const cz = night.s.camera.position.z;
      // Which places are on screen. An opening (the pipe's outlet, the gap under the door) shows the next place through it.
      let front: { s: Set3 } | null = null;
      let back: { s: Set3 } | null = null;
      if (t <= PASS.from) front = night;
      else if (t < PASS.swap) {
        const [a, b] = two(night, dawn);
        wipe.u["uA"]!.value = a.texture;
        wipe.u["uB"]!.value = b.texture;
        (wipe.u["uL"]!.value as T.Vector4).set(...spine(THREE, night.s));
        wipe.draw(target);
        done();
        return;
      } else if (cz > END_Z + 3) front = dawn;
      else if (cz > OUTLET[2] + 0.06 && t < IN_ROOM) [front, back] = [dawn, coast];
      else if (inRoom(t, cz)) front = room2;
      else if (t > 30) [front, back] = [coast, room2];
      else front = coast;
      if (front === dawn) mirrored();
      // The kit coast's brook mirror pass (coastlook.ts), before the coast draws.
      if (kitCoast && (front === coast || back === coast)) kitCoast.pre(r, w, h);
      if (!back) {
        r.setRenderTarget(target);
        r.render(front.s.scene, front.s.camera);
      } else {
        const [a, b] = two(front, back);
        layer.u["uA"]!.value = a.texture;
        layer.u["uB"]!.value = b.texture;
        layer.draw(target);
      }
      done();
    },
    resize: (b) => lens([night.s, dawn.s, coast.s, room2.s], b),
    reset() {
      t = TAKE;
    },
    dispose() {
      for (const one of [night, dawn, coast, room2]) one.s.letter.dispose();
    },
  };
}

/** The window: wherever the room has nothing (its opening), the next place shows through, seen by the same camera. */
export const through: HandoffDef = {
  id: "through",
  dur: TAKE,
  create(ctx) {
    const q = screen(ctx, "uniform float hasA; void main(){ vec4 b = texture2D(uB, vUv); vec4 a = texture2D(uA, vUv) * hasA; gl_FragColor = vec4(a.rgb + b.rgb * (1.0 - a.a), 1.0); }", { hasA: { value: 1 } });
    return {
      render({ A, B, p, out }) {
        q.u["uA"]!.value = A;
        q.u["uB"]!.value = B;
        // Once the camera is well past the room's wall (about 5.3 s), the room is never in view again. Seen from far down the road it
        // showed as a small dark box over the later places, so it stops counting here. It is still drawn: skipping that draw showed a stale picture.
        q.u["hasA"]!.value = A && p * TAKE < ROOM_LEFT ? 1 : 0;
        q.draw(out);
      },
    };
  },
};
