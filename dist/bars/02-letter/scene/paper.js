import { makeRealPaper } from "./realpaper.js";
export const LEN = 1.294; // US letter, the sheet is 1 wide
const H = LEN / 2;
const DEG = Math.PI / 180;
export const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const ease = (t, a, b) => {
    const x = clamp01((t - a) / (b - a));
    return x * x * x * (x * (x * 6 - 15) + 10);
};
function planeForm() {
    const c = 0.13;
    const at = (x, z) => [x, 0, z - H];
    const flat = [at(0, 0), at(0, LEN)];
    const polys = [];
    const ops = [[], [], []];
    for (const s of [1, -1]) {
        const o = flat.length; // a b d e f g
        flat.push(at(s * c, c), at(s * c, LEN), at(s * 0.5, 0.5), at(s * 0.5, LEN), at(s * 0.5, 0), at(s * 0.5, c));
        const [a, b, d, e, f, g] = [o, o + 1, o + 2, o + 3, o + 4, o + 5];
        polys.push([0, a, b, 1], [a, d, e, b], [0, f, g, a], [a, g, d]);
        ops[0].push({ move: [f, g], axis: [0, d], angle: s * 176 * DEG, from: 0, to: 0.42 });
        ops[1].push({ move: [a, b, d, e, f, g], axis: [0, 1], angle: s * 82 * DEG, from: 0.36, to: 0.72 });
        ops[2].push({ move: [d, e], axis: [a, b], angle: -s * 72 * DEG, from: 0.66, to: 1 });
    }
    return { flat, polys, ops: ops.flat() };
}
function boatForm() {
    // bow stern K1 K2, then per side: M T1 C1 T2 C2
    const flat = [[0, 0, -H], [0, 0, H], [0, 0, -0.3], [0, 0, 0.3]];
    const goal = [[0, 0.3, -0.72], [0, 0.3, 0.72], [0, 0, -0.32], [0, 0, 0.32]];
    const polys = [];
    for (const s of [1, -1]) {
        const o = flat.length;
        flat.push([s * 0.5, 0, 0], [s * 0.22, 0, -H], [s * 0.5, 0, -H], [s * 0.22, 0, H], [s * 0.5, 0, H]);
        goal.push([s * 0.27, 0.22, 0], [s * 0.03, 0.14, -0.3], [s * 0.012, 0.62, -0.02], [s * 0.03, 0.14, 0.3], [s * 0.012, 0.62, 0.02]);
        const [m, t1, c1, t2, c2] = [o, o + 1, o + 2, o + 3, o + 4];
        polys.push([0, m, 2], [2, m, 3], [3, m, 1], [0, t1, m], [t1, c1, m], [1, t2, m], [t2, c2, m]);
    }
    return { flat, polys, goal };
}
function halfForm() {
    const flat = [[-0.5, 0, -H], [0.5, 0, -H], [-0.5, 0, 0], [0.5, 0, 0], [-0.5, 0, H], [0.5, 0, H]];
    return { flat, polys: [[0, 1, 3, 2], [2, 3, 5, 4]], ops: [{ move: [0, 1], axis: [2, 3], angle: 178 * DEG, from: 0, to: 1 }] };
}
/** With a `skin` the sheet shows its two pictures (the written side up) and no drawn creases. `real`: the fine, bent sheet of
 * `?look=real` (realpaper.ts). */
