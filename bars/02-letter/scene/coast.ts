// The coast, for changes D to F: its sky, its light over the day, the plain water of `kit-sun` (`real` has realcoast.ts's), and the gap under the
// cottage's door. What stands there (the banks, the trees, the quay, the cottage and the ground) is the kit's (kitcoast.ts). Every number is by eye.
// The pipe comes out in a stream bank in the morning. The stream runs between grass banks and trees to a beach and the open sea.
// The light moves on while the camera does: midday, then a golden sunset over the sea, then dusk at the cottage on the quay.
// The cottage's door has a gap under it. The gap is an opening: the coast draws alpha 0 there, so the room behind shows through (change G).
import type * as T from "three";
import type { Pictures } from "./surfaces.js";
import { seaHeight, setWaterLight, type CodeUniforms, type WaterLight, type WaterUniforms } from "./coded.js";
import { aimWater, boatSwell, brookStrip, gridIndex } from "./water.js";
import { Set3 } from "./set.js";
import { DOOR, LANE_X, OUTLET, SEA_Y, SILL, curve, lateLetter, type V } from "./route.js";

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
/** The realistic look cuts from the brook's gold morning straight to the sea's sunset. */
const SUNSET = 30.2;
const dayAt = (t: number, real: boolean): number => (real && t < SUNSET ? 0.3 * Math.max(0, (t - 27.1) / 3.1) : dayRoad(t));
const dayRoad = (t: number): number => curve([[24, 0], [26.5, 0], [30.2, 1], [33.2, 1.25], [36.5, 2], [46, 2]], t)[0]!;

const mixHex = (THREE: typeof T, a: number, b: number, k: number, out: T.Color): T.Color => out.set(a).lerp(new THREE.Color(b), k);
/** The day's table with its first moment (the coast as the boat comes out of the culvert) changed to a look's own morning (look.ts `coast`). */
export const coastDay = (first: Partial<CoastLight>): readonly CoastLight[] => [{ ...DAY[0]!, ...first }, ...DAY.slice(1)];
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
export function waterLight(THREE: typeof T, d: number, envI: number, out: WaterLight, day: readonly CoastLight[]): WaterLight {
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

/** What the kit coast (kitcoast.ts) works on: the sky's dome, the sun's disc, how bright the evening's lamps are now (its panes' glow), and
 * `kit-sun`'s water: the sea, the brook, and the brook as it is held from BROOK_HELD on. `real` has a water of its own, so none here. */
export type CoastParts = { dome: T.Mesh; sunDisc: T.Mesh; lamps: { value: number }; water: { sea: T.Mesh; brook: T.Mesh; held: T.Mesh } | null };
export type Coast = { s: Set3; gap: T.Mesh; parts: CoastParts; at(t: number, time: number): void; envs(r: T.WebGLRenderer): void };

/** The plain water of `kit-sun`: the brook out of the pipe and the sea it runs into, on the take's clock. */
function plainWater(THREE: typeof T, s: Set3, pics: Pictures, day: readonly CoastLight[]): { meshes: NonNullable<CoastParts["water"]>; at(t: number, time: number, d: number): void } {
  const add = (geo: T.BufferGeometry, mat: T.Material): T.Mesh => {
    const o = new THREE.Mesh(geo, mat);
    o.receiveShadow = true;
    s.scene.add(o);
    return o;
  };
  // The stream: the water out of the pipe, the same water as the town's (water.ts), from the outlet to past the sea's
  // edge. Its far end takes the sea's swell and colour, runs out over the sea and fades there, so no seam shows where the two meet.
  const mat = pics.of("BrookWater");
  const bu = mat.userData["u"] as CodeUniforms;
  const bw = mat.userData["water"] as WaterUniforms;
  mat.transparent = true;
  const strip = brookStrip();
  const bg = new THREE.BufferGeometry();
  bg.setAttribute("position", new THREE.BufferAttribute(strip.pos, 3));
  bg.setIndex(gridIndex(strip.across, strip.rows));
  bg.computeVertexNormals();
  const brook = add(bg, mat);
  brook.receiveShadow = false;
  brook.frustumCulled = false;
  // Seen from the sea (after BROOK_HELD) the brook is its own held water still.
  const still = pics.of("BrookWaterHeld");
  const hu = still.userData["u"] as CodeUniforms;
  hu.uFlow.value.set(0, -2.6);
  const held = add(new THREE.PlaneGeometry(5.4, 33.4).rotateX(-Math.PI / 2), still);
  held.position.set(LANE_X, SEA_Y, OUTLET[2] - 16.7);
  // The sea, its swells moved in the vertex shader (coded.ts WAVES).
  const seaMat = pics.of("Sea");
  const su = seaMat.userData["u"] as CodeUniforms;
  const seaGeo = new THREE.PlaneGeometry(400, 400, 400, 400).rotateX(-Math.PI / 2);
  seaGeo.translate(2, 0, -74 - 200);
  const sea = add(seaGeo, seaMat);
  sea.position.y = SEA_Y;
  sea.frustumCulled = false;
  const wl = newWaterLight(THREE);
  return {
    meshes: { sea, brook, held },
    at(t, time, d) {
      for (const u of [bu, su, hu]) u.uTime.value = time;
      brook.visible = t < BROOK_HELD;
      held.visible = !brook.visible;
      setWaterLight(mat, waterLight(THREE, d, s.scene.environmentIntensity, wl, day));
      const lb = lateLetter(t).p;
      aimWater(bw, t, seaHeight(lb[0], lb[2], time) * boatSwell(t, lb[2]), false);
    },
  };
}

/** day: the day's table (coastDay, or realcoast.ts REAL_DAY). real: `?look=real` (its water and sky are realcoast.ts's). */
export function makeCoast(THREE: typeof T, pics: Pictures, day: readonly CoastLight[], real: boolean): Coast {
  const s = new Set3(THREE, 0xb8d2e6, [0xbfdcff, 0x3e5a2c, 1.1], pics.paper, real);
  s.camera.far = 140;
  const fog = new THREE.Fog(0xb8d2e6, 25, 220);
  s.scene.fog = fog;
  const dome = sky(THREE, day);
  s.scene.add(dome.mesh);
  const hemi = s.scene.children.find((o) => (o as T.HemisphereLight).isHemisphereLight) as T.HemisphereLight;
  const water = real ? null : plainWater(THREE, s, pics, day);
  const lamps = { value: 0 };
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
  return {
    s,
    gap,
    parts: { dome: dome.mesh, sunDisc, lamps, water: water && water.meshes },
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
      const d = dayAt(t, real);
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
      lamps.value = L.n("lamps");
      porch.intensity = (real ? 0.5 : 6) * lamps.value;
      if (wedge) wedge.intensity = 5 * lamps.value;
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
      water?.at(t, time, d);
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
