import { ease } from "./paper.js";
import { Set3 } from "./set.js";
import { moonMaterial, windowMaterial } from "./coded.js";
import { AT_SEA, DOOR, END_Z, LANE_X, LATE_CAM, OUTLET, SLIDE, lateCamera, lateLetter } from "./route.js";
import { makeCoast, onSwell } from "./coast.js";
import { makeRoom2 } from "./room2.js";
import { makeStreet } from "./street.js";
import { at, chimney, gable, join } from "./shapes.js";
export const TAKE = 46;
const ROOM_LEFT = 7; // seconds: from here the first room is far behind the camera
const mix = (a, b, k) => a + (b - a) * k;
const clamp = (x, a, b) => Math.min(Math.max(x, a), b);
const ROOF = [-0.3, -2.42, -27.4];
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
/** A smooth curve through the keys with a steady speed at each one (Hermite, finite-difference tangents). */
function road(t) {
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
const IN_LANE = 18.5; // from here the camera is down in the lane, below the end wall's top
/** Puts the camera and the letter where they are at time t. Every scene calls it, so they all agree. */
function pose(s, t) {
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
    if (k > 0) {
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
        const late = lateLetter(t);
        a = s.mixPose(a, s.world(late.p, late.r, 0.5), ease(t, SLIDE, SLIDE + 0.5));
        fold = late.fold;
        light = late.light;
    }
    s.letter.tint(new s.THREE.Color().setScalar(light).getHex());
    s.put(a, fold);
}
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
function makeRoom(THREE, models, pics) {
    const s = new Set3(THREE, 0, [0x5a6488, 0x3a2a1c, 0.42], undefined, pics.paper);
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
    return {
        s,
        at(t) {
            pose(s, t);
            // Past the sill the plane belongs to the night: the flight scene draws it, through the hole.
            s.letter.group.visible = s.letter.group.position.z > OUTSIDE;
            // It sticks, gives, then runs: a heavy wooden sash. Metres.
            sash.position.y = 0.012 * ease(t, 2.5, 2.85) + 0.5 * ease(t, 2.8, 4.1);
        },
    };
}
// ---- one town, at night and at dawn: made in code ----
/** One house, 1 wide, its walls' top at y 0. Slots: 0 wall, 1 slate, 2 clay, 3 window. Its walls run 8 down, so a house raised
 * up the town's slope still stands on the ground (at 4 the raised ones ended in mid-air). */
function house(THREE) {
    const parts = [];
    parts.push({ geo: at(THREE, new THREE.BoxGeometry(1, 8, 1), [0, -4, 0]), slot: 0 });
    const roof = gable(THREE, 0.5, 0.55, 1, 0.07, 0.035);
    roof.slate.forEach((geo) => parts.push({ geo, slot: 1 }));
    roof.wall.forEach((geo) => parts.push({ geo, slot: 0 }));
    const ch = chimney(THREE, [0.16, 0.62, 0.22], [0.12, 0.25, 0.36]);
    ch.wall.forEach((geo) => parts.push({ geo, slot: 0 }));
    ch.clay.forEach((geo) => parts.push({ geo, slot: 2 }));
    for (const [z, turn] of [[0.503, 0], [-0.503, Math.PI]])
        for (const y of [-0.42, -1.02])
            for (const x of [-0.22, 0.22])
                parts.push({ geo: at(THREE, new THREE.PlaneGeometry(0.19, 0.27), [x, y, z], [0, turn, 0]), slot: 3 });
    return join(THREE, parts, 4);
}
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
function makeTown(THREE, dawn, pics, env) {
    const s = dawn ? new Set3(THREE, 0x98a2ad, [0xd3dbe4, 0x59616b, 1.25], undefined, pics.paper) : new Set3(THREE, 0x16243f, [0x6e86bd, 0x161c2b, 0.6], undefined, pics.paper);
    s.camera.far = 140;
    s.scene.environment = env;
    s.scene.environmentIntensity = dawn ? 1 : 0.5;
    const fog = dawn ? 0x98a2ad : 0x1d2c4c;
    s.scene.fog = dawn ? new THREE.Fog(fog, 4, 30) : new THREE.Fog(fog, 14, 60);
    s.scene.add(dawn ? skyDome(THREE, 0x7c8792, 0x98a2ad, [0, 0.3, -1], 0x101010) : skyDome(THREE, 0x05080f, 0x1d2c4c, MOON, 0x1a2848));
    const wet = dawn ? "Wet" : "";
    const mats = [pics.of("Wall" + wet), pics.of("Slate" + wet), pics.of("Clay" + wet), windowMaterial(THREE, dawn ? 0 : 0.42)];
    const N = 300;
    const houses = new THREE.InstancedMesh(house(THREE), mats, N);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < N; i++) {
        const row = Math.floor(i / 12);
        const col = (i % 12) - 5.5;
        const x = col * 2.3 + (rnd() - 0.5) * 0.5 + 0.4;
        const z = -6.5 - row * 2.5 + (rnd() - 0.5) * 0.5;
        const side = Math.max(0, Math.abs(x - 0.4) - 1.6);
        const top = -3.3 - rnd() * 0.5 + Math.min(side * (0.28 + 0.3 * rnd()), 2.6);
        const w = 1.5 + rnd() * 0.3;
        const turn = rnd() > 0.5 ? Math.PI / 2 : 0;
        // No house stands inside the one the letter lands on.
        const onRoof = Math.abs(x - ROOF[0] - 0.9) < 3.6 && Math.abs(z - ROOF[2] + 0.3) < 2.9;
        // Nor in the lane it falls into (street.ts), nor over the culvert's run to its outlet: their walls cut through the pipe.
        const inLane = x > -4.4 && x < -1.5 && z > OUTLET[2] - 1.9 && z < -15;
        const gone = onRoof || inLane ? 0 : 1;
        houses.setMatrixAt(i, m.compose(new THREE.Vector3(x, top, z), q.setFromAxisAngle(up, turn), new THREE.Vector3(w, w, w).multiplyScalar(gone)));
    }
    houses.frustumCulled = false;
    houses.castShadow = houses.receiveShadow = true;
    s.scene.add(houses);
    // The roof it comes down on, and its chimney.
    const roof = gable(THREE, 2.5, 1.5, 3.4, 0.12, 0.05);
    const ch = chimney(THREE, [0.6, 1.5, 0.6], [ROOF[0] + 2, ROOF[1] - 0.35, ROOF[2] - 1]);
    const landing = new THREE.Group();
    const base = at(THREE, new THREE.BoxGeometry(5, 8, 3.4), [0, -4, 0]);
    for (const [geo, mat] of [...roof.slate.map((g) => [g, mats[1]]), ...[...roof.wall, base].map((g) => [g, mats[0]])]) {
        const o = new THREE.Mesh(geo, mat);
        o.castShadow = o.receiveShadow = true;
        landing.add(o);
    }
    landing.position.set(ROOF[0] + 0.9, ROOF[1] - 1.04, ROOF[2] - 0.3); // the plane's spine rests on the slates
    s.scene.add(landing);
    for (const [geo, mat] of [...ch.wall.map((g) => [g, pics.of("Brick" + wet)]), ...ch.clay.map((g) => [g, mats[2]])]) {
        const o = new THREE.Mesh(geo, mat);
        o.castShadow = o.receiveShadow = true;
        s.scene.add(o);
    }
    // The ground, at street level. Over the culvert's run behind the lane's end wall it is a strip of its own: the pipe dips below
    // street level there, and seen from inside the pipe the ground cut across it as a flat grey floor. Once the camera is down in the
    // lane (below the wall's top) that strip can only be seen through the pipe, so from then on it is not drawn.
    const groundCol = dawn ? 0x7a828b : 0x0d1322;
    const [gx0, gx1, gz0, gz1] = [LANE_X - 0.65, LANE_X + 0.65, OUTLET[2] - 0.3, END_Z]; // the strip over the pipe
    s.box([200, 0.1, 140 + gz0], [0, -9, (-140 + gz0) / 2], groundCol);
    s.box([200, 0.1, 60 - gz1], [0, -9, (60 + gz1) / 2], groundCol);
    s.box([100 + gx0, 0.1, gz1 - gz0], [(-100 + gx0) / 2, -9, (gz0 + gz1) / 2], groundCol);
    s.box([100 - gx1, 0.1, gz1 - gz0], [(100 + gx1) / 2, -9, (gz0 + gz1) / 2], groundCol);
    const overPipe = s.box([gx1 - gx0, 0.1, gz1 - gz0], [(gx0 + gx1) / 2, -9, (gz0 + gz1) / 2], groundCol);
    // The moon's light, with shadows. Its shadow box follows the camera, so the roofs near it shade each other.
    const sun = new THREE.DirectionalLight(dawn ? 0xe6e2da : 0x9fb6e8, dawn ? 0.6 : 1.1);
    const toLight = new THREE.Vector3(...(dawn ? [-6, 9, -4] : MOON)).normalize();
    // Dawn is overcast: its shadow is soft, but it still sets the letter down on the slates.
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 1, far: 90 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
    if (dawn)
        sun.shadow.radius = 6;
    s.scene.add(sun, sun.target);
    let rain = null;
    const street = dawn ? makeStreet(THREE, pics) : null;
    if (street)
        s.scene.add(street.group);
    if (!dawn) {
        // The lamp's light reaches a little way out of the window.
        const sill = new THREE.PointLight(0xffa868, 1.0, 5, 2);
        sill.position.set(-0.1, 0.4, -0.2);
        s.scene.add(sill);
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
    else {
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
            const wrap = (v, mid, size) => mid + ((((v - mid) % size) + size * 1.5) % size) - size / 2;
            for (let i = 0; i < n; i++) {
                const x = wrap(((i * 73.13) % 97) * 0.13, c.x, 8);
                const z = wrap(((i * 41.77) % 89) * 0.17, c.z - 3, 9);
                const y = wrap(((i * 17.39) % 71) * 0.1 - t * 7.5, c.y, 6);
                rp.set([x, y, z, x - 0.02, y + 0.26, z], i * 6);
            }
            ra.needsUpdate = true;
        };
    }
    const ahead = new THREE.Vector3();
    return {
        s,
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
            street?.update(time, s.camera);
            overPipe.visible = t < IN_LANE;
        },
    };
}
/** The sky's light for shiny surfaces: the same dome, blurred, as an environment. */
function skyLight(THREE, r, dawn) {
    const sc = new THREE.Scene();
    sc.add(dawn ? skyDome(THREE, 0x7c8792, 0x98a2ad, [0, 0.3, -1], 0x101010) : skyDome(THREE, 0x05080f, 0x1d2c4c, MOON, 0x1a2848));
    const pm = new THREE.PMREMGenerator(r);
    const tex = pm.fromScene(sc, 0.02).texture;
    pm.dispose();
    return tex;
}
// ---- the stage's sides and the two changes ----
function screen(ctx, frag, uniforms) {
    const THREE = ctx.THREE;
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
        u: mat.uniforms,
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
function lens(sets, b) {
    for (const s of sets) {
        s.camera.aspect = b.w / b.h;
        s.camera.updateProjectionMatrix();
    }
}
export function makeRoomSide(ctx, models, pics, town) {
    const room = makeRoom(ctx.THREE, models, pics);
    room.at(0);
    let t = 0;
    return {
        camera: room.s.camera,
        update() { },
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
            r.shadowMap.type = ctx.THREE.PCFShadowMap;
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
/** True when the browser draws in software (SwiftShader, llvmpipe): the headless checks do. */
function softwareDrawing(r) {
    const gl = r.getContext();
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const name = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    return /swiftshader|llvmpipe|software/i.test(name);
}
/** The room behind the cottage door: it draws the letter once it is through. */
const IN_ROOM = 36;
const STRADDLE = 0.4; // more than half the sheet's length: within this of the door, part of it is on each side
const inRoom = (t, z) => t > IN_ROOM && z > DOOR.z - 0.04;
export function makeFlightSide(ctx, pics, kit) {
    const THREE = ctx.THREE;
    const night = makeTown(THREE, false, pics, skyLight(THREE, ctx.renderer, false));
    const dawn = makeTown(THREE, true, pics, skyLight(THREE, ctx.renderer, true));
    const coast = makeCoast(THREE, pics);
    const room2 = makeRoom2(THREE, pics, kit);
    const coastAt = (t, time) => {
        pose(coast.s, t);
        coast.at(t, time);
        const g = coast.s.letter.group;
        // While it slides under the door both places draw it, each its own side: the coast's gap hides the part already inside and
        // the room shows it through that gap. (Handing it over at its middle cut the sheet in two, then popped.)
        g.visible = g.position.z <= OUTLET[2] && !(t > IN_ROOM && g.position.z - STRADDLE > DOOR.z);
        onSwell(g.position, g.quaternion, time, ease(t, AT_SEA[0], AT_SEA[0] + 0.6) * (1 - ease(t, AT_SEA[1] - 0.5, AT_SEA[1])), THREE);
    };
    const roomAt = (t) => {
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
    const warmUp = (list, sync) => {
        const r = ctx.renderer;
        const { enabled, type } = r.shadowMap;
        const was = r.getRenderTarget();
        r.shadowMap.enabled = true;
        r.shadowMap.type = THREE.PCFShadowMap;
        for (const [one, at] of list) {
            at();
            if (sync)
                r.compile(one.s.scene, one.s.camera);
            r.setRenderTarget(warm);
            r.render(one.s.scene, one.s.camera);
        }
        r.setRenderTarget(was);
        r.shadowMap.enabled = enabled;
        r.shadowMap.type = type;
    };
    const later = [[dawn, () => dawn.at(12, 0)], [coast, () => coastAt(30, 0)], [room2, () => roomAt(42)]];
    let built = "no";
    if (softwareDrawing(ctx.renderer))
        warmUp([[night, () => night.at(6, 0)]], true);
    else {
        coast.envs(ctx.renderer);
        warmUp([[night, () => night.at(6, 0)], ...later], true);
        built = "warm";
    }
    const build = () => {
        built = "building";
        coast.envs(ctx.renderer);
        for (const [, at] of later)
            at();
        void Promise.all(later.map(([one]) => ctx.renderer.compileAsync(one.s.scene, one.s.camera))).then(() => {
            built = "ready";
        });
    };
    let t = TAKE;
    let tn = null;
    let td = null;
    // Night stays on the spine's leading side, dawn on its trailing side. No blend: each pixel is one or the other.
    // Where the front place drew alpha 0 (an opening), the place behind it shows.
    const layer = screen(ctx, "void main(){ vec4 a = texture2D(uA, vUv); vec4 b = texture2D(uB, vUv); gl_FragColor = vec4(a.rgb * a.a + b.rgb * (1.0 - a.a), 1.0); }", {});
    const wipe = screen(ctx, "uniform vec4 uL; void main(){ vec2 d = uL.xy - uL.zw; vec2 q = vUv - uL.zw; float side = d.x * q.y - d.y * q.x; gl_FragColor = side > 0.0 ? texture2D(uB, vUv) : texture2D(uA, vUv); }", { uL: { value: new THREE.Vector4() } });
    const before = ctx.renderer.getRenderTarget();
    for (const q of [layer, wipe])
        q.draw(warm);
    ctx.renderer.setRenderTarget(before);
    return {
        camera: night.s.camera,
        behind(target, at) {
            night.at(at, at);
            ctx.renderer.setRenderTarget(target);
            ctx.renderer.render(night.s.scene, night.s.camera);
        },
        // Rain and sea move with the take's own clock, not the page's: going forward the two run together, and a frame of the take
        // is then the same picture whichever way it is reached (the gate's reverse-mirror plays it backward).
        update() {
            if (built === "no" && t > 1 && t < TAKE)
                build();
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
            if (built === "ready") {
                warmUp(later, false);
                built = "warm";
                // The warm-up posed them at other moments; put them back where they are now.
                dawn.at(t, t);
                coastAt(t, t);
                roomAt(t);
            }
            // Shadows are on for this draw only; the stage's own setting is put back.
            const { enabled, type } = r.shadowMap;
            r.shadowMap.enabled = true;
            r.shadowMap.type = THREE.PCFShadowMap;
            const done = () => {
                r.shadowMap.enabled = enabled;
                r.shadowMap.type = type;
            };
            const w = target.width;
            const h = target.height;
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
            // Which places are on screen. An opening (the pipe's outlet, the gap under the door) shows the next place through it.
            let front = null;
            let back = null;
            if (t <= PASS.from)
                front = night;
            else if (t < PASS.swap) {
                const [a, b] = two(night, dawn);
                wipe.u["uA"].value = a.texture;
                wipe.u["uB"].value = b.texture;
                wipe.u["uL"].value.set(...spine(THREE, night.s));
                wipe.draw(target);
                done();
                return;
            }
            else if (cz > END_Z + 3)
                front = dawn;
            else if (cz > OUTLET[2] + 0.06 && t < IN_ROOM)
                [front, back] = [dawn, coast];
            else if (inRoom(t, cz))
                front = room2;
            else if (t > 30)
                [front, back] = [coast, room2];
            else
                front = coast;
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
        },
        dispose() {
            for (const one of [night, dawn, coast, room2])
                one.s.letter.dispose();
        },
    };
}
/** The window: wherever the room has nothing (its opening), the next place shows through, seen by the same camera. */
export const through = {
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
                q.u["hasA"].value = A && p * TAKE < ROOM_LEFT ? 1 : 0;
                q.draw(out);
            },
        };
    },
};
