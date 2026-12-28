// The place kit every part of the take builds on: one scene with its own camera, hemisphere light and the letter, plus
// small helpers to add boxes and pose the letter. Every look number in the bar is by eye (notes.md).
import type * as T from "three";
import { makePaper, type Fold, type Paper } from "./paper.js";
import type { Skin } from "./surfaces.js";

/** The take's vertical field of view, in degrees (every place's camera). */
export const FOV = 38;
export type Pose = { p: T.Vector3; q: T.Quaternion; s: number };
type V = [number, number, number];
const mix = (a: number, b: number, k: number): number => a + (b - a) * k;

export class Set3 {
  scene: T.Scene;
  camera: T.PerspectiveCamera;
  letter: Paper;
  /** `?look=real`: the letter is paper-sized out of doors and the camera flies close to it (take.ts realScale). */
  real: boolean;
  readonly THREE: typeof T;
  constructor(THREE: typeof T, bg: number, hemi: [number, number, number], skin?: Skin, real = false) {
    this.THREE = THREE;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(bg);
    this.camera = new THREE.PerspectiveCamera(FOV, 1.6, 0.05, 80);
    this.scene.add(this.camera, new THREE.HemisphereLight(...hemi));
    this.real = real;
    this.letter = makePaper(THREE, skin, real);
    this.scene.add(this.letter.group);
  }
  mat(hex: number, glow = 0): T.MeshStandardMaterial {
    return new this.THREE.MeshStandardMaterial({ color: hex, roughness: 0.9, flatShading: true, emissive: hex, emissiveIntensity: glow });
  }
  mesh(geo: T.BufferGeometry, m: T.Material | number, at: V, rot: V = [0, 0, 0]): T.Mesh {
    const o = new this.THREE.Mesh(geo, typeof m === "number" ? this.mat(m) : m);
    o.position.set(...at);
    o.rotation.set(...rot);
    this.scene.add(o);
    return o;
  }
  box(size: V, at: V, m: T.Material | number = 0x8a8a8a, rot: V = [0, 0, 0]): T.Mesh {
    return this.mesh(new this.THREE.BoxGeometry(...size), m, at, rot);
  }
  look(eye: V, at: V): void {
    this.camera.position.set(...eye);
    this.camera.lookAt(...at);
    this.camera.updateMatrixWorld();
  }
  world(p: V, r: V, s: number): Pose {
    return { p: new this.THREE.Vector3(...p), q: new this.THREE.Quaternion().setFromEuler(new this.THREE.Euler(...r, "YXZ")), s };
  }
  /** A pose given in the camera's own space: the same numbers put the letter at the same place in two pictures. */
  seen(p: V, r: V, s: number): Pose {
    const w = this.world(p, r, s);
    w.p.applyQuaternion(this.camera.quaternion).add(this.camera.position);
    w.q.premultiply(this.camera.quaternion);
    return w;
  }
  mixPose(a: Pose, b: Pose, k: number): Pose {
    return { p: a.p.clone().lerp(b.p, k), q: a.q.clone().slerp(b.q, k), s: mix(a.s, b.s, k) };
  }
  put(p: Pose, fold: Fold): void {
    this.letter.group.position.copy(p.p);
    this.letter.group.quaternion.copy(p.q);
    this.letter.group.scale.setScalar(p.s);
    this.letter.set(fold);
  }
}
