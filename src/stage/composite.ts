import * as THREE from "three";
import type { Box, EdgeWidth, FadeEdges } from "../types.js";

/** The part of `a` inside `b`; its size is 0 when they do not meet. */
export function intersect(a: Box, b: Box): Box {
  const x0 = Math.max(a.x, b.x);
  const y0 = Math.max(a.y, b.y);
  const x1 = Math.min(a.x + a.w, b.x + b.w);
  const y1 = Math.min(a.y + a.h, b.y + b.h);
  return { x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) };
}

/** A quad over a box in CSS px. The compositor and the finishing pass's per-view passes draw with it. */
export const BOX_VERT = /* glsl */ `
  uniform vec4 uBox;   // x, y, w, h in CSS px
  uniform vec2 uWin;   // window size in CSS px
  varying vec2 vPos;   // 0..1 across the box, y down
  void main() {
    vPos = position.xy;
    vec2 css = uBox.xy + position.xy * uBox.zw;
    gl_Position = vec4(css.x / uWin.x * 2.0 - 1.0, 1.0 - css.y / uWin.y * 2.0, 0.0, 1.0);
  }
`;

/** A quad over the whole target. */
export const FULL_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = position.xy;
    gl_Position = vec4(position.xy * 2.0 - 1.0, 0.0, 1.0);
  }
`;

// Premultiplied in, premultiplied out: the view target already holds premultiplied colour.
const QUAD_FRAG = /* glsl */ `
  uniform sampler2D uTex;
  uniform vec4 uBox;
  uniform vec4 uClip;     // x, y, w, h in CSS px
  uniform float uHasClip;
  uniform vec4 uEdges;    // top, right, bottom, left fade widths in CSS px
  uniform float uRadius;  // CSS px
  uniform float uOpacity;
  uniform float uPr;      // buffer px per CSS px
  varying vec2 vPos;

  float roundBox(vec2 p, vec2 half_, float r) {
    vec2 q = abs(p) - half_ + r;
    return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
  }

  void main() {
    vec2 size = uBox.zw;
    vec2 p = vPos * size;
    float r = min(uRadius, 0.5 * min(size.x, size.y));
    float m = clamp(0.5 - roundBox(p - 0.5 * size, 0.5 * size, r) * uPr, 0.0, 1.0);
    if (uHasClip > 0.5) {
      vec2 g = uBox.xy + p;
      float dx = max(uClip.x - g.x, g.x - (uClip.x + uClip.z));
      float dy = max(uClip.y - g.y, g.y - (uClip.y + uClip.w));
      m *= clamp(0.5 - max(dx, dy) * uPr, 0.0, 1.0);
    }
    if (uEdges.x > 0.0) m *= clamp(p.y / uEdges.x, 0.0, 1.0);
    if (uEdges.y > 0.0) m *= clamp((size.x - p.x) / uEdges.y, 0.0, 1.0);
    if (uEdges.z > 0.0) m *= clamp((size.y - p.y) / uEdges.z, 0.0, 1.0);
    if (uEdges.w > 0.0) m *= clamp(p.x / uEdges.w, 0.0, 1.0);
    gl_FragColor = texture2D(uTex, vec2(vPos.x, 1.0 - vPos.y)) * (m * uOpacity);
  }
