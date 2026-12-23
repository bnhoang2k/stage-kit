// The place kit every part of the take builds on: one scene with its own camera, hemisphere light, optional sun and the letter, plus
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
  constructor(THREE: typeof T, bg: number, hemi: [number, number, number], sun?: { at: V; color: number; i: number }, skin?: Skin, real = false) {
    this.THREE = THREE;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(bg);
    this.camera = new THREE.PerspectiveCamera(FOV, 1.6, 0.05, 80);
    this.scene.add(this.camera, new THREE.HemisphereLight(...hemi));
    if (sun) {
      const l = new THREE.DirectionalLight(sun.color, sun.i);
      l.position.set(...sun.at);
      this.scene.add(l);
    }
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
  flat(hex: number): T.MeshBasicMaterial {
    return new this.THREE.MeshBasicMaterial({ color: hex });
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
  water(size: number, hex: number, amp: number, len: number, speed: number, glow = 0.12): (t: number) => void {
    const n = 56;
    const geo = new this.THREE.PlaneGeometry(size, size, n, n).rotateX(-Math.PI / 2);
    const pos = geo.attributes["position"] as T.BufferAttribute;
    this.mesh(geo, this.mat(hex, glow), [0, 0, 0]);
    return (t) => {
      for (let i = 0; i < pos.count; i++) pos.setY(i, wave(pos.getX(i), pos.getZ(i), t, amp, len, speed));
      pos.needsUpdate = true;
    };
  }
}
const wave = (x: number, z: number, t: number, amp: number, len: number, sp: number): number =>
  amp * (Math.sin((x * 0.9 + z * 1.3) / len + t * sp) * 0.6 + Math.sin((x * 1.7 - z * 0.8) / len - t * sp * 1.3) * 0.4);
