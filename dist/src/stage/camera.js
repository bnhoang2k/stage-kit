import * as THREE from "three";
/** The camera's matrices in doubles, before any rounding to float32. The world matrix is brought up to date through the parents first. */
export function cameraMatrices(camera) {
    camera.updateWorldMatrix(true, false);
    const view = camera.matrixWorld.clone().invert();
    const inverseViewProjection = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, view).invert();
    return { view, projection: camera.projectionMatrix.clone(), inverseViewProjection };
}
const IDENTITY = new THREE.Matrix4().elements;
/** A `ViewCamera` to fill. Its arrays and boxes are reused by every `readCamera` that is given it. */
export function makeViewCamera() {
    return {
        view: new Float32Array(16),
        projection: new Float32Array(16),
        inverseViewProjection: new Float32Array(16),
        eye: [0, 0, 0],
        boxPx: { x: 0, y: 0, w: 0, h: 0 },
        boxCss: { x: 0, y: 0, w: 0, h: 0 },
        dpr: 1,
        q: 1,
    };
}
/**
 * Reads `camera` into `into` (a fresh `ViewCamera` when none is given) and returns it. A scene with no camera gets identity matrices and
 * the eye at the origin. The camera's whole parent chain is brought up to date first, so a camera moved in `update`, or under a moved
 * rig, reads true before it has rendered. The product and the inverse are taken in doubles and rounded once.
 * Passing the same `into` each time allocates nothing; the values are those of the latest read.
 */
export function readCamera(camera, frame, into = makeViewCamera()) {
    const { boxCss, dpr, q } = frame;
    Object.assign(into.boxCss, boxCss);
    into.boxPx.x = boxCss.x * dpr;
    into.boxPx.y = boxCss.y * dpr;
    into.boxPx.w = boxCss.w * dpr;
    into.boxPx.h = boxCss.h * dpr;
    into.dpr = dpr;
    into.q = q;
    if (!camera) {
        into.view.set(IDENTITY);
        into.projection.set(IDENTITY);
        into.inverseViewProjection.set(IDENTITY);
        into.eye[0] = 0;
        into.eye[1] = 0;
        into.eye[2] = 0;
        return into;
    }
    const m = cameraMatrices(camera);
    into.view.set(m.view.elements);
    into.projection.set(m.projection.elements);
    into.inverseViewProjection.set(m.inverseViewProjection.elements);
    const e = camera.matrixWorld.elements;
    into.eye[0] = e[12];
    into.eye[1] = e[13];
    into.eye[2] = e[14];
    return into;
}
