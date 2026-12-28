import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { blurRadius, focusDistance, subjectBox, subjectInFrame } from "../../src/lens/focus.ts";

/** A camera at (0, 0, 5), turned a quarter to the left, so it looks down -x: a distance along its axis is not a distance along z. */
function shot(at: [number, number, number]): { t: number; camera: THREE.PerspectiveCamera; subject: THREE.Object3D } {
  const camera = new THREE.PerspectiveCamera(40, 1.5, 0.1, 50);
  camera.position.set(0, 0, 5);
  camera.rotation.y = Math.PI / 2;
  const subject = new THREE.Object3D();
  subject.position.set(...at);
  return { t: 0, camera, subject };
}

describe("lens focus", () => {
  it("the blur radius is 0 at the focus and grows away from it", () => {
    expect(blurRadius(0.01, 4, 4)).toBe(0);
    expect(blurRadius(0.01, 4, 8)).toBeCloseTo(0.005);
    expect(blurRadius(0.01, 4, 2)).toBeCloseTo(0.01);
  });

  it("focuses on the subject's distance along the camera's axis", () => {
    // 6 along the axis, 1 to the side: the straight line to it is longer.
    expect(focusDistance(shot([-6, 0, 6]))).toBeCloseTo(6);
  });

  it("focuses on a point or a distance in the subject's place, and moves by the offset", () => {
    const s = shot([-6, 0, 5]);
    expect(focusDistance({ ...s, focus: { at: [-3, 1, 5] } })).toBeCloseTo(3);
    expect(focusDistance({ ...s, focus: { distance: 12 } })).toBe(12);
    expect(focusDistance({ ...s, offset: 1.5 })).toBeCloseTo(9);
  });

  it("holds the focus at least 0.05 away, before the offset", () => {
    expect(focusDistance(shot([3, 0, 5]))).toBe(0.05);
    expect(focusDistance({ ...shot([3, 0, 5]), offset: 2 })).toBe(0.1);
  });

  it("follows a subject inside a parent that moved and has not been drawn", () => {
    const s = shot([-1, 0, 5]);
    const parent = new THREE.Group();
    parent.position.x = -4;
    parent.add(s.subject);
    expect(focusDistance(s)).toBeCloseTo(5);
  });

  it("the subject is in the frame when its centre is, and nothing hides it", () => {
    const inFrame = (at: [number, number, number]): boolean => {
      const s = shot(at);
      return subjectInFrame(s.camera, s.subject);
    };
    expect(inFrame([-6, 0, 5])).toBe(true);
    expect(inFrame([6, 0, 5])).toBe(false);
    expect(inFrame([-6, 4, 5])).toBe(false);
    expect(inFrame([-60, 0, 5])).toBe(false);
    const s = shot([-6, 0, 5]);
    const parent = new THREE.Group();
    parent.add(s.subject);
    parent.visible = false;
    expect(subjectInFrame(s.camera, s.subject)).toBe(false);
  });
});

describe("the subject's box", () => {
  /** A 2 x 4 x 6 block: with the box's 0.02 of room, 1.02, 2.02 and 3.02 each way from its centre. */
  const block = (): THREE.Mesh => new THREE.Mesh(new THREE.BoxGeometry(2, 4, 6));
  const close = (b: THREE.Box3, min: number[], max: number[]): void => {
    b.min.toArray().forEach((v, i) => expect(v, `min ${i}`).toBeCloseTo(min[i]!, 5));
    b.max.toArray().forEach((v, i) => expect(v, `max ${i}`).toBeCloseTo(max[i]!, 5));
  };
  const boxOf = (o: THREE.Object3D): THREE.Box3 => subjectBox(o, new THREE.Box3());

  it("is its meshes' own points, wherever the subject stands, when they have no transform of their own", () => {
    const mesh = block();
    mesh.position.set(5, -3, 2);
    mesh.rotation.y = 0.7;
    mesh.scale.setScalar(3);
    close(boxOf(mesh), [-1.02, -2.02, -3.02], [1.02, 2.02, 3.02]);
    const group = new THREE.Group();
    group.position.set(5, -3, 2);
    group.rotation.y = 0.7;
    group.add(new THREE.Group().add(block()));
    close(boxOf(group), [-1.02, -2.02, -3.02], [1.02, 2.02, 3.02]);
  });

  it("takes a mesh inside a group where it stands, moved, turned and scaled", () => {
    const group = new THREE.Group();
    group.position.set(5, -3, 2);
    group.rotation.y = 0.7;
    const arm = new THREE.Group();
    arm.position.x = 10;
    const mesh = block();
    mesh.scale.setScalar(2);
    mesh.rotation.z = Math.PI / 2;
    group.add(arm.add(mesh));
    // The quarter turn swaps x and y: 4, 2 and 6 each way, 10 along x.
    close(boxOf(group), [5.98, -2.02, -6.02], [14.02, 2.02, 6.02]);
  });

  it("leaves out what is hidden and geometry with no `position`", () => {
    const group = new THREE.Group();
    const hidden = block();
    hidden.position.x = 50;
    hidden.visible = false;
    const shade = new THREE.Mesh(new THREE.BufferGeometry().setAttribute("corner", new THREE.Float32BufferAttribute([-90, -90, 90, 90], 2)));
    group.add(block(), hidden, shade);
    close(boxOf(group), [-1.02, -2.02, -3.02], [1.02, 2.02, 3.02]);
  });

  it("holds no point when there is nothing to see: hidden, or scaled to nothing", () => {
    const hidden = block();
    hidden.visible = false;
    const nothing = block();
    nothing.scale.setScalar(0);
    // Inside out, and real numbers: the shader's comparisons with NaN are not to be relied on.
    for (const o of [hidden, nothing]) close(boxOf(o), [0.98, 0.98, 0.98], [-0.98, -0.98, -0.98]);
  });
});