`;

/** Draws one material over a unit quad into a target (null: the canvas), without clearing it. */
export type Quad = {
  draw(renderer: THREE.WebGLRenderer, material: THREE.Material, target: THREE.WebGLRenderTarget | null): void;
  dispose(): void;
};

export function createQuad(): Quad {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]), 3));
  geometry.setIndex([0, 1, 2, 2, 1, 3]);
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const mesh = new THREE.Mesh(geometry);
  mesh.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(mesh);
  return {
    draw(renderer, material, target) {
      mesh.material = material;
      renderer.setRenderTarget(target);
      const autoClear = renderer.autoClear;
      renderer.autoClear = false;
      try {
        renderer.render(scene, camera);
      } finally {
        renderer.autoClear = autoClear;
      }
    },
    dispose() {
      geometry.dispose();
    },
  };
}

export type CompositeItem = {
  texture: THREE.Texture;
  box: Box;
  opacity: number;
  radius: number;
  clip: Box | null;
  edges: FadeEdges;
};

/**
 * The box a view's target is drawn over, so its texels land on the frame's pixels one for one, as the browser places a canvas: the origin on
 * a whole frame pixel, the size the target's own when it was sized from this box (`snappedSide`, targets.ts). A box on a fractional pixel, drawn
 * as it is, samples every texel between two and blurs each edge in the picture. A target clamped smaller, or one not yet resized, keeps the box.
 */
export function texelBox(box: Box, sx: number, sy: number, tw: number, th: number): Box {
  const x = Math.round(box.x * sx) / sx;
  const y = Math.round(box.y * sy) / sy;
  const w = Math.abs(tw - box.w * sx) < 1 ? tw / sx : box.w;
  const h = Math.abs(th - box.h * sy) < 1 ? th / sy : box.h;
  return { x, y, w, h };
}

/** One fade width in CSS px: px as given, a share of `side` (the box's width or height) resolved now. */
const edgeOf = (e: EdgeWidth | undefined, side: number): number => (e === undefined ? 0 : typeof e === "number" ? e : e.share * side);

/** A view's fade widths in CSS px for its box as it is this frame, so a share follows the box when it is resized. */
export function edgePx(edges: FadeEdges, box: Box): { top: number; right: number; bottom: number; left: number } {
  return { top: edgeOf(edges.top, box.h), right: edgeOf(edges.right, box.w), bottom: edgeOf(edges.bottom, box.h), left: edgeOf(edges.left, box.w) };
}

export type Compositor = {
  /** Draws each item over what is already in `frame`, premultiplied. `win` is the CSS size the whole frame covers (`Grid.css`), so the frame's px per CSS px follow from the two. */
  draw(renderer: THREE.WebGLRenderer, frame: THREE.WebGLRenderTarget, items: CompositeItem[], win: { w: number; h: number }): void;
  dispose(): void;
};

export function createCompositor(): Compositor {
  const quadPass = createQuad();
  const quad = new THREE.ShaderMaterial({
    vertexShader: BOX_VERT,
    fragmentShader: QUAD_FRAG,
    uniforms: {
      uTex: { value: null },
      uBox: { value: new THREE.Vector4() },
      uWin: { value: new THREE.Vector2() },
      uClip: { value: new THREE.Vector4() },
      uHasClip: { value: 0 },
      uEdges: { value: new THREE.Vector4() },
      uRadius: { value: 0 },
      uOpacity: { value: 1 },
      uPr: { value: 1 },
    },
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    // The y flip from CSS px to clip space reverses the winding, so draw both faces.
    side: THREE.DoubleSide,
  });

  return {
    draw(renderer, frame, items, win) {
      const sx = frame.width / win.w;
      const sy = frame.height / win.h;
      const u = quad.uniforms as Record<string, { value: unknown }>;
      (u["uWin"]?.value as THREE.Vector2).set(win.w, win.h);
      for (const it of items) {
        (u["uTex"] as { value: unknown }).value = it.texture;
        const img = it.texture.image as { width: number; height: number };
        const b = texelBox(it.box, sx, sy, img.width, img.height);
        (u["uBox"]?.value as THREE.Vector4).set(b.x, b.y, b.w, b.h);
        const c = it.clip;
        (u["uClip"]?.value as THREE.Vector4).set(c?.x ?? 0, c?.y ?? 0, c?.w ?? 0, c?.h ?? 0);
        (u["uHasClip"] as { value: unknown }).value = c ? 1 : 0;
        const e = edgePx(it.edges, it.box);
        (u["uEdges"]?.value as THREE.Vector4).set(e.top, e.right, e.bottom, e.left);
        (u["uRadius"] as { value: unknown }).value = it.radius;
        (u["uOpacity"] as { value: unknown }).value = it.opacity;
        (u["uPr"] as { value: unknown }).value = sx;
        quadPass.draw(renderer, quad, frame);
      }
    },
    dispose() {
      quadPass.dispose();
      quad.dispose();
    },
  };
}