export function makePaper(THREE, skin, real = false) {
    if (real && skin)
        return makeRealPaper(THREE, skin, { plane: planeForm(), boat: boatForm(), half: halfForm() });
    const group = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: 0xf3ead8, roughness: 0.7, side: THREE.DoubleSide, flatShading: true, emissive: 0x6b6456, emissiveIntensity: 0.35 });
    // Each face carries colour, normal and roughness pictures; `roughness: 1` leaves the roughness picture in charge.
    const faceOf = (set, side) => new THREE.MeshStandardMaterial({ map: set.color, normalMap: set.normal, roughnessMap: set.rough, roughness: 1, side, flatShading: true });
    const faces = skin ? [faceOf(skin.front, THREE.FrontSide), faceOf(skin.back, THREE.BackSide)] : [mat];
    const ink = new THREE.LineBasicMaterial({ color: 0x8f8573 });
    const forms = { plane: planeForm(), boat: boatForm(), half: halfForm() };
    const built = {};
    for (const name of ["plane", "boat", "half"]) {
        const f = forms[name];
        const pos = new Float32Array(f.flat.flat());
        const attr = new THREE.BufferAttribute(pos, 3);
        const geo = new THREE.BufferGeometry();
        const lines = new THREE.BufferGeometry();
        const idx = [];
        const edge = [];
        for (const q0 of f.polys) {
            // Wind every face so its written side is up when the sheet lies flat.
            let turn = 0;
            for (let i = 0; i < q0.length; i++) {
                const u = f.flat[q0[i]];
                const w = f.flat[q0[(i + 1) % q0.length]];
                turn += u[2] * w[0] - u[0] * w[2];
            }
            const p = turn >= 0 ? q0 : [...q0].reverse();
            for (let i = 1; i + 1 < p.length; i++)
                idx.push(p[0], p[i], p[i + 1]);
            for (let i = 0; i < p.length; i++)
                edge.push(p[i], p[(i + 1) % p.length]);
        }
        geo.setAttribute("position", attr);
        geo.setAttribute("uv", new THREE.Float32BufferAttribute(f.flat.flatMap((v) => [v[0] + 0.5, 0.5 - v[2] / LEN]), 2));
        geo.setIndex(idx);
        geo.computeVertexNormals();
        lines.setAttribute("position", attr);
        lines.setIndex(edge);
        const node = new THREE.Group();
        const seg = new THREE.LineSegments(lines, ink);
        seg.frustumCulled = false;
        if (!skin)
            node.add(seg);
        for (const m of faces) {
            const mesh = new THREE.Mesh(geo, m);
            mesh.frustumCulled = false;
            mesh.castShadow = mesh.receiveShadow = true;
            node.add(mesh);
        }
        group.add(node);
        built[name] = { f, pos, attr, geo, lines, node };
    }
    const q = new THREE.Quaternion();
    const ax = new THREE.Vector3();
    const o = new THREE.Vector3();
    const v = new THREE.Vector3();
    const set = (fold) => {
        for (const n of ["plane", "boat", "half"])
            built[n].node.visible = n === fold.form;
        const b = built[fold.form];
        const k = clamp01(fold.k);
        b.f.flat.forEach((p, i) => {
            const g = b.f.goal?.[i];
            if (!g)
                return b.pos.set(p, i * 3);
            const e = ease(k, 0, 1);
            const up = Math.sin(Math.PI * e) * 0.25 * Math.hypot(g[0] - p[0], g[2] - p[2]);
            b.pos.set([p[0] + (g[0] - p[0]) * e, p[1] + (g[1] - p[1]) * e + up, p[2] + (g[2] - p[2]) * e], i * 3);
        });
        for (const op of b.f.ops ?? []) {
            const e = ease(k, op.from, op.to);
            if (e <= 0)
                continue;
            o.fromArray(b.pos, op.axis[0] * 3);
            ax.fromArray(b.pos, op.axis[1] * 3).sub(o).normalize();
            q.setFromAxisAngle(ax, op.angle * e);
            for (const i of op.move)
                v.fromArray(b.pos, i * 3).sub(o).applyQuaternion(q).add(o).toArray(b.pos, i * 3);
        }
        b.attr.needsUpdate = true;
    };
    set({ form: "half", k: 0 });
    return {
        group,
        set,
        // With a skin the pictures are multiplied by `hex` (white leaves them as drawn).
        tint: (hex) => {
            for (const m of skin ? faces : [mat])
                m.color.setHex(hex);
        },
        dispose() {
            for (const b of Object.values(built)) {
                b.geo.dispose();
                b.lines.dispose();
            }
            for (const m of new Set([mat, ...faces]))
                m.dispose();
            ink.dispose();
        },
    };
}
