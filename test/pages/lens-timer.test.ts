import { describe, expect, it } from "vitest";
import { openPage } from "../../src/checks/harness.ts";
import type { PageHandle } from "../../src/checks/harness.ts";
import type { LensTime } from "../../src/stage/gpu-timer.ts";
import { onCard, openReady, serveRepo } from "./rig.ts";

const server = serveRepo();

/**
 * Opens the lens's fixture. `draw` draws two moments of it, blurred and in motion, and gives their pictures' hashes. Two, since a lens that did not
 * draw leaves the picture before it.
 */
async function rig(hardwareGl: boolean, run: (h: PageHandle, draw: () => Promise<number[]>) => Promise<void>): Promise<void> {
  const h = await openReady(`${server.url}/test/pages/fixtures/lens.html?stage-test&headless`, { ready: "window.__lens !== undefined && window.__stage !== undefined", viewport: { width: 1000, height: 600 }, hardwareGl });
  try {
    await h.page.evaluate("Object.assign(window.__lens.set, { cameraV: 1, subjectV: -1 }), void Object.assign(window.__lens.set.shot, { aperture: 0.01, shutter: 1 / 20 })");
    await run(h, async () => {
      const seen: number[] = [];
      for (const ms of [1000, 1200]) {
        await h.stage("seek", ms);
        seen.push(await h.page.evaluate<number>("window.__lens.hash()"));
      }
      expect(seen[0]).not.toBe(seen[1]);
      return seen;
    });
  } finally {
    await h.close();
  }
}

