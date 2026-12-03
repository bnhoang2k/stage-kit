import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeBrowser, openPage } from "../../src/checks/harness.ts";
import { serve } from "../../src/checks/serve.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
let server: Awaited<ReturnType<typeof serve>>;

beforeAll(async () => {
  server = await serve(ROOT);
});
afterAll(async () => {
  await closeBrowser();
  await server.close();
});

type State = { margin: number; canvas: { w: number; h: number } };

describe("a stage made in a window with no height", () => {
  // A hidden tab, a preview pane not yet shown or a collapsed frame has no height when the page's script runs. The stage must still be
  // made with the default margin (a margin over two window heights is only an error for a real window), and size itself once the window does.
  it("is made, logs no margin error, and sizes from the window once it has a height", async () => {
    const h = await openPage(`${server.url}/test/pages/fixtures/blank.html`, { viewport: { width: 1280, height: 720 } });
    const errors: string[] = [];
    h.page.on("pageerror", (e) => errors.push(e.message));
    h.page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    try {
      await h.page.evaluate(
        (src) =>
          new Promise<void>((resolve) => {
            const f = document.createElement("iframe");
            f.id = "f";
            f.style.cssText = "display:block;width:1280px;height:0;border:0";
            f.onload = () => resolve();
            f.src = src;
            document.body.appendChild(f);
          }),
        "/test/pages/fixtures/two-views.html?stage-test",
      );
      const frame = h.page.frame({ url: /two-views\.html/ });
      if (!frame) throw new Error("the frame did not load");
      const made = await frame.evaluate(() => typeof (window as unknown as { __stage?: unknown }).__stage === "object");
      expect(made, errors.join(" | ")).toBe(true);

      await h.page.evaluate(() => {
        (document.getElementById("f") as HTMLIFrameElement).style.height = "600px";
      });
      const read = (): Promise<State> => frame.evaluate(() => (window as unknown as { __stage: { state(): State } }).__stage.state());
      const t0 = Date.now();
      let s = await read();
      while (s.canvas.h !== 600 + 2 * s.margin && Date.now() - t0 < 10_000) s = await read();
      expect(s.margin).toBeGreaterThan(0);
      expect(s.canvas).toEqual({ w: 1280, h: 600 + 2 * s.margin });
      expect(errors.filter((e) => e.includes("margin"))).toEqual([]);
    } finally {
      await h.close();
    }
  }, 60_000);
});
