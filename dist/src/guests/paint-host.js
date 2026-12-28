import * as THREE from "three";
import { FULL_VERT, createQuad } from "../stage/composite.js";
import { makeTarget } from "../stage/targets.js";
/** Builds the host a guest receives for one view. `opts.model` is the model matrix of the surface it paints (identity when standalone). */
export function paintHost(view, opts) {
    const gl = view.renderer.getContext();
    return {
        gl,
        get framebuffer() {
            const fb = view.renderer.properties.get(view.layer()).__webglFramebuffer;
            if (!fb)
                throw new Error("stage-kit: the guest layer has no framebuffer yet; read it inside draw");
            return fb;
        },
        get rect() {
            const t = view.layer();
            return { x: 0, y: 0, w: t.width, h: t.height };
        },
        get size() {
            const t = view.layer();
            return { w: t.width, h: t.height };
        },
        get dpr() {
            const c = view.camera();
            return c.boxCss.w > 0 ? view.layer().width / c.boxCss.w : c.dpr * c.q;
        },
        get surfaceRect() {
            return view.camera().boxCss;
        },
        pointerElement: view.element,
        get camera() {
            const c = view.camera();
            return { eye: c.eye, inverseViewProjection: c.inverseViewProjection, model: opts.model };
        },
        get quality() {
            return view.camera().q;
        },
    };
}
// Premultiplied in, premultiplied out. On the 8-bit path the layer holds premultiplied display bytes: un-premultiply, decode sRGB to
// linear, premultiply again, then the blend writes into the SRGB8_ALPHA8 view target, whose hardware encodes the result on store.
const OVER_FRAG = /* glsl */ `
  uniform sampler2D uTex;
  uniform float uDecode;
  varying vec2 vUv;
  void main() {
    vec4 c = texture2D(uTex, vUv);
    if (uDecode > 0.5) {
      vec3 d = c.a > 0.0 ? clamp(c.rgb / c.a, 0.0, 1.0) : vec3(0.0);
      vec3 lin = mix(d / 12.92, pow((d + 0.055) / 1.055, vec3(2.4)), step(0.04045, d));
      c = vec4(lin * c.a, c.a);
    }
    gl_FragColor = c;
  }
`;
/** One guest layer for a view: half-float on the float path, plain RGBA8 on the 8-bit path, so a guest never writes into SRGB8_ALPHA8. */
export function createGuestLayer(caps, owner) {
    let target = null;
    let quad = null;
    const material = new THREE.ShaderMaterial({
        vertexShader: FULL_VERT,
        fragmentShader: OVER_FRAG,
        uniforms: { uTex: { value: null }, uDecode: { value: caps.float ? 0 : 1 } },
        blending: THREE.CustomBlending,
        blendEquation: THREE.AddEquation,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        blendSrcAlpha: THREE.OneFactor,
        blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
        depthTest: false,
        depthWrite: false,
        transparent: true,
        side: THREE.DoubleSide,
    });
    return {
        get target() {
            return target;
        },
        begin(renderer, w, h) {
            if (!target)
                target = makeTarget(w, h, caps, { depth: false, samples: 0, owner, plain: true });
            else if (target.width !== w || target.height !== h)
                target.setSize(w, h);
            renderer.setRenderTarget(target);
            renderer.setClearColor(0x000000, 0);
            renderer.clear(true, false, false);
            return target;
        },
        over(renderer, into) {
            if (!target)
                return;
            quad ??= createQuad();
            material.uniforms["uTex"].value = target.texture;
            quad.draw(renderer, material, into);
        },
        dispose() {
            target?.dispose();
            target = null;
            quad?.dispose();
            quad = null;
            material.dispose();
        },
    };
}
