import type { PageHandle } from "../../src/checks/harness.ts";

/** The graphics card WebGL draws with, or null when it draws in software. */
export const cardOf = (h: PageHandle): Promise<string | null> =>
  h.page.evaluate(() => {
    const gl = document.createElement("canvas").getContext("webgl2");
    const info = gl?.getExtension("WEBGL_debug_renderer_info");
    const name = gl && info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "software";
    return /swiftshader|llvmpipe|software/i.test(name) ? null : name;
  });
