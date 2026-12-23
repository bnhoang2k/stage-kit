// The coast, for changes D to F. Made in code; every surface is named in surfaces.ts. Every number is by eye.
// The pipe comes out in a stream bank at midday. The stream runs between grass banks and trees to a beach and the open sea.
// The light moves on while the camera does: midday, then a golden sunset over the sea, then dusk at the cottage on the quay.
// The cottage's door has a gap under it. The gap is an opening: the coast draws alpha 0 there, so the room behind shows through (change G).
import type * as T from "three";
import type { Pictures } from "./surfaces.js";
import { seaHeight, setWaterLight, type CodeUniforms, type WaterLight, type WaterUniforms } from "./coded.js";
import { aimWater, boatSwell, brookStrip, gridIndex } from "./water.js";
import { Set3 } from "./set.js";
import { DOOR, HOUSE, LANE_X, OUTLET, PIPE_R, SEA_Y, SILL, curve, lateLetter, type V } from "./route.js";
import { gable, join, type Part } from "./shapes.js";

export type CoastLight = {
  zen: number;
  hor: number;
  glow: number;
  sun: V;
  sunCol: number;
  sunI: number;
  sky: number;
  ground: number;
  hemiI: number;
  fog: number;
  near: number;
  far: number;
  lamps: number;
};
// Midday, golden sunset, dusk. The sun goes down over the sea (-z).
const DAY: CoastLight[] = [
  { zen: 0x3f78c0, hor: 0xb8d2e6, glow: 0x302820, sun: [0.35, 0.9, 0.3], sunCol: 0xfff3dd, sunI: 2.4, sky: 0xbfdcff, ground: 0x3e5a2c, hemiI: 1.1, fog: 0xb8d2e6, near: 25, far: 220, lamps: 0 },
  { zen: 0x48609a, hor: 0xf2b067, glow: 0xffa040, sun: [-0.28, 0.07, -1], sunCol: 0xffa654, sunI: 2.8, sky: 0xffc890, ground: 0x4a3426, hemiI: 0.8, fog: 0xe7a56a, near: 30, far: 200, lamps: 0.6 },
  { zen: 0x121a33, hor: 0x6e4a62, glow: 0x7a3018, sun: [-0.3, -0.03, -1], sunCol: 0xff7a40, sunI: 0.15, sky: 0x5d6490, ground: 0x201a1e, hemiI: 0.5, fog: 0x3a3550, near: 25, far: 170, lamps: 2.4 },
];
/** Where the day is at road time t: 0 midday, 1 golden, 2 dusk. */
const dayAt = (t: number): number => curve([[24, 0], [26.5, 0], [30.2, 1], [33.2, 1.25], [36.5, 2], [46, 2]], t)[0]!;

const mixHex = (THREE: typeof T, a: number, b: number, k: number, out: T.Color): T.Color => out.set(a).lerp(new THREE.Color(b), k);
/** The day's table with its first moment (the coast as the boat comes out of the culvert) changed: a look's own morning (look.ts
 * `coast`). Left out: the take's midday. */
export const coastDay = (first?: Partial<CoastLight>): readonly CoastLight[] => (first ? [{ ...DAY[0]!, ...first }, ...DAY.slice(1)] : DAY);
function lightAt(THREE: typeof T, d: number, DAY: readonly CoastLight[]): { at: (key: keyof CoastLight, out?: T.Color) => T.Color; n: (key: keyof CoastLight) => number; sun: T.Vector3 } {
  const i = Math.min(Math.floor(d), DAY.length - 2);
  const k = Math.min(Math.max(d - i, 0), 1);
  const a = DAY[i]!;
  const b = DAY[i + 1]!;
  return {
    at: (key, out = new THREE.Color()) => mixHex(THREE, a[key] as number, b[key] as number, k, out),
    n: (key) => (a[key] as number) + ((b[key] as number) - (a[key] as number)) * k,
    sun: new THREE.Vector3(...a.sun).normalize().lerp(new THREE.Vector3(...b.sun).normalize(), k).normalize(),
  };
}

