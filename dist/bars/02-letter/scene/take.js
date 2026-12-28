import { ease } from "./paper.js";
import { FOV, Set3 } from "./set.js";
import { DAWN_ZENITH, moonMaterial, setYardFeet } from "./coded.js";
import { HOUSE_TYPES, LANDING, LANDING_AT, LANDING_CHIMNEY, LANDING_ROOF, STREET_LEVEL, buildHouse, groundFeet, houseMatrix, landingDressing, landingFoot, landingHouse, landingSkews, laneFronts, townLayout } from "./houses.js";
import { ROOF_DAWN, ROOF_NIGHT, TOWN_DAWN, TOWN_NIGHT } from "./surfaces.js";
import { DESK, DOOR, END_Z, LANE_X, LATE_CAM, OUTLET, PIPE_R, SILL, SLIDE, WATER_Y, lateCamera, lateLetter } from "./route.js";
import { SINK, aimReal, boatOnWater, boatSwell, realAfloat, waterLevel } from "./water.js";
import { KIT_BARREL_BACK, KIT_BODIES, KIT_HOUSES, KIT_NEAR_Z, kitBodyGeometry, kitGroundUVs, makeKitLane } from "./kitlane.js";
import { BROOK_HELD, coastDay, makeCoast, newWaterLight, onSwell, waterLight } from "./coast.js";
import { makeRoom2 } from "./room2.js";
import { cloth, curtainGeometry, things, wall, wood } from "./roomkit.js";
import { makeStreet } from "./street.js";
import { makeLife } from "./life.js";
import { buildTown } from "./oldtown.js";
import { townSkin } from "./oldtown-look.js";
import { makeRoofProps, roofPlan } from "./props.js";
import { chimney } from "./shapes.js";
import { makeKitCoast } from "./kitcoast.js";
import { keepShadows, matchFormat } from "./coastlook.js";
import { REAL_DAY, fadePipeWater, onRealSwell, realSwellShare } from "./realcoast.js";
import { LOOKS, REAL_FALL, REAL_NIGHT, REAL_SUN, REAL_TOWN, applyLook, lookUniforms, softRain } from "./look.js";
import { lookGrade, makeTakeLens, screen, shotLens } from "./lensplan.js";
import { LAMP_Y, lampMap } from "./night.js";
import { realSky } from "./sky.js";
import { STORM, rainAt, stormAt, stormDrops } from "./storm.js";
import { DAWN_LIT } from "./oldtown-look.js";
import { aimCamera } from "../../../src/index.js";
import { DAYBREAK, latePlace, makeCrew } from "./crew.js";
export const TAKE = 46;
/** Seconds: from here the first room is far behind the camera. The realistic look has cut to a camera outside by then. */
const roomLeft = (real) => (real ? 5.6 : 7);
const mix = (a, b, k) => a + (b - a) * k;
const clamp = (x, a, b) => Math.min(Math.max(x, a), b);
const ROOF = LANDING_ROOF;
// The plane's road, seconds and metres. It is one curve from the desk to the wet roof.
const ROAD = [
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
export function road(t) {
    const n = ROAD.length;
    const x = clamp(t, ROAD[0][0], ROAD[n - 1][0]);
    let i = 0;
    while (i < n - 2 && x > ROAD[i + 1][0])
        i++;
    const a = ROAD[i];
    const b = ROAD[i + 1];
    const h = b[0] - a[0];
    const u = (x - a[0]) / h;
    const slope = (k, c) => {
        if (k <= 1 || k >= n - 2)
            return 0;
        return (ROAD[k + 1][c] - ROAD[k - 1][c]) / (ROAD[k + 1][0] - ROAD[k - 1][0]);
    };
    const at = (c) => {
        const u2 = u * u;
        const u3 = u2 * u;
        return (2 * u3 - 3 * u2 + 1) * a[c] + (u3 - 2 * u2 + u) * h * slope(i, c) + (-2 * u3 + 3 * u2) * b[c] + (u3 - u2) * h * slope(i + 1, c);
    };
    return [at(1), at(2), at(3)];
}
// `swap`: the spine has left the picture, so all of it is dawn.
const PASS = { from: 8.35, to: 9.45, swap: 9.26 };
/** When the picture goes from night to day: at a cut (`real`), or under the plane's wing. */
const nightEnds = (real) => (real ? [DAYBREAK - 1e-6, DAYBREAK - 1e-6] : [PASS.from, PASS.swap]);
const IN_LANE = 18.5; // from here the camera is down in the lane, below the end wall's top
/** Where the letter is at t, without its tremble: what the camera crew follows (crew.ts). */
const letterAt = (t) => {
    const a = road(t);
    if (t <= SLIDE)
        return a;
    const b = latePlace(t);
    const k = ease(t, SLIDE, SLIDE + 0.5);
    return [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];
};
let crew = null;
/** The camera crew's shots, made when first asked for. */
export const theCrew = () => (crew ??= makeCrew(letterAt, realScale));
shotLens.of = (t) => theCrew().at(t);
/** Puts the camera and the letter where they are at time t. Every scene calls it, so they all agree. Exported for the houses' and street life's tests. */
export function pose(s, t, now = t) {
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
    let eye = [mix(0.3 - drift, c[0], w), mix(1.15 - drift * 0.6, c[1] + mix(0.1, 0.24, ease(t, 5, 6.5)) + 0.25 * land, w), mix(2.15 - drift * 1.6, c[2] + mix(0.75, 0.95, land), w)];
    let look = [mix(0.16, la[0], w), mix(0.36, la[1] + 0.06, w), mix(-0.4, la[2] - 0.7 * (1 - land), w)];
    // After the roof the camera follows its own keys (route.ts); it takes them over in flight, so it never stops.
    if (t > LATE_CAM) {
        const k = ease(t, LATE_CAM, LATE_CAM + 1);
        const late = lateCamera(t);
        eye = eye.map((v, j) => mix(v, late.eye[j], k));
        look = look.map((v, j) => mix(v, late.look[j], k));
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
    if (k > 0 && !s.real) {
        const u = clamp((t - PASS.from) / (PASS.to - PASS.from), -0.5, 1.04);
        const near = s.seen([mix(-0.4, 0.38, u), 0.02 - 0.06 * u, mix(-0.5, -0.44, u)], [1.15 - 0.15 * u, mix(0.45, -0.35, u), mix(0.35, -0.3, u)], 0.5);
        a = s.mixPose(a, near, k);
    }
    let fold = { form: "plane", k: 1 };
    if (t < 2.5)
        fold = { form: "plane", k: clamp((t - 0.35) / 1.95, 0, 1) };
    else if (t > 9.6)
        fold = { form: "plane", k: 1 - 0.1 * ease(t, 10, 13.5) };
    let light = 1;
    if (t > SLIDE) {
        const late = lateLetter(t, s.real);
        a = s.mixPose(a, s.world(late.p, late.r, 0.5), ease(t, SLIDE, SLIDE + 0.5));
        fold = late.fold;
        light = late.light;
    }
    // `?look=real` lights the sheet in the culvert itself (look.ts): the take's own dimming left it a black cut-out.
    s.letter.tint(new s.THREE.Color().setScalar(s.real ? 1 : light).getHex());
    if (s.real) {
        // The same picture of the letter, but the letter is k times its size and the camera k times as far from it: the town round it grows.
        const k = realScale(t);
        s.camera.position.sub(a.p).multiplyScalar(k);
        // Afloat it sits in the water by its own draught (water.ts realAfloat); the camera keeps its place over it.
        const w = realAfloat(t, a.p.x, a.p.y, a.p.z, k);
        a = { ...a, p: a.p.clone().setY(w.y), s: a.s * k };
        s.camera.position.add(a.p);
        // Where the culvert's water steps down the boat goes first: the camera behind it stays clear of the water it is still over.
        if (t > 21 && s.camera.position.z > OUTLET[2]) {
            const clear = (s.camera.position.y - waterLevel(s.camera.position.z) - 0.05) / 0.018;
            s.camera.position.y += 0.018 * Math.log(1 + Math.exp(-clear)) * ease(t, 21, 22);
        }
        s.camera.updateMatrixWorld();
        fold = realBend(t, fold);
        // On the wet slates the folded sheet has begun to fall open; on the water it opens flat, all of it together.
        if (fold.form === "plane" && t > 13)
            fold = { form: "plane", k: 0.9, open: Math.max((0.16 * ease(t, 13, 13.7) + 0.26 * ease(t, 14.6, 15.4)) * (1 - 0.4 * ease(t, 15.9, 16.6)), ease(t, 17.45, 18.55)) };
        const limp = ease(t, 17.8, 18.6) * (1 - ease(t, 35.9, 36.6));
        if (limp > 0)
            fold = { ...fold, bend: { cup: 0, turn: 0, wave: 0, ...fold.bend, limp } };
        // Inside, look.ts lights the sheet; only out past the arch, in its shade, is it dimmed till it reaches the sun.
        if (a.p.z < OUTLET[2])
            s.letter.tint(new s.THREE.Color().setScalar(mix(0.42, 1, ease(OUTLET[2] - a.p.z, 0, 2))).getHex());
        if (s.letter.u) {
            s.letter.u.uPpK.value.z = 0.0008 * k;
            // The sun through the paper, out on the coast; and in the culvert the day at its end, which goes on lighting it till it is in the sun.
            s.letter.u.uPpK.value.w = 3 * ease(t, 26, 28.5) * (1 - ease(t, 34.5, 36));
            s.letter.u.uPpOut.value.set(OUTLET[0], OUTLET[1] + 0.1, Math.min(OUTLET[2] - 0.35, a.p.z - 0.7), 1.6 * ease(t, 22.2, 23.6) * (1 - 0.4 * ease(t, 24.35, 24.6)) * (1 - ease(t, 24.9, 26.2)));
            s.letter.u.uPpOutC.value.setRGB(0.8, 0.93, 1);
            // At the cottage door: the lamp's light off the floor inside, low through the gap, and the evening behind it gone down.
            const gap = ease(t, 36, 36.8) * (1 - ease(t, 39, 40));
            if (gap > 0) {
                s.letter.u.uPpOut.value.set(DOOR.x + 0.1, SILL + 0.34, DOOR.z + 1.5, 1.5 * gap);
                s.letter.u.uPpOutC.value.setRGB(1, 0.42, 0.15);
                if (gap > 0.02)
                    s.letter.tint(new s.THREE.Color().setRGB(1 - 0.72 * gap, 1 - 0.8 * gap, 1 - 0.84 * gap).getHex());
            }
        }
        s.letter.u?.uPpWet.value.set(w.level, w.on > 0.02 ? 1 : 0, 0.028 * k * w.on + 1e-4, dampAt(t));
    }
    s.put(a, fold);
    // `?look=real`: it turns about, unseen, in the dark of the culvert, where a boat is the same both ways: so it lands on the second desk the
    // right way up to the reader.
    if (s.real && t > 23)
        s.letter.group.rotateY(Math.PI);
    if (s.real && fold.form !== "half") {
        // Open and afloat, a sheet lies on the water; the take's rock would dip a corner under it. A boat keeps a third of the rock.
        const g = s.letter.group;
        const flat = realAfloat(t, a.p.x, a.p.y, a.p.z, 1).on * (fold.form === "boat" ? 1 - 0.35 * fold.k : 1);
        const up = new s.THREE.Vector3(0, 1, 0).applyQuaternion(g.quaternion);
        const to = up.clone().lerp(new s.THREE.Vector3(0, 1, 0), 0.94 * flat).normalize();
        g.quaternion.premultiply(new s.THREE.Quaternion().setFromUnitVectors(up, to));
    }
    if (s.real)
        rest(s, t);
    // The crew: the shot of `now` films this moment, from its own camera (the one-move camera above is what some of them start from).
    if (s.real) {
        const e = s.camera;
        const f = new s.THREE.Vector3(0, 0, -1).applyQuaternion(e.quaternion).multiplyScalar(e.position.distanceTo(s.letter.group.position)).add(e.position);
        const roll = Math.asin(clamp(-new s.THREE.Vector3(1, 0, 0).applyQuaternion(e.quaternion).y / Math.max(Math.hypot(f.x - e.position.x, f.z - e.position.z) / f.distanceTo(e.position), 1e-3), -1, 1));
        aimCamera(e, { fov: FOV, ...theCrew().at(now).frame(t, { base: { eye: e.position.toArray(), look: f.toArray(), roll: -roll } }) });
    }
}
/** `?look=real`: the slates' top plane on the landing roof's lane side (oldtown.ts landing: LANDING.thick over the wall's line). */
const SLATES = (() => {
    const a = Math.atan2(LANDING.rise, LANDING.half);
    const [c, q] = [Math.cos(a), Math.sin(a)];
    const top = LANDING.thick - 0.001;
    return { n: [-q, c, 0], p: [LANDING_AT[0] - q * top, LANDING_AT[1] + LANDING.rise + c * top, LANDING_AT[2]], eave: LANDING_AT[0] - LANDING.half - LANDING.over };
})();
/** `?look=real`: what the letter lies on holds all of it: every place on the sheet is tested, and the letter is turned to lie along the
 * surface and lifted until none of it is under. Then its shade is laid there. */
function rest(s, t) {
    const L = s.letter;
    if (!L.points || !L.shade)
        return;
    const THREE = s.THREE;
    const g = L.group;
    const v = new THREE.Vector3();
    const pts = L.points();
    const k = g.scale.x;
    const lift = (under) => {
        g.updateMatrix();
        let up = 0;
        for (let i = 0; i < pts.length; i += 3)
            up = Math.max(up, under(v.fromArray(pts, i).applyMatrix4(g.matrix)));
        g.position.y += up;
    };
    let ground = null;
    if (t > 12.9 && t < 16.6) {
        const n = new THREE.Vector3(...SLATES.n);
        const lie = ease(t, 13, 13.7) * (1 - ease(t, 15.75, 16.2));
        // The crew films it from down the slope: it lands nose down, propped on its nose with its wings open to that camera, until it slides.
        const shown = ease(t, 12.6, 13.4) * (1 - ease(t, 14.5, 15.1));
        if (shown > 0) {
            g.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -0.95 * ease(t, 12.6, 13.4) * (1 - ease(t, 14.4, 14.9))));
            n.lerp(new THREE.Vector3(-0.8, 0.55, 0.24), shown).normalize();
        }
        const up = new THREE.Vector3(0, 1, 0).applyQuaternion(g.quaternion);
        // Not quite flat along it: it stands on its fold and one wing.
        g.quaternion.premultiply(new THREE.Quaternion().setFromUnitVectors(up, up.clone().lerp(n, 0.97 * lie).normalize()));
        g.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -0.2 * lie * (1 - shown)));
        // Past the eave there is nothing to lie on: the plane falls away steeply there, so what holds the sheet lets it go smoothly.
        lift((q) => (q.x > LANDING_AT[0] || Math.abs(q.z - LANDING_AT[2]) > LANDING.depth / 2 + LANDING.over ? 0 : SLATES.p[1] - ((q.x - SLATES.p[0]) * SLATES.n[0]) / SLATES.n[1] - 3 * Math.max(SLATES.eave - q.x, 0) - q.y));
        ground = { p: SLATES.p, n: SLATES.n, to: [-0.88, 0.42, 0.2], k: ease(t, 13, 13.5) * (1 - ease(g.position.x, SLATES.eave + 0.27, SLATES.eave + 0.12)) };
    }
    else if (t > 17.3 && t < 18.9) {
        // Down on the water: its fold may dip, no more.
        lift((q) => WATER_Y - 0.03 * k * (1 - ease(t, 17.9, 18.5)) + 0.002 * k - q.y);
    }
    else if (t < 3.4)
        ground = { p: [0, 0, 0], n: [0, 1, 0], to: [-0.3, 0.6, -0.1], k: 0.8 };
    else if (t > 36.2 && t < 41.2) {
        // On the doorstep and the floor none of the sheet is under the stone.
        let low = Infinity;
        g.updateMatrix();
        for (let i = 0; i < pts.length; i += 3)
            low = Math.min(low, v.fromArray(pts, i).applyMatrix4(g.matrix).y);
        const down = SILL + 0.004 - low;
        g.position.y += down * ease(t, 36.2, 36.5) * (down > 0 ? 1 : 1 - ease(t, 39.6, 40.3));
        ground = { p: [0, SILL, 0], n: [0, 1, 0], to: [0.1, 0.35, 1], k: ease(t, 36.2, 36.7) };
    }
    else if (t > 42)
        ground = { p: [0, DESK.top, 0], n: [0, 1, 0], to: [0.1, 0.8, 0.3], k: 0.8 };
    g.updateMatrix();
    L.shade(ground, pts, g.matrix, k);
}
/** `?look=real`: the letter's size as a share of the take's. In the take it is as wide as a third of a house, so the town reads as a model
 * set. It is life-size against each room (1) and shrinks once it is out of the window; it grows back on the way to the cottage door. */
