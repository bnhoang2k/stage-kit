import * as THREE from "three";
import type { GrainDepth } from "../types.js";

// Total pixels are capped to about 2560x1600. The device ratio is not capped at 2: it draws at the device's own ratio (a deliberate choice: phones draw at
// their own ratio), so a dpr-3 phone draws as sharp as its screen. The pixel count is the window's: the riding canvas's margin is not
// counted, so a margin never softens the picture.
const MAX_PIXELS = 2560 * 1600;

/** Samples for a view target where multisampled float buffers work. 4-sample MSAA. */
const MSAA_SAMPLES = 4;

export type TargetCaps = {
  /** Float colour buffers work: targets are half-float. Otherwise 8-bit. */
  float: boolean;
  /** MSAA samples for view targets: 4 where multisampled float buffers work, else 0. */
  samples: number;
  /** Largest side a texture, a renderbuffer and the viewport all allow: the smallest of MAX_TEXTURE_SIZE, MAX_RENDERBUFFER_SIZE and MAX_VIEWPORT_DIMS. */
  maxSize: number;
};

/**
 * Buffer pixels per CSS pixel for a window of `width` x `height` CSS px: the device's own ratio, scaled down only when the window's buffer would
 * pass 2560 x 1600 pixels. The stage passes the window's size, not the canvas's (the canvas adds the margin above and below the window).
 * `gpu`, when given, also holds the canvas (`width` x `canvasHeight` CSS px, the margin included) within `side` buffer px on each side, the GPU's
 * largest texture, renderbuffer and viewport side (`TargetCaps.maxSize`): a drawing buffer past it is quietly shrunk by the browser, and the
 * views would land in the wrong place. The frame target and every view target are no larger than the canvas's side.
 */
export function pixelRatioFor(width: number, height: number, dpr: number, gpu?: { side: number; canvasHeight: number }): number {
  let pr = Math.max(dpr, 0.1);
  const total = width * height * pr * pr;
  if (total > MAX_PIXELS) pr *= Math.sqrt(MAX_PIXELS / total);
  if (gpu && gpu.side > 0) {
    const longest = Math.max(width, gpu.canvasHeight, height);
    if (longest * pr > gpu.side) pr = gpu.side / longest;
  }
  return pr;
}

/**
 * The buffer px per CSS px a scene sizes its own side targets at (`ctx.pixelRatio()`). Left out (no valid `maxRatio`), the stage's ratio, the one
 * its view target is sized at. A scene that declares `maxRatio` draws an older canvas's buffer and resamples it into its view (a ported scene whose
 * old canvas drew at min(2, devicePixelRatio)): it gets `maxRatio` capped at the device's own ratio, not at the stage's, which
 * the window's pixel cap may hold lower (a 1920 x 1080 dpr-2 window: 1.41). Its view target stays at the stage's ratio, so a dpr-3 phone keeps
 * the old canvas's 2x buffer resampled once into a 3x view.
 */
export function sceneRatioFor(stageRatio: number, deviceRatio: number, maxRatio?: number): number {
  return maxRatio !== undefined && Number.isFinite(maxRatio) && maxRatio > 0 ? Math.min(maxRatio, Math.max(deviceRatio, 0.1)) : stageRatio;
}

/**
 * The format of a view's own target. A scene that declares `resample` draws its picture into a side target of its own and only resamples it into
 * its view's target with one quad over the whole box. On a stage with float targets that view's target is 8-bit sRGB (SRGB8_ALPHA8), single-sample
 * and has no depth or stencil: a quad of one sample per pixel resolves to itself, and 8 bits sRGB-encoded hold the picture to within the 1/255 the
 * 8-bit canvas stores (the dither moves a pixel by at most 2/255 against a half-float target), so the frame skips the multisampled half-float
 * buffer, its resolve and its depth (this cuts the frame's cost). Light above 1.0 does not pass such a target, so
 * its view has no bloom. On a stage with no float targets every target is 8-bit and single-sample already, and the view keeps its depth: a scene
 * draws its picture straight into its view's target there (a ported scene does).
 */
export function viewFormat(caps: TargetCaps, resample?: boolean): { caps: TargetCaps; depth: boolean } {
  if (resample !== true || !caps.float) return { caps, depth: true };
  return { caps: { ...caps, float: false, samples: 0 }, depth: false };
}

/** Whether a multisampled RGBA16F renderbuffer can be a complete framebuffer's colour attachment. */
function probeMultisampledFloat(gl: WebGL2RenderingContext): boolean {
  const rb = gl.createRenderbuffer();
  const fb = gl.createFramebuffer();
  let ok = false;
  try {
    gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, MSAA_SAMPLES, gl.RGBA16F, 4, 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rb);
    ok = gl.getError() === gl.NO_ERROR && gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  } catch {
    ok = false;
  } finally {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    gl.deleteFramebuffer(fb);
    gl.deleteRenderbuffer(rb);
    while (gl.getError() !== gl.NO_ERROR) {
      // Drain any error the probe left, so three.js does not report it.
    }
  }
  return ok;
}