/** The sky dome; its colours and glow follow the day. */
function sky(THREE: typeof T, day: readonly CoastLight[]): { mesh: T.Mesh; set(d: number): void } {
  const u = { uZ: { value: new THREE.Color() }, uH: { value: new THREE.Color() }, uG: { value: new THREE.Color() }, uD: { value: new THREE.Vector3(0, 1, 0) } };
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: u,
    vertexShader: "varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader:
      "uniform vec3 uZ; uniform vec3 uH; uniform vec3 uG; uniform vec3 uD; varying vec3 vD; void main(){ float y = max(vD.y, 0.0); vec3 c = mix(uH, uZ, pow(y, 0.45)); float s = max(dot(vD, uD), 0.0); c += uG * (pow(s, 6.0) * 0.5 + pow(s, 40.0)) * smoothstep(-0.2, 0.05, vD.y + 0.1); gl_FragColor = vec4(c, 1.0); }",
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(118, 32, 16), m);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  return {
    mesh,
    set(d) {
      const L = lightAt(THREE, d, day);
      L.at("zen", u.uZ.value);
      L.at("hor", u.uH.value);
      L.at("glow", u.uG.value);
      u.uD.value.copy(L.sun);
    },
  };
}

/** The coast's light on its water at day d (coded.ts WaterLight): the dome's colours, the sun, the sky's light (the hemisphere's sky
 * times its intensity, and the environment's horizon times its intensity), all over pi as three.js's diffuse takes them. */
export function waterLight(THREE: typeof T, d: number, envI: number, out: WaterLight, day: readonly CoastLight[] = DAY): WaterLight {
  const L = lightAt(THREE, d, day);
  L.at("zen", out.skyZ);
  L.at("hor", out.skyH);
  L.at("glow", out.skyG);
  out.sun.copy(L.sun);
  L.at("sunCol", out.sunC).multiplyScalar(L.n("sunI"));
  L.at("sky", out.amb).multiplyScalar(L.n("hemiI")).add(L.at("hor").multiplyScalar(envI)).multiplyScalar(1 / Math.PI);
  out.envI = envI;
  return out;
}
export function newWaterLight(THREE: typeof T): WaterLight {
  const black = (): T.Color => new THREE.Color(0, 0, 0);
  return { skyZ: black(), skyH: black(), skyG: black(), sun: new THREE.Vector3(0, 1, 0), sunC: black(), amb: black(), envI: 1 };
}

/** The ground's height: banks either side of the stream, a beach that runs down under the sea. */
export function ground(x: number, z: number): number {
  const off = Math.abs(x - LANE_X);
  const bank = Math.min(Math.max((off - 2.0) / 2.0, 0), 1);
  const b = bank * bank * (3 - 2 * bank);
  let h = -10.85 + b * (1.25 + 0.5 * Math.sin(x * 0.21 + 1) * Math.sin(z * 0.17) * Math.min(off / 10, 1));
  const shore = Math.min(Math.max((-70 - z) / 9, 0), 1);
  const s = shore * shore * (3 - 2 * shore);
  return h + (-10.5 - 0.12 * Math.max(-74 - z, 0) - h) * s;
}

/** From here the camera has passed the brook's mouth and looks back at it only from the sea: the brook is its own held water again. */
export const BROOK_HELD = 31.8;

/** The code coast's own parts, for the kit coast (kitcoast.ts) to stand in for: the ground, the bank's stone face and the box on it,
 * the trees, everything of the cottage and its quay (not its porch lamp or the gap under the door), and the panes' glass (its glow is
 * the day's evening light in the windows). And, for the kit coast's light under its look: the sea, the sky's dome and the sun's disc,
 * the brook's water and its held water (held from BROOK_HELD on). */
export type CoastParts = { ground: T.Mesh; bankFace: T.Mesh; bankTop: T.Mesh; trees: T.InstancedMesh; house: T.Object3D[]; glass: T.MeshStandardMaterial; sea: T.Mesh; dome: T.Mesh; sunDisc: T.Mesh; brook: T.Mesh; held: T.Mesh };
export type Coast = { s: Set3; gap: T.Mesh; parts: CoastParts; at(t: number, time: number): void; envs(r: T.WebGLRenderer): void };