export const REAL_K = 0.3;
export const realScale = (t) => mix(1, REAL_K, ease(t, 4.6, 7.2) * (1 - ease(t, 33.2, 35.6)));
/** `?look=real`: how the loose sheet bends. On its way down to the second desk it is a sheet in the air: it cups across the way it
 * swings, and eases flat as it lands. */
const realBend = (t, fold) => {
    const air = ease(t, 40.1, 40.7) * (1 - ease(t, 42.4, 43.1));
    if (air <= 0)
        return fold;
    return { ...fold, bend: { cup: air * (0.11 + 0.05 * Math.sin(t * 5.2)), turn: 0.35 + 0.5 * Math.sin(t * 2.1), wave: air * 0.018 * Math.sin(t * 7.3) } };
};
/** `?look=real`: how damp the whole sheet is: the rain wets it from 10 s, the brook's sun dries it, and it is dry on the desk. */
const dampAt = (t) => (0.55 + 0.25 * ease(t, 17.8, 18.8)) * ease(t, 9.6, 12) * (1 - 0.6 * ease(t, 25, 29)) * (1 - ease(t, 36, 38));
/** The letter's spine (its middle crease) on the screen, as two points in uv. */
function spine(THREE, s) {
    const m = s.letter.group;
    m.updateMatrixWorld(true);
    const a = new THREE.Vector3(0, 0, -0.647).applyMatrix4(m.matrixWorld).project(s.camera);
    const b = new THREE.Vector3(0, 0, 0.647).applyMatrix4(m.matrixWorld).project(s.camera);
    return [a.x * 0.5 + 0.5, a.y * 0.5 + 0.5, b.x * 0.5 + 0.5, b.y * 0.5 + 0.5];
}
// The letter is 0.5 wide here and 0.2159 m wide in life (US letter, 8.5 in), so a metre is this long.
const K = 0.5 / 0.2159;
const TOP = 0.75; // the desk's top, metres (study_build.py DESK_H)
const DESK_Z = -0.4;
const WALL_Z = -1.2;
const WIN_X = 0.36;
const OUTSIDE = WALL_Z - 0.1159 * K; // the wall's outer face (window_build.py WALL_T)
/** real: `?look=real`: the same room and models with worn wood, curtains, a used desk, and one clear pool of lamp light. */
function makeRoom(THREE, models, pics, real = false) {
    const s = new Set3(THREE, 0, real ? [0x3a4668, 0x3a2414, 0.2] : [0x5a6488, 0x3a2a1c, 0.42], pics.paper, real);
    s.scene.background = null;
    /** Puts a model in at `at` (units), filled from the slots. */
    const place = (from, at, turn = 0) => {
        const o = from.clone(true);
        o.position.set(...at);
        o.rotation.y = turn;
        o.scale.setScalar(K);
        o.traverse((n) => {
            const m = n;
            if (!m.isMesh || Array.isArray(m.material))
                return;
            const name = m.material.name;
            if (name !== "BulbGlass" && name !== "ShadeInside")
                m.material = pics.of(name);
            m.castShadow = name !== "Glass";
            m.receiveShadow = true;
            // The wall's outer face casts too: with the inner face alone, moonlight leaked onto the sill where it meets the wall.
            if (name === "Plaster")
                m.material.shadowSide = THREE.DoubleSide;
        });
        s.scene.add(o);
        return o;
    };
    const take = (g, name) => {
        const n = g.getObjectByName(name);
        if (!n)
            throw new Error("bar 02: no model named " + name);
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
        const m = n;
        if (m.isMesh && m.material.name === "Glass")
            m.material = pane;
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
        const m = n;
        if (!m.isMesh || Array.isArray(m.material))
            return;
        m.castShadow = m.name === "LampBase" || m.name.startsWith("Arm") || m.name === "Cable";
        if (m.material.name === "BulbGlass")
            m.material = bulbMat;
        if (m.material.name === "ShadeInside")
            m.material = inside;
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
    if (real)
        dressRoom(THREE, s, { spot, glow, bounce, moon, bulbMat, inside, lamp });
    return {
        s,
        at(t) {
            pose(s, t);
            // From roomLeft the room's picture is no longer used (the hand-off draws side B alone), but it is still drawn (skipping that
            // draw once showed the room's first picture): its two shadow maps stop refreshing there, a pure function of the take's time, so
            // a seek back before it refreshes them every frame again.
            spot.shadow.autoUpdate = moon.shadow.autoUpdate = t < roomLeft(real);
            // Past the sill the plane belongs to the night: the flight scene draws it, through the hole.
            s.letter.group.visible = s.letter.group.position.z > OUTSIDE;
            // It sticks, gives, then runs: a heavy wooden sash. Metres.
            sash.position.y = 0.012 * ease(t, 2.5, 2.85) + 0.5 * ease(t, 2.8, 4.1);
        },
    };
}
/** The first room under `?look=real`: its surfaces, its things and its light (makeRoom built it from the models). */
function dressRoom(THREE, s, l) {
    // The desk: six oak boards side by side, their front edge rubbed pale by sleeves; rings where a mug has stood.
    const at = [0, 0, DESK_Z];
    const dark = [0.075, 0.038, 0.018];
    const light = [0.29, 0.168, 0.084];
    const spots = [[0.31, 0.12, 0.031, 0.32], [0.345, 0.095, 0.031, 0.22], [-0.33, 0.2, 0.006, 0.6], [-0.315, 0.215, 0.0035, 0.6]];
    const top = wood(THREE, "desk", { grain: "x", board: 0.118, dark, light, wear: 0.8, edge: { n: [0, 0, 1], d: 0.3, w: 0.016 }, gloss: 0.46 }, at, spots);
    const rail = wood(THREE, "desk-x", { grain: "x", board: 0, dark, light: [0.24, 0.12, 0.05], wear: 0.5, gloss: 0.5 }, at);
    const leg = wood(THREE, "desk-y", { grain: "y", board: 0, dark, light: [0.24, 0.12, 0.05], wear: 0.5, gloss: 0.5 }, at);
    const lime = wall(THREE, "study", [0.4, 0.33, 0.25], { min: [-4.2, -TOP * K, WALL_Z], max: [4.6, 3.6, 4] }, 0.5);
    s.scene.traverse((n) => {
        const m = n;
        if (!m.isMesh || Array.isArray(m.material))
            return;
        const name = m.material.name;
        if (name === "DeskTop")
            m.material = m.name === "DeskTop" ? top : rail;
        else if (name === "DeskFrame")
            m.material = m.name.startsWith("Leg") ? leg : rail;
        else if (name === "Plaster") {
            m.material = lime;
            lime.shadowSide = THREE.DoubleSide;
        }
    });
    // What is on it: an open bottle of ink and the pen that wrote the letter, its envelope, a mug gone cold, and older letters under a stone.
    const d = things(THREE, K);
    d.pen([0.28, 0, 0.0], 2.35);
    d.bottle([0.245, 0, -0.185]);
    d.envelope([0.43, 0, -0.03], -0.3);
    d.mug([0.42, 0, -0.25], 0.7, [0.3, 0.33, 0.3]);
    d.envelope([-0.3, 0.0, -0.06], 1.2);
    d.envelope([-0.292, 0.002, -0.05], 1.34);
    d.envelope([-0.298, 0.004, -0.066], 1.05);
    d.add(new THREE.SphereGeometry(0.024, 24, 16).scale(1.25, 0.55, 1), wall(THREE, "stone", [0.14, 0.14, 0.135], { min: [-99, -99, -99], max: [99, 99, 99] }, 0), [-0.298, 0.017, -0.06]);
    s.scene.add(d.group);
    // Linen curtains, drawn back, on an iron rod: the lamp warms their inside faces and the moon comes through.
    const linen = cloth(THREE, "linen", [0.4, 0.34, 0.25], { thru: 0.5, ribs: 0.0016 });
    for (const [x, w, seed] of [[-1.42, 0.86, 3], [1.3, 0.95, 8]]) {
        const c = new THREE.Mesh(curtainGeometry(THREE, w / K, 1.62, 5, seed), linen);
        c.scale.setScalar(K);
        c.position.set(x, 3.1, WALL_Z + 0.17);
        c.castShadow = c.receiveShadow = true;
        s.scene.add(c);
    }
    // The light. The lamp makes one pool that falls off fast; the desk sends some of it back up, and the room behind the camera
    // sends a little to the desk's front, which would else be black.
    l.spot.intensity = 3.1;
    l.spot.angle = 1.02;
    l.spot.penumbra = 0.75;
    l.spot.decay = 2;
    l.spot.color.set(0xffb670);
    l.spot.target.position.set(0.12, 0, -0.05);
    l.spot.shadow.radius = 6;
    l.glow.intensity = 0.3;
    l.bounce.color.set(0xff9a58);
    l.bounce.intensity = 0.32;
    l.bounce.position.set(0.1, 0.34, 0.0);
    l.moon.intensity = 10;
    l.moon.color.set(0x86a8ee);
    const front = new THREE.PointLight(0xffa468, 0.5, 0, 2);
    front.position.set(0.5, -0.7, 1.5);
    s.scene.add(front);
    l.bulbMat.color.setRGB(12, 7.6, 3.2);
    l.inside.color.setRGB(1.5, 0.86, 0.32);
}
// ---- one town, at night and at dawn: made in code ----
/** The sky: a dome darker overhead, paler at the horizon, brighter toward the moon. */
function skyDome(THREE, zen, hor, glow, glowCol) {
    const c = (h) => {
        const k = new THREE.Color(h);
        return new THREE.Vector3(k.r, k.g, k.b);
    };
    const m = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: { uZ: { value: c(zen) }, uH: { value: c(hor) }, uG: { value: c(glowCol) }, uD: { value: new THREE.Vector3(...glow).normalize() } },
        vertexShader: "varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader: "uniform vec3 uZ; uniform vec3 uH; uniform vec3 uG; uniform vec3 uD; varying vec3 vD; void main(){ float y = max(vD.y, 0.0); vec3 c = mix(uH, uZ, pow(y, 0.55)); c += uG * pow(max(dot(vD, uD), 0.0), 24.0); gl_FragColor = vec4(c, 1.0); }",
    });
    const o = new THREE.Mesh(new THREE.SphereGeometry(118, 32, 16), m);
    o.frustumCulled = false;
    o.renderOrder = -1;
    return o;
}
const MOON = [13, 14, -78];
// The dawn's light: light with structure. The lit surfaces take their sky light from an overcast sky's shape
// (CIE: L = Lz (1 + 2y) / 3 above the horizon, the zenith three times the horizon) over a dark ground (rho * 7/9 * Lz, a warm grey),
// not from the visible dome. Indirect light up : vertical : down comes to about 1 : 0.5 : 0.17 (it was 1 : 0.8 : 0.58), so tops are
// lit and undersides dark. The visible sky, the fog and the key (a weak, soft light from [-6, 9, -4]) are as they were: a
// brighter sky needs the height fog, which is what lets it land.
const DAWN = {
    zenith: [...DAWN_ZENITH], // the lighting dome's zenith radiance, linear: half way from the visible sky's blue to neutral
    ground: 0.2, // the ground's albedo under it
    groundTint: [1.043, 1, 0.875],
    hemi: [0xdcdcdc, 0x2b2a27, 0.6],
    env: 1,
};
/** The dawn town's surfaces that wet themselves on the take's clock (surfaces.ts `rain`). */
export const RAIN_CLOCK = ["SlateWet", "Yard"];
/** `?look=real`: the old town's meshes into a scene (oldtown.ts), and the landing house. `lone` gets each house drawn apart. */
function oldTown(THREE, s, houses, pics, dawn, apart, lone) {
    const geo = buildTown(THREE, houses, KIT_HOUSES);
    const skin = townSkin(THREE, pics, dawn, geo.map);
    const put = (b, each) => {
        for (const k of ["fabric", "roof", "pane"]) {
            const o = new THREE.Mesh(b[k], skin[k]);
            o.castShadow = k !== "pane";
            o.receiveShadow = true;
            s.scene.add(o);
            each?.(o);
        }
    };
    for (const b of [...geo.bands, geo.landing])
        put(b);
    for (const [i, b] of geo.apart)
        put(b, apart.includes(i) ? lone : undefined);
    return { ...geo, paving: skin.ground };
}
/** The culvert as a camera out on the brook looks back into it: its wall going dark. Seen only from there. */
function pipeFromOutside(THREE) {
    const deep = 3;
    const n = 48;
    const at = [];
    const col = [];
    const idx = [];
    // First a dark ring behind the arch's own stones, then the pipe.
    const rows = [[0.35, 1.2], [0.35, PIPE_R], [0.6, PIPE_R], [1.2, PIPE_R], [deep, PIPE_R]];
    rows.forEach(([d, r]) => {
        for (let i = 0; i <= n; i++) {
            const a = (i / n) * Math.PI * 2;
            at.push(OUTLET[0] + Math.cos(a) * r, OUTLET[1] + Math.sin(a) * r, OUTLET[2] + d);
            const k = Math.exp(-d * 2.2);
            col.push(0.022 * k, 0.018 * k, 0.014 * k);
        }
    });
    const w = n + 1;
    for (let j = 0; j < rows.length - 1; j++)
        for (let i = 0; i < n; i++)
            idx.push(j * w + i, j * w + i + 1, (j + 1) * w + i, (j + 1) * w + i, j * w + i + 1, (j + 1) * w + i + 1);
    const c = at.length / 3;
    at.push(OUTLET[0], OUTLET[1], OUTLET[2] + deep);
    col.push(0, 0, 0);
    // The cap faces the brook, so the camera inside never sees it.
    for (let i = 0; i < n; i++)
        idx.push(c, (rows.length - 1) * w + i + 1, (rows.length - 1) * w + i);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide }));
    m.onBeforeRender = (_r, _s, camera) => void (m.material.colorWrite = m.material.depthWrite = camera.position.z < OUTLET[2]);
    m.name = "pipe from outside";
    return m;
}
/** One town: at dawn with its `dawn` parts, else at night, where only `real` has a look (`nightLook`). `shared`: what every surface of `real`'s two
 * towns reads (look.ts applyLook). */