describe("lens timing", () => {
  it("in software drawing the hook says there is no timer, there are no times, and the picture is the same", () =>
    rig(false, async (h, draw) => {
      const plain = await draw();
      expect(await h.stage("lensTiming", true)).toBe(false);
      expect(await draw()).toEqual(plain);
      expect(await h.stage("lensTimes")).toEqual([]);
    }));

  onCard("on a graphics card each draw gives one time, and the picture is the same", () =>
    rig(true, async (h, draw) => {
      const plain = await draw();
      expect(await h.stage("lensTimes")).toEqual([]);
      expect(await h.stage("lensTiming", true)).toBe(true);
      const timed = await draw();
      const times = await h.stage<LensTime[]>("lensTimes");
      expect(times.map((t) => t.view)).toEqual(["lens", "lens"]);
      for (const { ms } of times) {
        expect(ms).toBeGreaterThan(0);
        expect(ms).toBeLessThan(Infinity);
      }
      await h.stage("lensTiming", false);
      const after = await draw();
      expect(await h.stage("lensTimes")).toEqual([]);
      expect([timed, after]).toEqual([plain, plain]);
    }));

  onCard("on a graphics card a run's time holds none of the drawing before and after it, and the context is as it was", async () => {
    const h = await openPage(`${server.url}/test/pages/fixtures/blank.html`, { hardwareGl: true });
    try {
      await h.page.addScriptTag({ type: "module", content: 'import { createGpuTimer } from "/dist/src/stage/gpu-timer.js"; window.__timer = createGpuTimer;' });
      await h.page.waitForFunction("window.__timer !== undefined", undefined, { timeout: 15_000 });
      const { alone, between, before, after } = await h.page.evaluate(async () => {
        const createGpuTimer = (window as unknown as { __timer: typeof import("../../src/stage/gpu-timer.ts").createGpuTimer }).__timer;
        const gl = document.createElement("canvas").getContext("webgl2") as WebGL2RenderingContext;
        const program = gl.createProgram();
        for (const [kind, code] of [
          [gl.VERTEX_SHADER, "void main(){gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.);}"],
          [gl.FRAGMENT_SHADER, "precision highp float;uniform int n;out vec4 c;void main(){float a=gl_FragCoord.x;for(int i=0;i<n;i++)a=sin(a)+.1;c=vec4(a);}"],
        ] as const) {
          const shader = gl.createShader(kind) as WebGLShader;
          gl.shaderSource(shader, `#version 300 es\n${code}`);
          gl.compileShader(shader);
          gl.attachShader(program, shader);
        }
        gl.linkProgram(program);
        gl.useProgram(program);
        const target = (): WebGLFramebuffer => {
          gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
          gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, 1728, 1080);
          const f = gl.createFramebuffer();
          gl.bindFramebuffer(gl.FRAMEBUFFER, f);
          gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, gl.getParameter(gl.TEXTURE_BINDING_2D) as WebGLTexture, 0);
          return f;
        };
        const [a, b] = [target(), target()];
        gl.viewport(0, 0, 1728, 1080);
        const draw = (to: WebGLFramebuffer, loops: number): void => {
          gl.bindFramebuffer(gl.FRAMEBUFFER, to);
          gl.uniform1i(gl.getUniformLocation(program, "n"), loops);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        };
        const timer = createGpuTimer(gl, false);
        timer.on(true);
        /** The median of 20 small draws, each with ten times its work drawn before and after it, or with none. */
        const median = async (beside: boolean): Promise<number> => {
          for (let i = 0; i < 20; i++) {
            await new Promise((r) => requestAnimationFrame(r)); // motion-kit:not-motion
            if (beside) draw(a, 400);
            timer.timed("b", () => draw(b, 40));
            if (beside) draw(a, 400);
          }
          return (await timer.times()).map((t) => t.ms).sort((x, y) => x - y)[10] as number;
        };
        await median(true);
        const [alone, between] = [await median(false), await median(true)];
        // Three.js remembers what it set, so a run that leaves anything else set breaks a later draw of the page.
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, a);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, b);
        gl.enable(gl.SCISSOR_TEST);
        gl.colorMask(true, false, true, false);
        const buffer = gl.createBuffer();
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
        const state = () => ({
          pack: gl.getParameter(gl.PIXEL_PACK_BUFFER_BINDING) === buffer,
          draw: [null, a, b].indexOf(gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING) as WebGLFramebuffer | null),
          read: [null, a, b].indexOf(gl.getParameter(gl.READ_FRAMEBUFFER_BINDING) as WebGLFramebuffer | null),
          scissor: gl.isEnabled(gl.SCISSOR_TEST),
          mask: [...(gl.getParameter(gl.COLOR_WRITEMASK) as boolean[])],
          error: gl.getError(),
        });
        const before = state();
        timer.timed("b", () => undefined);
        return { alone, between, before, after: state() };
      });
      process.stderr.write(`lens timer: a small draw takes ${alone.toFixed(2)} ms alone, ${between.toFixed(2)} ms between large ones\n`);
      expect(alone).toBeGreaterThan(0);
      // Ten times its work is on either side: any of it in the time would show as several times more.
      expect(between).toBeLessThan(2 * alone);
      expect(before).toEqual({ pack: true, draw: 1, read: 2, scissor: true, mask: [true, false, true, false], error: 0 });
      expect(after).toEqual(before);
    } finally {
      await h.close();
    }
  });

  onCard("on a graphics card a lost context ends the wait, and the restored one is timed", () =>
    rig(true, async (h, draw) => {
      await h.stage("lensTiming", true);
      await draw();
      const lost = await h.page.evaluate(async () => {
        const w = window as unknown as { __stage: { seek(ms: number): Promise<void>; lensTimes(): Promise<unknown[]> } };
        const canvas = [...document.querySelectorAll("canvas")].find((c) => c.getContext("webgl2")) as HTMLCanvasElement;
        const ext = canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context");
        if (!ext) throw new Error("WEBGL_lose_context is missing");
        await w.__stage.lensTimes();
        await w.__stage.seek(1000);
        const restored = new Promise((r) => canvas.addEventListener("webglcontextrestored", r, { once: true }));
        canvas.addEventListener("webglcontextlost", () => setTimeout(() => ext.restoreContext(), 0), { once: true }); // motion-kit:not-motion
        const times = w.__stage.lensTimes();
        ext.loseContext();
        await restored;
        return Promise.race([times, new Promise((r) => setTimeout(() => r("still waiting 5 s after the restore"), 5000))]); // motion-kit:not-motion
      });
      expect(lost).toEqual([]);
      await draw();
      expect(await h.stage("lensTimes")).toHaveLength(2);
    }));
});