/** day: the day's table (coastDay); left out, the take's own. real: `?look=real` (its water and sky are realcoast.ts's). */
export function makeCoast(THREE: typeof T, pics: Pictures, day: readonly CoastLight[] = DAY, real = false): Coast {
  const s = new Set3(THREE, 0xb8d2e6, [0xbfdcff, 0x3e5a2c, 1.1], undefined, pics.paper, real);
  s.camera.far = 140;
  const fog = new THREE.Fog(0xb8d2e6, 25, 220);
  s.scene.fog = fog;
  const dome = sky(THREE, day);
  s.scene.add(dome.mesh);
  const hemi = s.scene.children.find((o) => (o as T.HemisphereLight).isHemisphereLight) as T.HemisphereLight;
  const add = (geo: T.BufferGeometry, mat: T.Material, cast = true): T.Mesh => {
    const o = new THREE.Mesh(geo, mat);
    o.castShadow = cast;
    o.receiveShadow = true;
    s.scene.add(o);
    return o;
  };
  const box = (a: V, b: V, mat: T.Material): T.Mesh => {
    const o = add(new THREE.BoxGeometry(b[0] - a[0], b[1] - a[1], b[2] - a[2]), mat);
    o.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    return o;
  };

  // The ground: one height field from the stream bank to under the sea.
  const g = new THREE.PlaneGeometry(90, 70, 180, 140).rotateX(-Math.PI / 2);
  g.translate(LANE_X + 5, 0, -76);
  const gp = g.getAttribute("position") as T.BufferAttribute;
  for (let i = 0; i < gp.count; i++) gp.setY(i, ground(gp.getX(i), gp.getZ(i)));
  g.computeVertexNormals();
  const groundMesh = add(g, pics.of("Meadow"), false);

  // The bank the pipe comes out of: a stone face only (nothing behind its plane, so the town's view through the pipe meets nothing of ours).
  const face = new THREE.Shape();
  face.moveTo(-3.2, -1.0).lineTo(3.2, -1.0).lineTo(3.2, 0.75).lineTo(-3.2, 0.75).closePath();
  const hole = new THREE.Path();
  hole.absarc(0, 0, PIPE_R + 0.02, 0, Math.PI * 2, true);
  face.holes.push(hole);
  const bankFace = add(new THREE.ShapeGeometry(face, 40).rotateY(Math.PI), pics.of("Stone"));
  bankFace.position.set(OUTLET[0], OUTLET[1], OUTLET[2]);
  const bankTop = box([OUTLET[0] - 3.4, OUTLET[1] + 0.75, OUTLET[2]], [OUTLET[0] + 3.4, OUTLET[1] + 0.85, OUTLET[2] + 0.4], pics.of("Stone"));

  // The stream: the water out of the pipe, the same water as the town's (water.ts), from the outlet to past the sea's
  // edge. Its far end takes the sea's swell and colour, runs out over the sea and fades there, so no seam shows where the two meet.
  const brook = pics.of("BrookWater");
  const bu = brook.userData["u"] as CodeUniforms;
  const bw = brook.userData["water"] as WaterUniforms;
  brook.transparent = true;
  const strip = brookStrip();
  const bg = new THREE.BufferGeometry();
  bg.setAttribute("position", new THREE.BufferAttribute(strip.pos, 3));
  bg.setIndex(gridIndex(strip.across, strip.rows));
  bg.computeVertexNormals();
  const water = add(bg, brook, false);
  water.receiveShadow = false;
  water.frustumCulled = false;
  // Seen from the sea (after BROOK_HELD) the brook is its own held water still.
  const held = pics.of("BrookWaterHeld");
  const hu = held.userData["u"] as CodeUniforms;
  hu.uFlow.value.set(0, -2.6);
  const heldWater = add(new THREE.PlaneGeometry(5.4, 33.4).rotateX(-Math.PI / 2), held, false);
  heldWater.position.set(LANE_X, SEA_Y, OUTLET[2] - 16.7);

  // The sea, its swells moved in the vertex shader (coded.ts WAVES).
  const sea = pics.of("Sea");
  const su = sea.userData["u"] as CodeUniforms;
  const seaGeo = new THREE.PlaneGeometry(400, 400, 400, 400).rotateX(-Math.PI / 2);
  seaGeo.translate(2, 0, -74 - 200);
  const seaMesh = add(seaGeo, sea, false);
  seaMesh.position.y = SEA_Y;
  seaMesh.frustumCulled = false;

  // Trees along the banks: one instanced draw, bark and leaves.
  const parts: Part[] = [];
  parts.push({ geo: new THREE.CylinderGeometry(0.22, 0.38, 9, 8).translate(0, 4.5, 0), slot: 0 });
  for (const [x, y, z, r] of [[0, 10, 0, 4.2], [2.2, 8.6, 1, 3.1], [-2, 8.8, -0.8, 3.2], [0.6, 12.6, -0.4, 2.8], [-0.8, 7.6, 2.2, 2.6]] as const)
    parts.push({ geo: new THREE.IcosahedronGeometry(r, 2).translate(x, y, z), slot: 1 });
  const treeGeo = join(THREE, parts, 2);
  const N = 64;
  const trees = new THREE.InstancedMesh(treeGeo, [pics.of("Bark"), pics.of("Leaves")], N);
  let seed = 11;
  const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < N; i++) {
    const side = i % 2 ? 1 : -1;
    const x = LANE_X + side * (8.5 + rnd() * 16);
    const z = -44 - rnd() * 26;
    const k = 0.9 + rnd() * 0.7;
    m4.compose(new THREE.Vector3(x, ground(x, z) - 0.3, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rnd() * 6.3, 0)), new THREE.Vector3(k, k * (0.9 + rnd() * 0.3), k));
    trees.setMatrixAt(i, m4);
  }
  trees.castShadow = trees.receiveShadow = true;
  trees.frustumCulled = false;
  s.scene.add(trees);

  // The cottage on its quay, its front to the sea. Life size: the door is 0.9 m by 2 m.
  const houseFrom = s.scene.children.length;
  const stone = pics.of("Stone");
  box([HOUSE.x0 - 0.6, -12.5, HOUSE.z0 - 2.1], [HOUSE.x1 + 0.6, SILL, HOUSE.z1 + 0.4], stone);
  const wallMat = pics.of("CottageWall");
  const T_ = 0.4;
  const front = new THREE.Shape();
  front.moveTo(HOUSE.x0, 0).lineTo(HOUSE.x1, 0).lineTo(HOUSE.x1, HOUSE.eaves).lineTo(HOUSE.x0, HOUSE.eaves).closePath();
  const door = new THREE.Path();
  door.moveTo(DOOR.x - DOOR.w / 2, 0).lineTo(DOOR.x - DOOR.w / 2, DOOR.h).lineTo(DOOR.x + DOOR.w / 2, DOOR.h).lineTo(DOOR.x + DOOR.w / 2, 0).closePath();
  front.holes.push(door);
  // The first window stands clear of the door and its frame (at x 2.4 its hole overlapped the door's, which broke the wall's
  // triangles, and bits of wall showed across the door).
  const WIN = [[1.6, 2.2], [9.6, 2.2], [12.4, 2.2]] as const;
  for (const [x, y] of WIN) {
    const w = new THREE.Path();
    w.moveTo(x, y).lineTo(x, y + 2.6).lineTo(x + 1.8, y + 2.6).lineTo(x + 1.8, y).closePath();
    front.holes.push(w);
  }
  const fw = add(new THREE.ExtrudeGeometry(front, { depth: T_, bevelEnabled: false }), wallMat);
  fw.position.set(0, SILL, HOUSE.z0);
  box([HOUSE.x0, SILL, HOUSE.z1 - T_], [HOUSE.x1, SILL + HOUSE.eaves, HOUSE.z1], wallMat);
  for (const x of [HOUSE.x0, HOUSE.x1 - T_]) box([x, SILL, HOUSE.z0], [x + T_, SILL + HOUSE.eaves, HOUSE.z1], wallMat);
  const half = (HOUSE.x1 - HOUSE.x0) / 2;
  const roof = gable(THREE, half, 4.2, HOUSE.z1 - HOUSE.z0, 0.5, 0.25);
  const slate = pics.of("CottageSlate");
  for (const geo of roof.slate) add(geo, slate).position.set(HOUSE.x0 + half, SILL + HOUSE.eaves, (HOUSE.z0 + HOUSE.z1) / 2);
  for (const geo of roof.wall) add(geo, wallMat).position.set(HOUSE.x0 + half, SILL + HOUSE.eaves, (HOUSE.z0 + HOUSE.z1) / 2);
  box([HOUSE.x1 - 3.2, SILL + HOUSE.eaves, HOUSE.z1 - 2.2], [HOUSE.x1 - 2.0, SILL + HOUSE.eaves + 5.4, HOUSE.z1 - 1.0], wallMat);
  // The panes glow as the day goes; the rooms are dark at midday.
  const glass = new THREE.MeshStandardMaterial({ color: 0x0b1018, roughness: 0.08, emissive: 0xffa458, emissiveIntensity: 0 });
  const paint = pics.of("DoorPaint");
  for (const [x, y] of WIN) {
    add(new THREE.PlaneGeometry(1.8, 2.6), glass, false).position.set(x + 0.9, SILL + y + 1.3, HOUSE.z0 + 0.15);
    box([x + 0.85, SILL + y, HOUSE.z0 + 0.1], [x + 0.95, SILL + y + 2.6, HOUSE.z0 + 0.18], paint);
    box([x, SILL + y + 1.25, HOUSE.z0 + 0.1], [x + 1.8, SILL + y + 1.35, HOUSE.z0 + 0.18], paint);
    box([x - 0.15, SILL + y - 0.2, HOUSE.z0 - 0.15], [x + 1.95, SILL + y, HOUSE.z0 + 0.2], stone);
  }
  // The door, flush with the wall's face, with its gap above the sill; its frame.
  box([DOOR.x - DOOR.w / 2, SILL + DOOR.gap, DOOR.z], [DOOR.x + DOOR.w / 2, SILL + DOOR.h, DOOR.z + 0.12], paint);
  for (const dx of [-1, 1]) box([DOOR.x + dx * (DOOR.w / 2) - 0.12, SILL, DOOR.z - 0.08], [DOOR.x + dx * (DOOR.w / 2) + 0.12, SILL + DOOR.h + 0.15, DOOR.z + 0.02], paint);
  box([DOOR.x - DOOR.w / 2 - 0.12, SILL + DOOR.h, DOOR.z - 0.08], [DOOR.x + DOOR.w / 2 + 0.12, SILL + DOOR.h + 0.2, DOOR.z + 0.02], paint);
  const knob = add(new THREE.SphereGeometry(0.09, 16, 12), pics.of("Brass"));
  knob.position.set(DOOR.x + DOOR.w / 2 - 0.3, SILL + 2.2, DOOR.z - 0.08);
  const house = s.scene.children.slice(houseFrom);
  // Light from a lamp by the door (off picture), lit at dusk.
  const porch = new THREE.PointLight(0xffb070, 0, 14, 2);
  porch.position.set(DOOR.x + DOOR.w / 2 + 0.6, SILL + 4.0, DOOR.z - 0.6);
  s.scene.add(porch);
  // `?look=real`: the lamp in the room beyond, raking out through the gap low over the step. It casts no shadow: the door stands over it.
  const wedge = real ? new THREE.SpotLight(0xffa050, 0, 0, 0.62, 0.8, 2) : null;
  if (wedge) {
    wedge.position.set(DOOR.x + 0.25, SILL + 0.34, DOOR.z + 1.5);
    wedge.target.position.set(DOOR.x, SILL - 0.12, DOOR.z - 1.2);
    s.scene.add(wedge, wedge.target);
  }

  // The gap under the door. It writes nothing but alpha 0, so the room behind it shows through.
  const hide = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, blending: THREE.NoBlending, fog: false, depthWrite: true });
  const gap = new THREE.Mesh(new THREE.PlaneGeometry(DOOR.w, DOOR.gap).rotateY(Math.PI), hide);
  gap.position.set(DOOR.x, SILL + DOOR.gap / 2, DOOR.z);
  gap.renderOrder = 10;
  s.scene.add(gap);

  // The sun: a disc above white, and the light that casts the trees' and the cottage's shadows.
  const sunMat = new THREE.MeshBasicMaterial({ fog: false });
  const sunDisc = new THREE.Mesh(new THREE.SphereGeometry(3.2, 24, 16), sunMat);
  s.scene.add(sunDisc);
  const sun = new THREE.DirectionalLight(0xffffff, 2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const SHADOW_HALF = 18; // the shadow box's half width (it was 22): smaller is finer
  Object.assign(sun.shadow.camera, { left: -SHADOW_HALF, right: SHADOW_HALF, top: SHADOW_HALF, bottom: -SHADOW_HALF, near: 1, far: 140 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.001;
  sun.shadow.normalBias = 0.12;
  sun.shadow.radius = 3;
  s.scene.add(sun, sun.target);

  // The sky's light for shiny things, made once for five moments of the day (a new one each frame costs too much).
  let envs: T.Texture[] = [];
  const ahead = new THREE.Vector3();
  const lx = new THREE.Vector3();
  const ly = new THREE.Vector3();
  const tmp = new THREE.Color();
  const wl = newWaterLight(THREE);
  return {
    s,
    gap,
    parts: { ground: groundMesh, bankFace, bankTop, trees, house, glass, sea: seaMesh, dome: dome.mesh, sunDisc, brook: water, held: heldWater },
    envs(r) {
      const pm = new THREE.PMREMGenerator(r);
      envs = [0, 0.5, 1, 1.5, 2].map((d) => {
        const sc = new THREE.Scene();
        const dm = sky(THREE, day);
        dm.set(d);
        sc.add(dm.mesh);
        return pm.fromScene(sc, 0.02).texture;
      });
      pm.dispose();
    },
    at(t, time) {
      const d = dayAt(t);
      const L = lightAt(THREE, d, day);
      dome.set(d);
      L.at("fog", fog.color);
      (s.scene.background as T.Color).copy(fog.color);
      fog.near = L.n("near");
      fog.far = L.n("far");
      L.at("sky", hemi.color);
      L.at("ground", hemi.groundColor);
      hemi.intensity = L.n("hemiI");
      L.at("sunCol", sun.color);
      sun.intensity = L.n("sunI");
      const lamps = L.n("lamps");
      glass.emissiveIntensity = lamps;
      porch.intensity = (real ? 0.5 : 6) * lamps;
      if (wedge) wedge.intensity = 5 * lamps;
      sunDisc.position.copy(L.sun).multiplyScalar(105).add(s.camera.position);
      sunMat.color.copy(L.at("sunCol", tmp)).multiplyScalar(6 * Math.min(L.n("sunI"), 2.5));
      sunDisc.visible = L.sun.y > -0.06;
      if (envs.length) {
        s.scene.environment = envs[Math.round(d * 2)]!;
        s.scene.environmentIntensity = 0.4 + 0.6 * Math.max(0, 1 - Math.abs(d - 1));
      }
      // The shadow box follows the camera in whole steps of one shadow pixel, so shadow edges stay put as it moves (sliding
      // smoothly, they crawled across the cottage door).
      s.camera.getWorldDirection(ahead);
      ahead.multiplyScalar(12).add(s.camera.position);
      const toSun = L.sun.y > 0.03 ? L.sun : new THREE.Vector3(L.sun.x, 0.03, L.sun.z).normalize();
      lx.set(0, 1, 0).cross(toSun).normalize();
      ly.copy(toSun).cross(lx);
      const step = (2 * SHADOW_HALF) / sun.shadow.mapSize.x;
      const snap = (v: number): number => Math.round(v / step) * step;
      const [px, py, pz] = [snap(ahead.dot(lx)), snap(ahead.dot(ly)), ahead.dot(toSun)];
      ahead.copy(lx).multiplyScalar(px).addScaledVector(ly, py).addScaledVector(toSun, pz);
      sun.target.position.copy(ahead);
      sun.position.copy(ahead).addScaledVector(toSun, 60);
      for (const u of [bu, su, hu]) u.uTime.value = time;
      water.visible = !real && t < BROOK_HELD;
      heldWater.visible = !real && !water.visible;
      waterLight(THREE, d, s.scene.environmentIntensity, wl, day);
      setWaterLight(brook, wl);
      const lb = lateLetter(t).p;
      aimWater(bw, t, seaHeight(lb[0], lb[2], time) * boatSwell(t, lb[2]));
    },
  };
}

/** The letter on the swells: lift it to the sea's surface at its place, and tip it with the water. */
export function onSwell(p: T.Vector3, q: T.Quaternion, time: number, k: number, THREE: typeof T): void {
  if (k <= 0) return;
  const h = seaHeight(p.x, p.z, time);
  const e = 0.25;
  const dx = (seaHeight(p.x + e, p.z, time) - seaHeight(p.x - e, p.z, time)) / (2 * e);
  const dz = (seaHeight(p.x, p.z + e, time) - seaHeight(p.x, p.z - e, time)) / (2 * e);
  p.y += h * k;
  const tip = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-dx * k, 1, -dz * k).normalize());
  q.premultiply(tip);
}
