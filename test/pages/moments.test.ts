// The moments a scene lists (`SceneInstance.warm`): the stage draws them before the scene shows, and says which programs were built late all the same.
import { describe, expect, it } from "vitest";
import { openPage, type PageHandle } from "../../src/checks/harness.ts";
import { serve } from "../../src/checks/serve.ts";

type Late = { t: number; programs: number; views: string[]; ms: number | null };
type State = { lateBuilds: Late[]; views: { moments: string; warm: string }[] };
type Fx = { log: { what: string; frame: number }[]; resets: number };

/** The stage draws nothing ahead under software drawing, which is all a test machine has: this names the renderer as a graphics card. */
const AS_CARD = `for (const P of [WebGL2RenderingContext.prototype]) { const real = P.getParameter; P.getParameter = function (p) { return p === 0x9246 || p === 0x1f01 ? "a graphics card" : real.call(this, p); }; }`;

async function open(query: string, card = true): Promise<{ h: PageHandle; close(): Promise<void>; fx(): Promise<Fx>; state(): Promise<State> }> {
  const server = await serve(process.cwd());
  const h = await openPage(`${server.url}/test/pages/fixtures/moments.html?${query}`, { viewport: { width: 1280, height: 800 }, ...(card && { initScripts: [AS_CARD] }) });
  await h.page.waitForFunction("window.__fx && window.__stage && window.__stage.frames() > 2", undefined, { timeout: 30_000 });
  return {
    h,
    close: async () => {
      await h.close();
      await server.close();
    },
    fx: () => h.page.evaluate("JSON.parse(JSON.stringify(window.__fx))"),
    state: () => h.stage<State>("state"),
  };
}

/** Shows the second material in play and waits for the frame after it, whose length the late build is given. */
async function showLate(h: PageHandle): Promise<void> {
  await h.page.evaluate("(async () => { const n = window.__stage.frames(); window.__fx.show(); while (window.__stage.frames() < n + 4) await new Promise((r) => requestAnimationFrame(r)); })()");
}

describe("a scene's warm moments", () => {
  for (const [name, query] of [["its own scene", "stage-test"], ["the end side of its hand-off", "stage-test&handoff"]] as const) {
    it(`a view that shows at once: ${name}'s moments are drawn before the first picture, and nothing is built in play`, async () => {
      const p = await open(query);
      try {
        await showLate(p.h);
        const { log, resets } = await p.fx();
        expect(log[0]?.what).toBe("moment");
        expect(log.filter((l) => l.what === "moment")).toHaveLength(1);
        expect(log.find((l) => l.what === "live")?.frame, "in the very frame of the first picture").toBe(log[0]?.frame);
        expect(resets, "the scene is put back").toBeGreaterThanOrEqual(1);
        const s = await p.state();
        expect(s.views[0]?.moments).toBe("settled");
        expect(s.lateBuilds).toEqual([]);
      } finally {
        await p.close();
      }
    });
  }

  it("a scene that lists nothing builds its second material in play, and the stage says so", async () => {
    const p = await open("stage-test&none");
    try {
      await showLate(p.h);
      const { lateBuilds } = await p.state();
      expect(lateBuilds).toHaveLength(1);
      expect(lateBuilds[0]).toMatchObject({ programs: 1, views: ["a"] });
      expect(lateBuilds[0]!.ms).toBeGreaterThan(0);
    } finally {
      await p.close();
    }
  });

  it("a near view off the window has its moments drawn by the warm-up, before it shows", async () => {
    const p = await open("stage-test&far");
    try {
      await p.h.page.waitForFunction("window.__stage.state().views[0].warm === 'done'", undefined, { timeout: 30_000 });
      const before = (await p.fx()).log.filter((l) => l.what === "moment").length;
      expect(before).toBe(1);
      await p.h.page.evaluate("window.scrollTo(0, 1000)");
      await showLate(p.h);
      expect((await p.fx()).log.filter((l) => l.what === "moment")).toHaveLength(1);
      expect((await p.state()).lateBuilds).toEqual([]);
    } finally {
      await p.close();
    }
  });

  it("nothing is drawn ahead in the test modes or under software drawing", async () => {
    for (const [query, card] of [["stage-test&headless", true], ["stage-test", false]] as const) {
      const p = await open(query, card);
      try {
        expect((await p.fx()).log.filter((l) => l.what === "moment"), query).toEqual([]);
      } finally {
        await p.close();
      }
    }
  });
});