function makeTown(THREE, dawn, pics, light, real, nightLook, shared) {
    const look = dawn ? dawn.look : nightLook;
    const s = dawn ? new Set3(THREE, 0x98a2ad, DAWN.hemi, pics.paper, real) : new Set3(THREE, 0x16243f, [0x6e86bd, 0x161c2b, 0.6], pics.paper, real);
    s.camera.far = 140;
    s.scene.environment = light.env;
    s.scene.environmentIntensity = dawn ? DAWN.env : 0.5;
    const fog = dawn ? 0x98a2ad : 0x1d2c4c;
    s.scene.fog = dawn ? new THREE.Fog(fog, 4, 30) : new THREE.Fog(fog, 14, 60);
    const rl = real ? look?.real : undefined;
    const realDome = rl ? realSky(THREE, rl.sky) : null;
    const morning = dawn?.look.kitSun?.sky;
    const sky = realDome ? realDome.mesh : morning ? skyDome(THREE, morning.zen, morning.hor, dawn.look.key.to, morning.glow) : skyDome(THREE, 0x05080f, 0x1d2c4c, MOON, 0x1a2848);
    s.scene.add(sky);
    const wet = dawn ? "Wet" : "";
    // Wall, slate, clay, window, dressing, iron (houses.ts SLOTS).
    const mats = (dawn ? TOWN_DAWN : TOWN_NIGHT).map((n) => pics.of(n));
    // The houses: five types, one instanced draw for each type in each band of three rows. Their places come from the town's own
    // generator, which the stars draw from next. Each draw knows its own bounds, so a band out of the picture, or out of the moon's
    // shadow box, is not drawn (drawn whole, the town's thousands of vertices cost a third of a software frame down in the lane).
    const layout = townLayout(ROOF, OUTLET[2], real);
    const rnd = layout.rnd;
    // The houses the kit lane's fronts stand for are drawn apart, so that while the camera is down at the lane's end they can draw
    // nothing but their shadow (ghost), and the kit fronts show in their place, reveals and all.
    const kitHouse = (h) => !!dawn && KIT_HOUSES.includes(h.i);
    const ghosts = [];
    const ghost = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
    // `?look=real`: the old town (oldtown.ts), every house its own, merged by band.
    const old = real ? oldTown(THREE, s, layout.houses, pics, !!dawn, dawn ? KIT_HOUSES : [], (mesh) => ghosts.push({ mesh, mats: mesh.material, ghost })) : null;
    for (const type of old ? [] : HOUSE_TYPES) {
        const geo = buildHouse(THREE, type);
        const bands = new Map();
        const apart = layout.houses.filter((h) => h.stand && h.type === type && kitHouse(h));
        if (apart.length) {
            const houses = new THREE.InstancedMesh(geo, mats, apart.length);
            apart.forEach((h, k) => houses.setMatrixAt(k, houseMatrix(THREE, h)));
            houses.computeBoundingSphere();
            houses.castShadow = houses.receiveShadow = true;
            s.scene.add(houses);
            ghosts.push({ mesh: houses, mats, ghost: mats.map(() => ghost) });
        }
        for (const h of layout.houses)
            if (h.stand && h.type === type && !kitHouse(h))
                bands.set(Math.floor(h.row / 3), [...(bands.get(Math.floor(h.row / 3)) ?? []), h]);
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
    for (const geo of old ? [] : [landingHouse(THREE), landingDressing(THREE)]) {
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
    if (!old)
        landing.add(flush);
    landing.position.set(...LANDING_AT); // the plane's spine rests on the slates
    s.scene.add(landing);
    // The lane's fronts (houses.ts): sills, plinth, string course, door surrounds, bars and downpipes on the lane houses' street walls.
    const fronts = new THREE.Mesh(laneFronts(THREE, layout.houses.filter((h) => !kitHouse(h))), mats);
    fronts.castShadow = fronts.receiveShadow = true;
    if (!old)
        s.scene.add(fronts);
    for (const [geo, mat] of old ? [] : [...ch.wall.map((g) => [g, pics.of("Brick" + wet)]), ...ch.clay.map((g) => [g, mats[2]])]) {
        const o = new THREE.Mesh(geo, mat);
        o.castShadow = o.receiveShadow = true;
        s.scene.add(o);
    }
    // The ground, at street level. Over the culvert's run behind the lane's end wall it is a strip of its own: the pipe dips below
    // street level there, and seen from inside the pipe the ground cut across it as a flat grey floor. Once the camera is down in the
    // lane (below the wall's top) that strip can only be seen through the pipe, so from then on it is not drawn.
    // At dawn it is the closes' worn setts (Yard), darkening toward every house's foot and under the sky its walls leave.
    let groundCol = rl ? 0x4a4844 : 0x0d1322;
    if (old)
        groundCol = old.paving;
    else if (dawn) {
        groundCol = pics.of("Yard");
        setYardFeet(THREE, groundCol, groundFeet(layout.houses), landingFoot(ROOF));
    }
    const [gx0, gx1, gz0, gz1] = [LANE_X - 0.65, LANE_X + 0.65, OUTLET[2] - 0.3, END_Z]; // the strip over the pipe
    s.box([200, 0.1, 140 + gz0], [0, -9, (-140 + gz0) / 2], groundCol);
    s.box([200, 0.1, 60 - gz1], [0, -9, (60 + gz1) / 2], groundCol);
    s.box([100 + gx0, 0.1, gz1 - gz0], [(-100 + gx0) / 2, -9, (gz0 + gz1) / 2], groundCol);
    s.box([100 - gx1, 0.1, gz1 - gz0], [(100 + gx1) / 2, -9, (gz0 + gz1) / 2], groundCol);
    if (old)
        s.mesh(old.ground, groundCol, [0, 0, 0]).receiveShadow = true;
    const overPipe = s.box([gx1 - gx0, 0.1, gz1 - gz0], [(gx0 + gx1) / 2, -9, (gz0 + gz1) / 2], groundCol);
    // The moon's light, with shadows. Its shadow box follows the camera, so the roofs near it shade each other.
    const sun = new THREE.DirectionalLight(0x9fb6e8, 1.1);
    const toLight = new THREE.Vector3(...(dawn ? dawn.look.key.to : MOON)).normalize();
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
    if (dawn)
        sun.shadow.radius = dawn.look.key.radius;
    if (rl) {
        // Sharp near the camera: a finer map over a box fitted to what is seen (fitShadow, each frame).
        sun.shadow.mapSize.set(4096, 4096);
        sun.shadow.bias = -0.00006;
        sun.shadow.normalBias = 0.012;
    }
    s.scene.add(sun, sun.target);
    // Above the street: aerials, dishes, cowls, wires and the washing, the same in both towns.
    const roofProps = makeRoofProps(THREE, roofPlan(THREE, layout.houses), pics, dawn ? ROOF_DAWN : ROOF_NIGHT);
    s.scene.add(roofProps.group);
    // `?look=real`: what people have left in the streets (life.ts), in both towns.
    const life = real ? makeLife(THREE, layout.houses, pics, !!dawn) : null;
    if (life)
        s.scene.add(life.group);
    // The kit lane comes first: the street takes its ground from it.
    const kitLane = dawn ? makeKitLane(THREE, dawn.kit, pics.of("Plate").map, dawn.look.skyK, dawn.look.kitLight) : null;
    const kitEnvK = kitLane?.shared.uKEnvK.value ?? 0;
    const kitDay = kitLane ? Object.values(kitLane.ground).map((m) => [m.color, m.color.clone()]) : [];
    const street = dawn && kitLane && light.water
        ? makeStreet(THREE, pics, light.water, { nearZ: KIT_NEAR_Z, barrelBack: KIT_BARREL_BACK, ground: { ...kitLane.ground, uvs: kitGroundUVs } }, { houses: layout.houses, assets: dawn.assets }, real)
        : null;
    if (street)
        s.scene.add(street.group);
    if (kitLane)
        s.scene.add(kitLane.group);
    // A front-only kit piece's house body (kitlane.ts KIT_BODIES): drawn while its code house is a ghost, so the house behind the front
    // and its end wall stand. Its shadow is the ghost's.
    const kitBodies = [];
    if (kitLane)
        for (const [i, piece] of KIT_BODIES) {
            const h = layout.houses[i];
            const f = kitLane.fronts.get(piece);
            if (!f)
                throw new Error("bar 02: the kit scene has no " + piece + " piece");
            const body = new THREE.Mesh(kitBodyGeometry(THREE, [f.max.x - 0.01, f.min.y, f.min.z], [h.x + 0.5 * h.w * h.sx, f.max.y, f.max.z]), kitLane.brick);
            body.name = "kitBody:" + piece;
            body.receiveShadow = true;
            body.visible = false;
            s.scene.add(body);
            kitBodies.push(body);
        }
    // `?look=real` at night: the map of the street lamps' light (their places are life.ts's), which the surfaces and the mist read (night.ts).
    const storm = !!dawn && real;
    const lampSet = (rl?.street || storm) && life ? lampMap(THREE, life.plan) : null;
    if (!dawn) {
        // The lamp's light reaches a little way out of the window.
        const sill = new THREE.PointLight(0xffa868, 1.0, 5, 2);
        sill.position.set(-0.1, 0.4, -0.2);
        s.scene.add(sill);
    }
    if (!dawn && !rl) {
        const moon = new THREE.Mesh(new THREE.SphereGeometry(4.2, 48, 32), moonMaterial(THREE));
        moon.position.set(...MOON);
        moon.lookAt(0, 0, 0);
        s.scene.add(moon);
        const stars = [];
        for (let i = 0; i < 240; i++) {
            const a = (rnd() - 0.5) * 2.4;
            stars.push(Math.sin(a) * 90, 3 + rnd() * 50, -Math.cos(a) * 90);
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(stars, 3));
        s.scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xc9d4e6, size: 1.6, sizeAttenuation: false, fog: false })));
    }
    // The look (look.ts): its fill, its rain, and every surface of the town patched to read it.
    let lookRain = null;
    let lookRainMesh = null;
    let lookU = null;
    let rainK = null;
    let drops = null;
    if (look) {
        s.scene.traverse((o) => {
            const hl = o;
            if (hl.isHemisphereLight) {
                hl.color.set(look.hemi[0]);
                hl.groundColor.set(look.hemi[1]);
                hl.intensity = look.hemi[2];
            }
        });
        s.scene.environmentIntensity = look.env;
        const u = lookUniforms(THREE, look, STREET_LEVEL - 0.1);
        if (rl && lampSet) {
            u.uLkLm.value = lampSet.map;
            u.uLkLmR.value.copy(lampSet.rect);
            u.uLkLmC.value.set(...(rl.street?.on ?? [0, 0, 0]), LAMP_Y);
        }
        const rain2 = dawn ? softRain(THREE, look.kitSun?.rain ?? STORM.rain, u, storm) : null;
        if (rain2) {
            s.scene.add(rain2.mesh);
            lookRain = rain2.uT;
            lookRainMesh = rain2.mesh;
            rainK = rain2.uRain.value;
        }
        if (storm)
            s.scene.add((drops = stormDrops(THREE, u)).mesh);
        lookU = u;
        applyLook(THREE, s.scene, sky, u, [...(rain2 ? [rain2.mesh] : []), ...(drops ? [drops.mesh] : [])], s.letter.group, rl ? shared : undefined);
        s.scene.traverse((o) => {
            const m = o.material;
            if (m && !Array.isArray(m) && m.name === "GutterWater" && m.envMap)
                m.envMapIntensity = look.waterEnv;
        });
    }
    // The dawn's water mirrors the lane (it was a black mirror of nothing but the boat). Before the town is drawn, while
    // the camera is down at the lane's end, the town is drawn once more from the camera mirrored in the water's plane, into a
    // half-size picture, with an oblique near plane at the water so nothing under it shows (three.js Reflector's method). The water
    // and the rain are not drawn in it, and it is not graded (uLkRaw: the water grades what it shows).
    const water = [];
    s.scene.traverse((o) => {
        const m = o.material;
        if (m && !Array.isArray(m) && m.name === "GutterWater")
            water.push(o);
    });
    // The kit lane's light was baked under the sun break: the storm leaves it a share.
    const baked = [];
    if (storm && kitLane)
        kitLane.group.traverse((o) => {
            for (const m of [o.material].flat())
                if (m?.lightMap && !baked.includes(m))
                    baked.push(m);
        });
    const mirror = dawn && lookU ? kitMirror(THREE, s, lookU, [...water, ...(lookRainMesh ? [lookRainMesh] : []), ...(drops ? [drops.mesh] : [])]) : null;
    // The rain's surfaces (coded.ts RAIN) ring and splash on the take's clock.
    const rainClock = dawn ? RAIN_CLOCK.map((n) => pics.of(n).userData["u"].uTime) : [];
    const ahead = new THREE.Vector3();
    const gutter = dawn ? pics.of("GutterWater").userData["water"] : null;
    if (real && dawn) {
        const w = pics.of("GutterWater");
        w.defines = { ...w.defines, BOAT_REAL: 1 };
        fadePipeWater(THREE, w);
        w.needsUpdate = true;
    }
    // `?look=real`: the light over the take, and its shadow box fitted to what the camera sees: wide in flight, small on the roof and down
    // in the lane. The box moves by whole texels of its map, so a still wall's shadow edge holds still under a moving camera.
    const lx = new THREE.Vector3();
    const ly = new THREE.Vector3();
    let sunK = 1;
    const gain0 = new THREE.Vector3();
    const airCol = new THREE.Vector3(...(rl?.air.col ?? [0, 0, 0]));
    const stormCol = new THREE.Color(STORM.key.color);
    const keyCol = new THREE.Color(look?.key.color ?? 0xffffff);
    let fill = null;
    if (rl)
        s.scene.traverse((o) => void (o.isHemisphereLight && (fill = o)));
    if (rl && dawn && lookU)
        REAL_FALL.lamps.forEach((p, i) => lookU.uLkLamp.value[i].set(...p, 1.7));
    if (lookU)
        gain0.copy(lookU.uLkGain.value);
    const fitShadow = (t) => {
        const l = rl;
        if (dawn) {
            sunK = 1 - ease(t, REAL_SUN.out[0], REAL_SUN.out[1]) + ease(t, REAL_SUN.back[0], REAL_SUN.back[1]);
            toLight.set(...(t < (REAL_SUN.out[1] + REAL_SUN.back[0]) / 2 ? look.key.to : REAL_SUN.lane)).normalize();
            // From the air to the lane (REAL_TOWN, then REAL_DAWN).
            const u = lookU;
            const k = ease(t, REAL_TOWN.until[0], REAL_TOWN.until[1]);
            const g = look.grade;
            const lane = look.haze;
            const town = REAL_TOWN.haze;
            sun.intensity = mix(REAL_TOWN.key, look.key.i, k) * sunK;
            u.uLkHaze.value.set(mix(town.even, lane.even, k), mix(town.ground, lane.ground, k), mix(town.fall, lane.fall, k), u.uLkHaze.value.w);
            u.uLkHazeC.value.set(...town.col).lerp(lx.set(...lane.col), k);
            u.uLkHazeS.value.set(...town.sun).lerp(lx.set(...lane.sun), k);
            u.uLkBounce.value.set(...REAL_TOWN.bounce).lerp(lx.set(...l.bounce), k);
            u.uLkReal.value.x = mix(REAL_TOWN.mute[0], l.mute[0], k);
            u.uLkReal.value.y = mix(REAL_TOWN.mute[1], l.mute[1], k);
            u.uLkGrade.value.set(mix(REAL_TOWN.grade.pivot, g.pivot, k), mix(REAL_TOWN.grade.contrast, g.contrast, k), mix(REAL_TOWN.grade.sat, g.sat, k));
            sun.color.set(REAL_TOWN.sun).lerp(keyCol, k);
            if (fill)
                fill.intensity = mix(REAL_TOWN.hemi, look.hemi[2], k);
            airCol.set(...REAL_TOWN.air).lerp(lx.set(...l.air.col), k);
            // The fall (REAL_FALL).
            const f = REAL_FALL;
            const shade = 1 - sunK;
            u.uLkCool.value.set(...g.cool).lerp(lx.set(...f.cool), ease(t, 15.6, 16.3) * (1 - ease(t, 17, 18.2)));
            u.uLkTops.value.set(f.tops[0] * shade, f.tops[1] * shade, f.tops[2] * shade, mix(f.edge[0], f.edge[1], ease(t, 15.8, 17.2)));
            u.uLkLampK.value = f.lampK * ease(t, 15.5, 16.3) * (1 - ease(t, 17.4, 18.4));
            u.uLkCap.value.z = ease(t, 16.6, 18);
            u.uLkCap.value.w = 1 + 0.5 * (1 - ease(t, 15, 16)) + (f.paper - 1) * ease(t, 15.8, 16.4) * (1 - ease(t, 17, 17.8));
            lookU.uLkSun.value.copy(toLight);
            lookU.uLkReal.value.w = sunK;
            // Down out of the sun the eye opens up to the lane's shade, then the sun reaches in.
            lookU.uLkGain.value.copy(gain0).multiplyScalar(1 + 0.8 * ease(t, 15.8, 16.5) * (1 - ease(t, 16.9, 18)) + 0.9 * ease(t, 21.3, 22.1) * (1 - ease(t, 22.9, 24.6)));
        }
        if (storm) {
            const u = lookU;
            const k = stormAt(t);
            const g = STORM.grade;
            const hz = STORM.haze;
            sunK = 1 - k;
            if (t >= 11)
                toLight.set(...STORM.key.to).normalize();
            sun.color.lerp(stormCol, k);
            sun.intensity = mix(REAL_TOWN.key * 0.8, STORM.key.i, k);
            if (fill)
                fill.intensity = mix(REAL_TOWN.hemi, STORM.fill, k);
            const a = u.uLkHaze.value;
            const twn = REAL_TOWN.haze;
            a.set(mix(twn.even, hz.even, k), mix(twn.ground, hz.ground, k), mix(twn.fall, hz.fall, k), a.w);
            u.uLkHazeC.value.set(...twn.col).lerp(lx.set(...hz.col), k);
            u.uLkHazeS.value.set(...twn.sun).lerp(lx.set(...hz.sun), k);
            u.uLkReal.value.set(mix(REAL_TOWN.mute[0], STORM.mute[0], k), mix(REAL_TOWN.mute[1], STORM.mute[1], k), u.uLkReal.value.z, 1 - k);
            u.uLkReal.value.z = 1 - 0.8 * k;
            u.uLkGrade.value.set(mix(REAL_TOWN.grade.pivot, g.pivot, k), mix(REAL_TOWN.grade.contrast, g.contrast, k), mix(REAL_TOWN.grade.sat, g.sat, k));
            u.uLkCool.value.set(...look.grade.cool).lerp(lx.set(...STORM.cool), k);
            u.uLkGain.value.copy(gain0).lerp(lx.set(g.gain, g.gain, g.gain), k).multiplyScalar(1 + 0.9 * ease(t, 21.3, 22.1) * (1 - ease(t, 22.9, 24.6)));
            u.uLkTops.value.set(0, 0, 0, 0);
            u.uLkCap.value.z = 0;
            u.uLkCap.value.w = mix(1.1, 3, k * (1 - ease(t, 15.8, 17)));
            u.uLkSun.value.copy(toLight);
            u.uLkLampK.value = STORM.lamps * k;
            u.uLkLmC.value.set(STORM.street[0] * k, STORM.street[1] * k, STORM.street[2] * k, LAMP_Y);
            u.uLkWet.value.set(rainAt(t), t, 0, 0);
            DAWN_LIT.value = STORM.lit * k;
            const r = STORM.rain;
            rainK.set(r.alpha * rainAt(t), r.len, r.speed, r.lift);
        }
        const half = mix(mix(13, 7, ease(t, 12.4, 14.4)), 5, ease(t, 16.2, 17.6));
        const cam = sun.shadow.camera;
        cam.left = cam.bottom = -half;
        cam.right = cam.top = half;
        cam.updateProjectionMatrix();
        s.camera.getWorldDirection(ahead);
        ahead.multiplyScalar(half * 0.8).add(s.camera.position);
        lx.set(0, 1, 0).cross(toLight).normalize();
        ly.crossVectors(toLight, lx);
        const texel = (2 * half) / 4096;
        const [a, b] = [ahead.dot(lx), ahead.dot(ly)];
        ahead.addScaledVector(lx, Math.round(a / texel) * texel - a).addScaledVector(ly, Math.round(b / texel) * texel - b);
        sun.target.position.copy(ahead);
        sun.position.copy(ahead).addScaledVector(toLight, 40);
        lookU.uLkShade.value.set((89 * l.size) / (2 * half), 0.3 / (2 * half), 0.0045 / (2 * half) + 0.6 / 4096, (2 * half) / 89);
    };
    const airOf = () => {
        const l = rl;
        // No light from outside in the culvert's air.
        const k = sunK * clamp((s.camera.position.z - END_Z) / 1.2, 0, 1) * (s.camera.position.y < -7 && dawn ? 0.35 : 1);
        return {
            light: sun,
            col: [airCol.x * k, airCol.y * k, airCol.z * k],
            ground: STREET_LEVEL,
            fall: l.air.fall,
            far: l.air.far,
            g: l.air.g,
            ...(lampSet ? { lamps: { map: lampSet.map, rect: lampSet.rect, y: LAMP_Y, col: l.street?.air ?? [STORM.air[0] * (1 - sunK), STORM.air[1] * (1 - sunK), STORM.air[2] * (1 - sunK)] } } : {}),
        };
    };
    return {
        s,
        ...(rl ? { air: airOf } : {}),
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
            if (rl)
                fitShadow(t);
            realDome?.at(s.camera, time, storm ? stormAt(t) : 0);
            if (storm)
                for (const m of baked)
                    m.lightMapIntensity = mix(1, STORM.baked, stormAt(t));
            drops?.at(s.camera, time, s.camera.position.z > END_Z + 0.1 ? rainAt(t) : 0);
            if (lookRain && lookRainMesh) {
                lookRain.value = time;
                lookRainMesh.visible = s.camera.position.z > END_Z + 0.1;
            }
            for (let i = 0; i < rainClock.length; i++)
                rainClock[i].value = time;
            street?.update(time, s.camera);
            if (real && gutter) {
                // The real letter's own footprint, size and keel on the lane's water (water.ts).
                const l = lateLetter(t).p;
                const k = realScale(t);
                aimReal(gutter, k);
                gutter.uBoat.value.y = realAfloat(t, l[0], l[1], l[2], k).y;
            }
            life?.update(time, s.camera);
            if (kitLane) {
                kitLane.update(time);
                // `?look=real`: seen from high in the fall, the standing water shows the dim sky overhead, not the bright low one.
                if (real)
                    kitLane.shared.uKEnvK.value = kitEnvK * (0.22 + 0.78 * ease(time, 17.2, 18.6));
                // With the sun behind its cloud the lit ground has only the sky's light, less of it than was baked into the ground it meets.
                if (real && dawn)
                    for (const [c, was] of kitDay)
                        c.copy(was).multiplyScalar(storm ? 0.75 : 1 + 0.8 * (1 - sunK));
                // Down at the lane's end (below the kit fronts' tops, between the kit ground's ends) the two houses draw only their shadow.
                const c = s.camera.position;
                const low = c.y < -8.0 && c.z < KIT_NEAR_Z + 2 && c.z > END_Z - 1;
                for (const g of ghosts)
                    g.mesh.material = low ? g.ghost : g.mats;
                for (const b of kitBodies)
                    b.visible = low;
                if (lookU) {
                    const b = boatOnWater(t, real);
                    lookU.uLkWater.value.set(b.y + (b.boat > 0 ? SINK * b.boat - 0.02 * (1 - b.boat) : -0.02), 0, 0, b.on > 0.5 && !real ? 1 : 0); // the real sheet wets itself (realpaper.ts)
                }
            }
            overPipe.visible = t < IN_LANE;
            roofProps.laneOnly(t >= IN_LANE);
        },
    };
}
/**
 * The dawn town's mirror pass (makeTown). Returns a function the side's render calls before it draws the town: it draws the mirror
 * picture and switches the water's mirror on (uLkReflK.w), or off when the camera is not down at the lane's end. It returns whether
 * it drew. Every value it sets is put back.
 */
