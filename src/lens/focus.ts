import * as THREE from "three";
import type { Shot } from "./types.js";

const point = new THREE.Vector3();
const eye = new THREE.Vector3();
const inverse = new THREE.Matrix4();
const local = new THREE.Matrix4();

/** How far a world point is along the camera's axis: less than 0 behind it. */
function along(camera: THREE.PerspectiveCamera, p: THREE.Vector3): number {
  camera.updateWorldMatrix(true, false);
  const e = camera.matrixWorld.elements;
  p.sub(eye.setFromMatrixPosition(camera.matrixWorld));
  return -(p.x * e[8]! + p.y * e[9]! + p.z * e[10]!);
}

function centre(subject: THREE.Object3D): THREE.Vector3 {
  subject.updateWorldMatrix(true, false);
  return point.setFromMatrixPosition(subject.matrixWorld);
}

/** The subject's distance along the camera's axis: less than 0 behind it. */
export function subjectDistance(camera: THREE.PerspectiveCamera, subject: THREE.Object3D): number {
  return along(camera, centre(subject));
}

/** The distance along the camera's axis that is sharp: at least 0.05 to what the shot focuses on, times its `offset`. */
export function focusDistance(shot: Shot): number {
  const f = shot.focus;
  const d = f === undefined ? subjectDistance(shot.camera, shot.subject) : "at" in f ? along(shot.camera, point.set(...f.at)) : f.distance;
  return Math.max(d, 0.05) * (shot.offset ?? 1);
}

/** The blur disc's radius at distance `z`, as a share of the frame's height. The shader's own formula (`MOVE` in shaders.ts), before its cap. */
export function blurRadius(aperture: number, focus: number, z: number): number {
  return aperture * Math.abs(1 - focus / Math.max(z, 1e-3));
}

/** The subject's centre is in the camera's frame, and neither it nor a parent is hidden. */
export function subjectInFrame(camera: THREE.PerspectiveCamera, subject: THREE.Object3D): boolean {
  for (let o: THREE.Object3D | null = subject; o; o = o.parent) if (!o.visible) return false;
  const z = subjectDistance(camera, subject);
  // Checked first: a point behind the camera projects into the frame as if it stood before it.
  if (z < camera.near || z > camera.far) return false;
  const p = centre(subject).project(camera);
  return Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1;
}

/**
 * The box round every visible mesh of the subject, in the subject's own frame, with a little room: a point in it moves with the subject. A mesh
 * counts where it stands inside the subject; one whose geometry has no `position` is left out. With nothing to see, a box no point is in.
 */
export function subjectBox(subject: THREE.Object3D, into: THREE.Box3): THREE.Box3 {
  subject.updateWorldMatrix(true, true);
  into.makeEmpty();
  // A subject scaled to nothing has no frame to measure in: every point of the world would land on its origin, inside the box.
  if (subject.matrixWorld.determinant() !== 0) {
    inverse.copy(subject.matrixWorld).invert();
    subject.traverseVisible((o) => {
      const p = (o as THREE.Mesh).isMesh ? ((o as THREE.Mesh).geometry.getAttribute("position") as THREE.BufferAttribute | undefined) : undefined;
      if (!p) return;
      local.multiplyMatrices(inverse, o.matrixWorld);
      for (let i = 0; i < p.count; i++) into.expandByPoint(point.fromBufferAttribute(p, i).applyMatrix4(local));
    });
  }
  if (into.isEmpty()) into.set(point.set(1, 1, 1), eye.set(-1, -1, -1));
  return into.expandByScalar(0.02);
}
