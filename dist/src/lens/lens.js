/**
 * A camera lens for a scene: passes over what the scene has drawn, inside its own render. The focus sits on the shot's subject, and the shutter
 * blurs by the camera's and the subject's own moves. Light shafts through the air, surfaces that nearly touch darken where they meet, bright lights get a
 * warm glow, and the frame's edges are a little soft and fringed.
 *
 * It keeps nothing from earlier frames: the shutter's blur is worked out from where the camera and the subject are half a shutter before and after
 * this moment (`LensOptions.at`), so a frame is the same picture played, reversed or sought.
 *
 * Where the stage has no targets that hold light above 1, it draws the scene's picture as it is.
 *
 * Use: draw a place into `layer("main", w, h)`, then `draw(target, shot)`. Tone, bloom, grain, vignette and all colour are the finishing pass's.
 */
import * as THREE from "three";
import { FULL_VERT, createQuad } from "../stage/composite.js";
import { blurRadius, focusDistance, subjectBox, subjectDistance, subjectInFrame } from "./focus.js";
import { AIR, CALM, COPY, DISC, HALO, LAST, LENS_SAMPLES, MOVE, PLATE, SMEAR, SPILL } from "./shaders.js";
/** The largest blur disc's radius, as a share of the frame's height. */
const MAX_BLUR = 0.02;
/** How far away the contact darkening has faded out, as a multiple of its reach: it is then too small to see. */
const CONTACT_FAR = 90;
/** How far the halation reaches, as a share of the frame's height, and the light it starts at. */
const HALO_REACH = 0.02;
const HALO_CUT = 1.1;
export function createLens(ctx, opts = {}) {
    const r = ctx.renderer;
    const cam = { uC: { value: new THREE.Vector3() }, uF: { value: new THREE.Vector3() }, uR: { value: new THREE.Vector3() }, uU: { value: new THREE.Vector3() } };
    const dof = { value: new THREE.Vector3() };
    const quad = createQuad();
    const pass = (fragmentShader, uniforms) => {
        // Last, so no uniform of the scene's own hook takes their place.
        const own = { ...uniforms, uS: { value: null }, uPx: { value: new THREE.Vector2() } };
        const material = new THREE.ShaderMaterial({ vertexShader: FULL_VERT, fragmentShader, uniforms: own, depthTest: false, depthWrite: false, blending: THREE.NoBlending });
        return { material, u: own };
    };
    const tex = () => ({ value: null });
    const mat = () => ({ value: new THREE.Matrix4() });
    const plate = pass(PLATE, { uDepth: tex(), uNF: { value: new THREE.Vector2() } });
    const move = pass(MOVE, {
        ...cam,
        uP0: mat(),
        uP1: mat(),
        uLi: mat(),
        uL0: mat(),
        uL1: mat(),
        uLa: { value: new THREE.Vector3() },
        uLb: { value: new THREE.Vector3() },
        uDof: dof,
        uOwn: { value: opts.ownBlur ?? 1 },
    });
    const smear = pass(SMEAR, { ...cam, uM: tex(), uN: tex(), uCount: { value: 0 } });
    const spill = pass(SPILL, {});
    const disc = pass(DISC, { ...cam, uN: tex(), uCount: { value: 0 } });
    // No air: no light in it, and every point open. It also stands in for a shadow map, and for the halation.
    const clear = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    clear.needsUpdate = true;
    const air = pass(AIR(opts.airGlow?.glsl), {
        ...opts.airGlow?.uniforms,
        ...cam,
        uSh: { value: clear },
        uShM: mat(),
        uSun: { value: new THREE.Vector3() },
        uAirC: { value: new THREE.Vector3() },
        uAirK: { value: new THREE.Vector4() },
        uAirOn: { value: 0 },
        uOcc: { value: new THREE.Vector3() },
        uCount: { value: 0 },
        uOccCount: { value: 0 },
    });
    // Three.js prints the name with a program that does not build, whichever line of the hook is wrong.
    air.material.name = opts.airGlow ? "createLens airGlow" : "createLens air";
    const calm = pass(CALM, { ...cam, uQ: tex() });
    const halo = pass(HALO, { uStep: { value: new THREE.Vector2() }, uCut: { value: 0 } });
    const last = pass(LAST, { ...cam, uD: tex(), uM: tex(), uN: tex(), uQ: tex(), uH: tex(), uHalation: { value: 0 }, uEdges: { value: 0 }, uDof: dof });
    const effects = [plate, move, spill, smear, disc, air, calm, halo, last];
    const copy = pass(COPY, {});
    const run = (p, src, out) => {
        p.u.uS.value = src?.texture ?? null;
        if (src)
            p.u.uPx.value.set(1 / src.width, 1 / src.height);
        quad.draw(r, p.material, out);
    };
    const layers = new Map();
    const own = new Map();
    /** The target `name` of `made` at `w` by `h`: a layer has a depth the passes read, a pass's own target has none. */
    const size = (made, name, w, h) => {
        let t = made.get(name);
        if (!t) {
            if (made === layers) {
                t = ctx.target(w, h);
                // The stage's own format for a depth it reads (targets.ts): the multisampled buffer's, so the resolve copies it.
                t.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedInt248Type);
                t.depthTexture.format = THREE.DepthStencilFormat;
                t.resolveStencilBuffer = false;
            }
            else
                t = ctx.target(w, h, { depth: false, samples: 0 });
            t.texture.minFilter = t.texture.magFilter = THREE.LinearFilter;
            t.texture.wrapS = t.texture.wrapT = THREE.ClampToEdgeWrapping;
            made.set(name, t);
        }
        if (t.width !== w || t.height !== h)
            t.setSize(w, h);
        return t;
    };
    const drawn = (name) => {
        const t = layers.get(name);
        if (!t)
            throw new Error(`stage-kit: createLens has no layer "${name}": draw the place into lens.layer("${name}", w, h) before lens.draw`);
        return t;
    };
    const part = (n, k) => Math.max(1, Math.ceil(n / k));
    const box = new THREE.Box3();
    /** The camera's place and rays. */
    const aim = (c) => {
        c.updateWorldMatrix(true, false);
        const e = c.matrixWorld.elements;
        const ty = Math.tan((c.fov * Math.PI) / 360) / c.zoom;
        cam.uC.value.setFromMatrixPosition(c.matrixWorld);
        cam.uR.value.set(e[0], e[1], e[2]).multiplyScalar(ty * c.aspect);
        cam.uU.value.set(e[4], e[5], e[6]).multiplyScalar(ty);
        cam.uF.value.set(-e[8], -e[9], -e[10]);
    };
    /** The shutter: the camera and the subject half of it before, and half of it after. */
    const open = (s) => {
        const u = move.u;
        s.subject.updateWorldMatrix(true, false);
        u.uLi.value.copy(s.subject.matrixWorld).invert();
        const shutter = opts.at ? Math.max(s.shutter ?? 0, 0) : 0;
        for (const [p, l, d] of [[u.uP0, u.uL0, -0.5], [u.uP1, u.uL1, 0.5]]) {
            const q = opts.at && shutter > 0 ? opts.at(Math.min(Math.max(s.t + d * shutter, 0), opts.end ?? Infinity), s.t) : s;
            q.camera.updateWorldMatrix(true, false);
            q.subject.updateWorldMatrix(true, false);
            p.value.copy(q.camera.matrixWorld).invert().premultiply(s.camera.projectionMatrix);
            l.value.copy(q.subject.matrixWorld);
        }
        // The box reads every point of the subject, and only tells whose motion a pixel has: with the shutter off, or nothing moving, there is none to tell.
        if (u.uP0.value.equals(u.uP1.value) && u.uL0.value.equals(u.uL1.value)) {
            box.min.setScalar(1);
            box.max.setScalar(-1);
        }
        else
            subjectBox(s.subject, box);
        u.uLa.value.copy(box.min);
        u.uLb.value.copy(box.max);
    };
    /** The layer "main", which must have the size of the picture. */
    const mainLayer = (w, h) => {
        const A = drawn("main");
        if (A.width !== w || A.height !== h)
            throw new Error(`stage-kit: createLens's layer "main" is ${A.width} x ${A.height}, and lens.draw writes ${w} x ${h}: ask for the layer at that size`);
        return A;
    };
    /** The plate: the scene's own join of its layers, or the layer "main". */
    const join = (s, w, h) => {
        const S = size(own, "plate", w, h);
        if (s.join) {
            s.join(S, drawn);
            return S;
        }
        const A = mainLayer(w, h);
        plate.u.uDepth.value = A.depthTexture;
        plate.u.uNF.value.set(s.camera.near, s.camera.far);
        run(plate, A, S);
        return S;
    };
    const sun = new THREE.Vector3();
    let warned = false;
    /** The light in the air and the contact darkening over the plate `S`, or nothing at all when the shot has neither. */
    const breathe = (s, S, hw, hh) => {
        const u = air.u;
        const shadow = s.air?.light.shadow.map?.texture;
        // The map says what drew it, and `shadowMap.type` may have been put back since: three.js filters the map of this type alone.
        if (shadow?.magFilter === THREE.LinearFilter && !warned) {
            warned = true;
            console.warn("stage-kit: createLens cannot read a VSMShadowMap, so its light shafts are wrong: draw shot.air's light with another shadowMap.type");
        }
        const { reach = 0, strength = 0.8 } = s.contact ?? {};
        const contact = reach > 0 && strength > 0;
        if (!shadow && !contact)
            return clear;
        u.uAirOn.value = shadow ? 1 : 0;
        u.uOcc.value.set(reach, contact ? strength : 0, reach * CONTACT_FAR);
        const Q0 = size(own, "air", hw, hh);
        try {
            if (s.air && shadow) {
                const { light, col, ground, fall, far, g } = s.air;
                u.uSh.value = shadow;
                u.uShM.value.copy(light.shadow.matrix);
                // The world matrices as the map was drawn with. Updating them here would turn the scene's light on its next frame, when the target is not in
                // the scene: three.js then never updates the target itself.
                u.uSun.value.setFromMatrixPosition(light.matrixWorld).sub(sun.setFromMatrixPosition(light.target.matrixWorld)).normalize();
                u.uAirC.value.set(...col);
                u.uAirK.value.set(ground, fall, far, g);
            }
            run(air, S, Q0);
        }
        finally {
            // The scene owns the map, and may free it before the next draw.
            u.uSh.value = clear;
        }
        const Q = size(own, "calm", hw, hh);
        calm.u.uQ.value = Q0.texture;
        run(calm, S, Q);
        return Q.texture;
    };
    /** The brightest light of the blurred picture `D`, spread across and then up, or nothing at all with no halation. */
    const glow = (strength, D, w, h) => {
        if (!(strength > 0))
            return clear;
        const H0 = size(own, "halo across", part(w, 8), part(h, 8));
        halo.u.uCut.value = HALO_CUT;
        halo.u.uStep.value.set((HALO_REACH * h) / w / 7, 0);
        run(halo, D, H0);
        const H = size(own, "halo", part(w, 8), part(h, 8));
        halo.u.uCut.value = 0;
        halo.u.uStep.value.set(0, HALO_REACH / 7);
        run(halo, H0, H);
        return H.texture;
    };
    const supported = (t) => t.texture.type === THREE.HalfFloatType;
    /** The picture with no effects. The scene's join still makes it, and no distance in the plate's alpha reaches `out`. */
    const plain = (out, s) => {
        const [w, h] = [out.width, out.height];
        const from = s.join ? size(own, "plate", w, h) : mainLayer(w, h);
        s.join?.(from, drawn);
        run(copy, from, out);
    };
    const draw = (out, s) => {
        if (!s.camera?.isPerspectiveCamera)
            throw new Error("stage-kit: a lens from createLens needs a PerspectiveCamera in shot.camera");
        const was = r.getRenderTarget();
        try {
            if (!supported(out))
                return plain(out, s);
            const [w, h] = [out.width, out.height];
            const [hw, hh] = [part(w, 2), part(h, 2)];
            const aperture = Math.max(s.aperture ?? 0, 0);
            const focus = focusDistance(s);
            const level = s.light ? "light" : "full";
            const samples = LENS_SAMPLES[level];
            smear.u.uCount.value = samples.smear;
            disc.u.uCount.value = samples.disc;
            air.u.uCount.value = samples.air;
            air.u.uOccCount.value = samples.contact;
            const halation = Math.max(s.halation ?? 1, 0);
            // Before `at` is asked, so an `at` that poses the shot's own objects cannot move what this frame reads.
            ctx.lens.report({ blur: blurRadius(aperture, focus, subjectDistance(s.camera, s.subject)), inFrame: subjectInFrame(s.camera, s.subject), soft: s.soft === true, level });
            aim(s.camera);
            dof.value.set(aperture, focus, MAX_BLUR);
            ctx.lens.timed(() => {
                const S = join(s, w, h);
                open(s);
                const M = size(own, "move", hw, hh);
                run(move, S, M);
                const N = size(own, "spill", part(hw, 8), part(hh, 8));
                run(spill, M, N);
                const C = size(own, "smear", hw, hh);
                smear.u.uM.value = M.texture;
                smear.u.uN.value = N.texture;
                run(smear, S, C);
                const D = size(own, "disc", hw, hh);
                disc.u.uN.value = N.texture;
                run(disc, C, D);
                last.u.uQ.value = breathe(s, S, hw, hh);
                last.u.uH.value = glow(halation, D, w, h);
                last.u.uHalation.value = halation;
                last.u.uEdges.value = Math.max(s.edges ?? 1, 0);
                last.u.uD.value = D.texture;
                last.u.uM.value = M.texture;
                last.u.uN.value = N.texture;
                run(last, S, out);
            });
        }
        finally {
            r.setRenderTarget(was);
        }
    };
    return {
        layer: (name, w, h) => size(layers, name, w, h),
        draw,
        supported,
        warm() {
            const was = r.getRenderTarget();
            try {
                const t = size(own, "warm", 2, 2);
                // The copy too: a view can have 8 bits on a stage whose other targets are float.
                for (const p of supported(t) ? [...effects, copy] : [copy])
                    run(p, null, t);
            }
            finally {
                r.setRenderTarget(was);
            }
        },
        dispose() {
            for (const p of [...effects, copy])
                p.material.dispose();
            clear.dispose();
            quad.dispose();
        },
    };
}
