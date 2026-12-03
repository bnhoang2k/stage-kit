// A stub guest: what paint-kit's host mode will be, reduced to raw WebGL2 calls. It draws one premultiplied half-coverage rectangle
// into the layer the stage gives it, and records what it read from the host. Only the contract is tested, never paint-kit itself.
import type { GuestMake, PaintHostShape } from "../../../src/index.js";

/** The rectangle in CSS px of the surface, y down. */
export const RECT_CSS = { x: 50, y: 50, w: 100, h: 100 };
/** The rectangle's colour, linear light. */
export const COLOUR: [number, number, number] = [0.8, 0.4, 0.2];
/** Its coverage. */
export const COVERAGE = 0.5;

const FLOAT = 0x1406; // gl.FLOAT: the value of COMPONENT_TYPE for a float attachment

/** The sRGB encode of one linear value. */
const encode = (c: number): number => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);

export type Seen = {
  draws: number;
  /** The last host fields, copied at draw time. */
  host: {
    rect: { x: number; y: number; w: number; h: number };
    size: { w: number; h: number };
    dpr: number;
    surfaceRect: { x: number; y: number; w: number; h: number };
    eye: number[];
    model: number[];
    ivp: number[];
    quality: number;
    pointerId: string;
    output: "linear" | "display";
  } | null;
  t: number[];
};

/**
 * Makes the stub. `leak` leaves the blend state changed on return, the planted fault: three.js caches GL state, so only
 * `renderer.resetState()` after the guest puts it right.
 */
export function stubGuest(seen: Seen, leak: boolean): GuestMake {
  return (host: PaintHostShape) => ({
    draw(t: number) {
      const { gl, framebuffer, rect, camera } = host;
      // paint-kit's host-mode rule: float targets take linear light, 8-bit targets take display values.
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      const type = gl.getFramebufferAttachmentParameter(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.FRAMEBUFFER_ATTACHMENT_COMPONENT_TYPE) as number;
      const output = type === FLOAT ? "linear" : "display";
      const [r, g, b] = COLOUR.map((c) => (output === "linear" ? c : encode(c)));
      const x = Math.round(RECT_CSS.x * host.dpr);
      const w = Math.round(RECT_CSS.w * host.dpr);
      const h = Math.round(RECT_CSS.h * host.dpr);
      // GL's y is up: the rectangle's top edge sits RECT_CSS.y below the layer's top.
      const y = rect.h - Math.round((RECT_CSS.y + RECT_CSS.h) * host.dpr);
      const clear = Array.from(gl.getParameter(gl.COLOR_CLEAR_VALUE) as Float32Array);
      gl.viewport(rect.x, rect.y, rect.w, rect.h);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(rect.x + x, rect.y + y, w, h);
      // Premultiplied: colour times coverage, then coverage.
      gl.clearColor((r as number) * COVERAGE, (g as number) * COVERAGE, (b as number) * COVERAGE, COVERAGE);
      gl.clear(gl.COLOR_BUFFER_BIT);
      // A well-behaved guest puts back what it changed (a paint-kit host-mode rule). Only `leak` does not.
      gl.clearColor(...(clear as [number, number, number, number]));
      gl.disable(gl.SCISSOR_TEST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (leak) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ZERO, gl.ONE);
      }
      seen.draws++;
      seen.t.push(t);
      seen.host = {
        rect: { ...rect },
        size: { ...host.size },
        dpr: host.dpr,
        surfaceRect: { ...host.surfaceRect },
        eye: [...camera.eye],
        model: Array.from(camera.model),
        ivp: Array.from(camera.inverseViewProjection),
        quality: host.quality,
        pointerId: host.pointerElement.id,
        output,
      };
    },
  });
}