/** Probes once what the device can do. Logs the result once. */
export function detectCaps(renderer: THREE.WebGLRenderer): TargetCaps {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const float = renderer.extensions.has("EXT_color_buffer_float") || renderer.extensions.has("EXT_color_buffer_half_float");
  const samples = float && probeMultisampledFloat(gl) ? MSAA_SAMPLES : 0;
  renderer.resetState();
  const dims = gl.getParameter(gl.MAX_VIEWPORT_DIMS) as ArrayLike<number> | null;
  const tex = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE));
  const sides = [tex, Number(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)), Number(dims?.[0]), Number(dims?.[1])].filter((v) => Number.isFinite(v) && v > 0);
  const maxSize = sides.length > 0 ? Math.min(...sides) : tex;
  console.log(
    `stage-kit: ${float ? "half-float" : "8-bit"} targets, ${samples === 0 ? "no" : samples + "-sample"} multisampling`,
  );
  return { float, samples, maxSize };
}

/**
 * A render target in the stage's format. `owner` tags it with the view that holds it. `depthTexture` (with depth): the depth and stencil
 * land in a readable texture (`target.depthTexture`, DEPTH24_STENCIL8, the multisampled buffer's own format so the resolve copies it) in
 * place of a renderbuffer. A multisampled target then resolves depth only: the stencil stays in the multisampled buffer.
 */
export function makeTarget(
  w: number,
  h: number,
  caps: TargetCaps,
  opts: { depth?: boolean | undefined; samples?: number | undefined; owner?: string | undefined; plain?: boolean | undefined; depthTexture?: boolean | undefined } = {},
): THREE.WebGLRenderTarget {
  const depth = opts.depth ?? true;
  const t = new THREE.WebGLRenderTarget(clampSide(w, caps), clampSide(h, caps), {
    type: caps.float ? THREE.HalfFloatType : THREE.UnsignedByteType,
    format: THREE.RGBAFormat,
    depthBuffer: depth,
    stencilBuffer: depth,
    samples: caps.samples === 0 ? 0 : (opts.samples ?? caps.samples),
    generateMipmaps: false,
  });
  // 8-bit: store sRGB (SRGB8_ALPHA8). Scenes write linear, the hardware encodes on store and
  // decodes on sample, so blending stays linear and dark tones do not band.
  // `plain` keeps 8-bit bytes as they are (a guest layer holds display values): no hardware encode or decode.
  if (!caps.float && opts.plain !== true) t.texture.colorSpace = THREE.SRGBColorSpace;
  if (opts.owner !== undefined) t.texture.userData["owner"] = opts.owner;
  if (depth && opts.depthTexture === true) {
    t.depthTexture = new THREE.DepthTexture(t.width, t.height, THREE.UnsignedInt248Type);
    t.depthTexture.format = THREE.DepthStencilFormat;
    if (t.samples > 0) t.resolveStencilBuffer = false;
  }
  return t;
}

/** `grainDepth` checked: finite metres with `to` above `from` (and `from` at least 0), `amount` within 0 to 1. Throws with the reason otherwise. */
export function checkGrainDepth(g: GrainDepth, id: string): GrainDepth {
  const ok = Number.isFinite(g.from) && Number.isFinite(g.to) && Number.isFinite(g.amount) && g.from >= 0 && g.to > g.from && g.amount >= 0 && g.amount <= 1;
  if (!ok) throw new Error(`stage-kit: scene "${id}" grainDepth needs 0 <= from < to (metres) and amount within 0 to 1, got ${JSON.stringify(g)}`);
  return g;
}

/**
 * The finishing pass's grain multiplier for one pixel, as `FILM_FRAG` computes it (for tests and checks): each of the 3 x 3 depth samples
 * (0 to 1, the depth buffer's own values) is turned into view-space metres with the camera's `near` and `far`, classed far by
 * smoothstep(from, to, metres), the nine classes averaged, then mix(1, amount, average).
 */
export function grainDepthFactor(samples: readonly number[], near: number, far: number, g: GrainDepth): number {
  const smooth = (a: number, b: number, x: number): number => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  let farShare = 0;
  for (const z of samples) farShare += smooth(g.from, g.to, (near * far) / (far - z * (far - near)));
  farShare /= samples.length;
  return 1 + (g.amount - 1) * farShare;
}

/**
 * The pixels a box's side covers once it is snapped to whole pixels, as the browser snaps a box: from `round(start)` to `round(start + size)`,
 * in buffer px (`pr`: buffer px per CSS px, the render scale included). A target this size lands texel for pixel (composite.ts `texelBox`);
 * `ceil(size)` would add a row or column whenever the box's start and size are both fractional. Clamped as `clampSide` clamps.
 */
export function snappedSide(start: number, size: number, pr: number, caps: TargetCaps): number {
  return clampSide(Math.round((start + size) * pr) - Math.round(start * pr), caps);
}

/** A whole number of pixels, at least 1, at most the device's texture side. */
export function clampSide(v: number, caps: TargetCaps): number {
  return Math.min(caps.maxSize, Math.max(1, Math.ceil(v)));
}
