import { makePaper } from "./paper.js";
/** The take's vertical field of view, in degrees (every place's camera). */
export const FOV = 38;
const mix = (a, b, k) => a + (b - a) * k;
export class Set3 {
    scene;
    camera;
    letter;
    /** `?look=real`: the letter is paper-sized out of doors and the camera flies close to it (take.ts realScale). */
    real;
    THREE;
    constructor(THREE, bg, hemi, skin, real = false) {
        this.THREE = THREE;
        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(bg);
        this.camera = new THREE.PerspectiveCamera(FOV, 1.6, 0.05, 80);
        this.scene.add(this.camera, new THREE.HemisphereLight(...hemi));
        this.real = real;
        this.letter = makePaper(THREE, skin, real);
        this.scene.add(this.letter.group);
    }
    mat(hex, glow = 0) {
        return new this.THREE.MeshStandardMaterial({ color: hex, roughness: 0.9, flatShading: true, emissive: hex, emissiveIntensity: glow });
    }
    mesh(geo, m, at, rot = [0, 0, 0]) {
        const o = new this.THREE.Mesh(geo, typeof m === "number" ? this.mat(m) : m);
        o.position.set(...at);
        o.rotation.set(...rot);
        this.scene.add(o);
        return o;
    }
    box(size, at, m = 0x8a8a8a, rot = [0, 0, 0]) {
        return this.mesh(new this.THREE.BoxGeometry(...size), m, at, rot);
    }
    look(eye, at) {
        this.camera.position.set(...eye);
        this.camera.lookAt(...at);
        this.camera.updateMatrixWorld();
    }
    world(p, r, s) {
        return { p: new this.THREE.Vector3(...p), q: new this.THREE.Quaternion().setFromEuler(new this.THREE.Euler(...r, "YXZ")), s };
    }
    /** A pose given in the camera's own space: the same numbers put the letter at the same place in two pictures. */
    seen(p, r, s) {
        const w = this.world(p, r, s);
        w.p.applyQuaternion(this.camera.quaternion).add(this.camera.position);
        w.q.premultiply(this.camera.quaternion);
        return w;
    }
    mixPose(a, b, k) {
        return { p: a.p.clone().lerp(b.p, k), q: a.q.clone().slerp(b.q, k), s: mix(a.s, b.s, k) };
    }
    put(p, fold) {
        this.letter.group.position.copy(p.p);
        this.letter.group.quaternion.copy(p.q);
        this.letter.group.scale.setScalar(p.s);
        this.letter.set(fold);
    }
}