function kitMirror(THREE, s, u, hide) {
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
        if (!on)
            return false;
        const rw = Math.max(2, Math.round(w / 2));
        const rh = Math.max(2, Math.round(h / 2));
        if (rt.width !== rw || rt.height !== rh)
            rt.setSize(rw, rh);
        // `real`: the mirror has the frame's own kind of buffers. A graphics program is built again for each kind it draws into (samples, depth
        // format), so a mirror of another kind builds every surface it shows a second time, in the frame the water first shows.
        if (s.real)
            matchFormat(rt, r.getRenderTarget());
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
        q.set((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
        clip.multiplyScalar(2 / clip.dot(q));
        e[2] = clip.x;
        e[6] = clip.y;
        e[10] = clip.z + 1;
        e[14] = clip.w;
        cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
        const was = r.getRenderTarget();
        const vis = hide.map((o) => o.visible);
        for (const o of hide)
            o.visible = false;
        u.uLkRaw.value = 1;
        r.setRenderTarget(rt);
        r.clear(true, true, true);
        r.render(s.scene, cam);
        u.uLkRaw.value = 0;
        hide.forEach((o, i) => (o.visible = vis[i]));
        r.setRenderTarget(was);
        return true;
    };
}
/** A sky, blurred, as an environment (built once, at load). */
function skyLight(THREE, r, sky) {
    const sc = new THREE.Scene();
    sc.add(sky);
    const pm = new THREE.PMREMGenerator(r);
    const tex = pm.fromScene(sc, 0.02).texture;
    pm.dispose();
    return tex;
}
/** The dawn's lighting dome, for the environment only (DAWN). Its radius sits inside the cube camera's far plane (100). */
function overcastDome(THREE) {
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
/** The two towns' skies as environments (townLights). */
function townSkies(THREE, r) {
    return { night: skyLight(THREE, r, skyDome(THREE, 0x05080f, 0x1d2c4c, MOON, 0x1a2848)), dawn: skyLight(THREE, r, overcastDome(THREE)) };
}
/** Each town's light. Night: its visible dome, blurred. Dawn: the overcast dome lights the town. Its water reflects the
 * visible dawn sky and is lit as the town is (the hemisphere's sky and the lighting dome's zenith); beyond the pipe's outlet it takes
 * the coast's midday (coast.ts waterLight, day 0). */
function townLights(THREE, r, day) {
    const env = townSkies(THREE, r);
    const night = { env: env.night };
    const town = newWaterLight(THREE);
    town.skyZ.set(0x7c8792);
    town.skyH.set(0x98a2ad);
    town.sun.set(0, 0.3, -1).normalize();
    town.amb.set(DAWN.hemi[0]).multiplyScalar(DAWN.hemi[2]).add(new THREE.Color().setRGB(...DAWN.zenith)).multiplyScalar(1 / Math.PI);
    const water = { town, outlet: waterLight(THREE, 0, 0.4, newWaterLight(THREE), day) };
    const dawn = { env: env.dawn, water };
    return { night, dawn };
}
// ---- the stage's sides and the two changes ----
function lens(sets, b) {
    for (const s of sets) {
        s.camera.aspect = b.w / b.h;
        s.camera.updateProjectionMatrix();
    }
}
export function makeRoomSide(ctx, models, pics, town) {
    const room = makeRoom(ctx.THREE, models, pics, town.real === true);
    room.at(0);
    let t = 0;
    let slow = false;
    return {
        camera: room.s.camera,
        update(f) {
            slow = f.slow;
        },
        exit(p, f) {
            t = p * TAKE;
            slow = f.slow;
            room.at(t);
            if (town.real)
                f.grade(lookGrade(t));
        },
        render(target) {
            const r = ctx.renderer;
            r.setRenderTarget(target);
            // Shadows are on for this draw only; the stage's own setting is put back.
            const { enabled, type } = r.shadowMap;
            r.shadowMap.enabled = true;
            r.shadowMap.type = ctx.THREE.PCFShadowMap;
            // `?look=real`: the room and the town behind its window through the one lens.
            const lens = town.lens;
            if (lens && t < roomLeft(true) && lens.supported(target)) {
                const B = lens.layer("behind", target.width, target.height);
                r.setRenderTarget(B);
                r.clear(true, true, true);
                town.behind(B, t);
                const A = lens.layer("front", target.width, target.height);
                r.setRenderTarget(A);
                r.clear(true, true, true);
                r.render(room.s.scene, room.s.camera);
                const own = room.s.letter.group;
                lens.draw(target, { t, slow, camera: room.s.camera, letter: own.visible ? own : town.nightLetter, join: "over", behind: town.camera, ...town.outside(t) });
                r.shadowMap.enabled = enabled;
                r.shadowMap.type = type;
                return;
            }
            // The night town shows through the window, so the room alone is the take's first frame (the gate's endpoint-identity). Only
            // while the room still counts (before roomLeft): after that the hand-off draws side B alone and this picture is unused.
            if (t < roomLeft(town.real === true)) {
                town.behind(target, t);
                const auto = r.autoClear;
                r.autoClear = false;
                r.clearDepth();
                r.clearStencil();
                r.render(room.s.scene, room.s.camera);
                r.autoClear = auto;
            }
            else
                r.render(room.s.scene, room.s.camera);
            r.shadowMap.enabled = enabled;
            r.shadowMap.type = type;
        },
        resize: (b) => lens([room.s], b),
        reset: () => room.at(0),
        dispose: () => room.s.letter.dispose(),
    };
}
/** The room behind the cottage door: it draws the letter once it is through. */
const IN_ROOM = 36;
const STRADDLE = 0.4; // more than half the sheet's length: within this of the door, part of it is on each side
const inRoom = (t, z) => t > IN_ROOM && z > DOOR.z - 0.04;
/** Everything after the first room, under one look (look.ts). level: the lens held at one level (lensplan.ts lensLevel). */
export function makeFlightSide(ctx, pics, assets, look, level) {
    const THREE = ctx.THREE;
    const lk = LOOKS[look];
    // `kit-sun` carries the lane's own sun out of the culvert into the coast's first light.
    const day = lk.kitSun ? coastDay(lk.kitSun.coast) : REAL_DAY;
    const lights = townLights(THREE, ctx.renderer, day);
    const real = look === "real";
    // `?look=real`: what every surface of the two towns reads, written by each town as it draws (look.ts applyLook).
    const shared = real ? lookUniforms(THREE, lk, STREET_LEVEL - 0.1) : undefined;
    const night = makeTown(THREE, null, pics, lights.night, real, real ? REAL_NIGHT : undefined, shared);
    const dawn = makeTown(THREE, { look: lk, assets: assets.props, kit: assets.kitLane }, pics, lights.dawn, real, undefined, shared);
    const coast = makeCoast(THREE, pics, day, real);
    if (real)
        coast.s.scene.add(pipeFromOutside(THREE));
    // What stands on the coast: the kit's cottage, quay, banks and trees (kitcoast.ts).
    const kitCoast = makeKitCoast(THREE, coast, assets.kitCoast, ctx.renderer.capabilities.getMaxAnisotropy(), lk.kitSun ? { grade: lk.kitSun.coastGrade } : { size: realScale, camera: (t) => theCrew().at(t).frame(t, { base: lateCamera(t) }) });
    const room2 = makeRoom2(THREE, pics, assets.kit, real);
    if (real)
        for (const q of [night.s, dawn.s, coast.s, room2.s]) {
            q.real = true;
            q.camera.near = 0.012;
            q.camera.updateProjectionMatrix();
        }
    const coastAt = (t, time) => {
        pose(coast.s, t);
        coast.at(t, time);
        const g = coast.s.letter.group;
        // While it slides under the door both places draw it, each its own side: the coast's gap hides the part already inside and
        // the room shows it through that gap. (Handing it over at its middle cut the sheet in two, then popped.)
        g.visible = g.position.z <= OUTLET[2] && !(t > IN_ROOM && g.position.z - STRADDLE > DOOR.z);
        // It rides the swell as far as the water under it does (water.ts boatSwell): the brook's far end, then the open sea.
        if (real) {
            const up = onRealSwell(g.position, g.quaternion, time, realSwellShare(t, g.position.z), THREE);
            if (coast.s.letter.u)
                coast.s.letter.u.uPpWet.value.x += up;
        }
        else
            onSwell(g.position, g.quaternion, time, boatSwell(t, g.position.z), THREE);
        // After the letter is posed and on the swell: the kit coast's own clock (its grade, its glass, the letter's mirror on the sea).
        kitCoast.update(t, time);
    };
    const roomAt = (t) => {
        pose(room2.s, t);
        room2.s.letter.group.visible = t > IN_ROOM && room2.s.letter.group.position.z + STRADDLE > DOOR.z;
    };
    // The sky's light for shiny things, made the first time a coast could show: at a moment below, else once the take is under way.
    let envsMade = false;
    const envs = () => {
        if (envsMade)
            return;
        envsMade = true;
        coast.envs(ctx.renderer);
    };
    // The places whose programs the first picture does not build. The stage draws them before the take shows (types.ts `SceneInstance.warm`): built in
    // play, the town froze for 1.5 s and the shadow maps' own shaders for 2.2 s. Each is drawn with shadows on, posed where it is first seen; `compile`
    // covers what its camera does not see. The coast is there twice: with the brook out of the pipe, and past BROOK_HELD with the brook's held water,
    // whose program froze the frame at 33 s for 270 ms.
    const moment = (id, one, pose) => ({
        id,
        draw(target) {
            const r = ctx.renderer;
            const { enabled, type } = r.shadowMap;
            // The walls' scans go up to the GPU now, not on the first frame that shows a wall.
            for (const tex of pics.scans)
                r.initTexture(tex);
            if (one !== night && one !== dawn)
                envs();
            pose();
            r.shadowMap.enabled = true;
            r.shadowMap.type = THREE.PCFShadowMap;
            r.compile(one.s.scene, one.s.camera);
            r.setRenderTarget(target);
            r.render(one.s.scene, one.s.camera);
            r.shadowMap.enabled = enabled;
            r.shadowMap.type = type;
        },
    });
    const warm = [
        moment("night town", night, () => night.at(6, 0)),
        moment("dawn town", dawn, () => dawn.at(12, 0)),
        moment("coast", coast, () => coastAt(30, 0)),
        moment("held brook", coast, () => coastAt(BROOK_HELD + 1, 0)),
        moment("second room", room2, () => roomAt(42)),
    ];
    let t = TAKE;
    let slow = false;
    /** The take time of the last `update`; null before the first. */
    let posed = null;
    let tn = null;
    let td = null;
    // Night stays on the spine's leading side, dawn on its trailing side. No blend: each pixel is one or the other.
    // Where the front place drew alpha 0 (an opening), the place behind it shows.
    const layer = screen(ctx, "void main(){ vec4 a = texture2D(uA, vUv); vec4 b = texture2D(uB, vUv); gl_FragColor = vec4(a.rgb * a.a + b.rgb * (1.0 - a.a), 1.0); }", {});
    const wipe = screen(ctx, "uniform vec4 uL; void main(){ vec2 d = uL.xy - uL.zw; vec2 q = vUv - uL.zw; float side = d.x * q.y - d.y * q.x; gl_FragColor = side > 0.0 ? texture2D(uB, vUv) : texture2D(uA, vUv); }", { uL: { value: new THREE.Vector4() } });
    // The two joins' own small programs.
    const before = ctx.renderer.getRenderTarget();
    const small = ctx.target(2, 2);
    for (const q of [layer, wipe])
        q.draw(small);
    ctx.renderer.setRenderTarget(before);
    // `?look=real`: the lens, and a stand-in for the camera and the letter at the shutter's two ends.
    let glass = null;
    if (real) {
        const twin = new Set3(THREE, 0, [0, 0, 0]);
        twin.real = true;
        glass = makeTakeLens(ctx, (at, now) => (pose(twin, at, now), { camera: twin.camera, subject: twin.letter.group }), TAKE, level);
        glass.warm();
    }
    /** Which places are on screen, off the change from night to dawn: the front one, and the one an opening in it shows. */
    const places = (cz) => {
        if (t <= nightEnds(real)[0])
            return [night, null];
        if (cz > END_Z + 3)
            return [dawn, null];
        if (cz > OUTLET[2] + 0.06 && t < IN_ROOM)
            return [dawn, coast];
        if (inRoom(t, cz))
            return [room2, null];
        return t > 30 ? [coast, room2] : [coast, null];
    };
    /** An eye used to the culvert's dark sees the day at its far end as near white, and gets used to it as it comes out. */
    const dazzle = (at) => 1 + 2.6 * (1 - ease(at, 23.7, 25.9));
    /** The bend hides the culvert's opening until the camera is over it: no day outside before then, and the coast is not drawn. */
    const outlet = (at) => ease(at, 22.35, 22.5);
    const shows = (...of) => (of.find((o) => o.s.letter.group.visible) ?? of[0]).s.letter.group;
    return {
        camera: night.s.camera,
        real,
        ...(glass ? { lens: glass, nightLetter: night.s.letter.group } : {}),
        // The street's mist is not in the room: it comes in as the lens passes the window.
        outside(at) {
            const a = night.air?.();
            const k = ease(at, 4.3, 5.2);
            if (!a || k <= 0)
                return {};
            return { air: { ...a, col: [a.col[0] * k, a.col[1] * k, a.col[2] * k], ...(a.lamps ? { lamps: { ...a.lamps, col: [a.lamps.col[0] * k, a.lamps.col[1] * k, a.lamps.col[2] * k] } } : {}) } };
        },
        kitCoastCounts: kitCoast.counts,
        warm,
        behind(target, at) {
            night.at(at, at);
            ctx.renderer.setRenderTarget(target);
            ctx.renderer.render(night.s.scene, night.s.camera);
        },
        relight() {
            const env = townSkies(THREE, ctx.renderer);
            night.s.scene.environment = env.night;
            dawn.s.scene.environment = env.dawn;
            if (envsMade)
                coast.envs(ctx.renderer);
        },
        // Rain and sea move with the take's own clock, not the page's: going forward the two run together, and a frame of the take
        // is then the same picture whichever way it is reached (the gate's reverse-mirror plays it backward).
        // The picture is a function of the take's clock alone, so while that stands still (the take's end) the answer is `same`: the stage then draws
        // it at full size and sleeps. The places are posed first all the same: a warm moment may have left them at another time.
        update(f) {
            slow = f.slow;
            if (t > 1 && t < TAKE)
                envs();
            night.at(t, t);
            dawn.at(t, t);
            coastAt(t, t);
            roomAt(t);
            const same = t === posed;
            posed = t;
            return { same };
        },
        enter(p, f) {
            t = p * TAKE;
            slow = f.slow;
            if (real)
                f.grade(lookGrade(t));
        },
        render(target) {
            const r = ctx.renderer;
            // Before roomLeft the room's picture covers the whole box (alpha 1: it draws the night town behind its own window), so the
            // hand-off shows none of this side, and it draws nothing.
            if (t < roomLeft(real))
                return;
            // Shadows are on for this draw only; the stage's own setting is put back.
            const { enabled, type } = r.shadowMap;
            r.shadowMap.enabled = true;
            r.shadowMap.type = THREE.PCFShadowMap;
            const kept = [];
            const done = () => {
                for (const back of kept)
                    back();
                r.shadowMap.enabled = enabled;
                r.shadowMap.type = type;
            };
            const w = target.width;
            const h = target.height;
            // The lane's mirror pass (kitMirror), before the dawn town draws.
            const mirrored = () => {
                if (dawn.pre?.(r, w, h))
                    kept.push(keepShadows(dawn.s.scene));
            };
            const two = (a, b) => {
                tn ??= ctx.target(w, h);
                td ??= ctx.target(w, h);
                for (const [tg, one] of [[tn, a], [td, b]]) {
                    if (tg.width !== w || tg.height !== h)
                        tg.setSize(w, h);
                    r.setRenderTarget(tg);
                    r.clear(true, true, true);
                    r.render(one.s.scene, one.s.camera);
                }
                return [tn, td];
            };
            const cz = night.s.camera.position.z;
            if (glass?.supported(target)) {
                const into = (tg, one) => {
                    r.setRenderTarget(tg);
                    r.clear(true, true, true);
                    r.render(one.s.scene, one.s.camera);
                };
                const [f, k] = places(cz);
                const open = f === coast ? dazzle(t) : k === coast ? dazzle(t) * outlet(t) : 1;
                r.setRenderTarget(glass.layer("front", w, h)); // the mirrors take its format
                if (f === dawn)
                    mirrored();
                if ((f === coast || k === coast) && open > 0 && kitCoast.pre(r, w, h))
                    kept.push(keepShadows(coast.s.scene));
                into(glass.layer("front", w, h), f);
                if (k && open > 0)
                    into(glass.layer("behind", w, h), k);
                else if (k) {
                    r.setRenderTarget(glass.layer("behind", w, h));
                    r.clear(true, true, true);
                }
                const air = f === night || f === dawn ? f.air?.() : undefined;
                glass.draw(target, { t, slow, camera: f.s.camera, letter: k ? shows(f, k) : shows(f), join: k ? "through" : "one", ...(k ? { behind: k.s.camera } : {}), open, ...(air ? { air } : {}) });
                done();
                return;
            }
            // Which places are on screen. An opening (the pipe's outlet, the gap under the door) shows the next place through it.
            if (t > nightEnds(real)[0] && t < nightEnds(real)[1]) {
                const [a, b] = two(night, dawn);
                wipe.u["uA"].value = a.texture;
                wipe.u["uB"].value = b.texture;
                wipe.u["uL"].value.set(...spine(THREE, night.s));
                wipe.draw(target);
                done();
                return;
            }
            const [front, back] = places(cz);
            if (real)
                r.setRenderTarget(target); // the mirrors take its format
            if (front === dawn)
                mirrored();
            // The kit coast's brook mirror pass (coastlook.ts), before the coast draws.
            if ((front === coast || back === coast) && kitCoast.pre(r, w, h))
                kept.push(keepShadows(coast.s.scene));
            if (!back) {
                r.setRenderTarget(target);
                r.render(front.s.scene, front.s.camera);
            }
            else {
                const [a, b] = two(front, back);
                layer.u["uA"].value = a.texture;
                layer.u["uB"].value = b.texture;
                layer.draw(target);
            }
            done();
        },
        resize: (b) => lens([night.s, dawn.s, coast.s, room2.s], b),
        reset() {
            t = TAKE;
            posed = null;
        },
        dispose() {
            glass?.dispose();
            for (const q of [layer, wipe])
                q.dispose();
            for (const one of [night, dawn, coast, room2])
                one.s.letter.dispose();
        },
    };
}
/** The window: wherever the room has nothing (its opening), the next place shows through, seen by the same camera. */
export const through = (real) => ({
    id: "through",
    dur: TAKE,
    create(ctx) {
        const q = screen(ctx, "uniform float hasA; void main(){ vec4 b = texture2D(uB, vUv); vec4 a = texture2D(uA, vUv) * hasA; gl_FragColor = vec4(a.rgb + b.rgb * (1.0 - a.a), 1.0); }", { hasA: { value: 1 } });
        return {
            render({ A, B, p, out }) {
                q.u["uA"].value = A;
                q.u["uB"].value = B;
                // Once the camera is well past the room's wall (about 5.3 s), the room is never in view again. Seen from far down the road it
                // showed as a small dark box over the later places, so it stops counting here. It is still drawn: skipping that draw showed a stale picture.
                q.u["hasA"].value = A && p * TAKE < roomLeft(real) ? 1 : 0;
                q.draw(out);
            },
        };
    },
});
