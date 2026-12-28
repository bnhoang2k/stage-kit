// The lens's fixture (fixtures/lens.ts), driven: what the lens tests share. A file that imports this serves the repo while its tests run.
import type { PageHandle } from "../../src/checks/harness.ts";
import { openReady, serveRepo } from "./rig.ts";

export const server = serveRepo();

export type Region = "near" | "subject" | "side" | "far" | "all" | "beam" | "under" | "over" | "gap" | "open" | "lamp" | "ball" | "right" | "low" | "beside" | "above" | "middle" | "corner" | "outline" | "outside" | "skirt" | "border" | "inward" | "footRight" | "footTop";
export type ShotValues = { halation?: number; edges?: number; light?: boolean; contact?: { reach: number; strength?: number }; focus?: { at: number[] } | { distance: number }; offset?: number; aperture?: number; shutter?: number; soft?: boolean };
export type Set = { shot?: ShotValues; subjectZ?: number; subjectVisible?: boolean; subjectV?: number; cameraV?: number; roll?: number; join?: boolean; ortho?: boolean; zoom?: number; bright?: number; mistake?: "missing" | "small"; air?: boolean; glow?: number; bare?: boolean; alone?: boolean; step?: boolean };
/** For red, green and blue. */
export type Range = { least: number[]; most: number[] };
export type Report = { blur: number; inFrame: boolean; soft: boolean; level: string };

/** The lens's fixture, driven: `at` sets values and draws a moment (1 s unless told). */
export type Rig = {
  h: PageHandle;
  at(values: Set, ms?: number): Promise<void>;
  sharp(region: Region, way?: "x" | "y", colour?: 0 | 1 | 2): Promise<number>;
  call<T>(fn: "around" | "inGaps" | "keep" | "fromKept" | "against" | "onFloor" | "passes" | "built" | "pointsRead" | "supported" | "life" | "mean" | "fringe" | "fromLayer" | "finite" | "hash" | "resize", ...args: unknown[]): Promise<T>;
  reports(): Promise<Report[]>;
};

/** The addresses that many cases open: the boards and the room. Their cases share one page each, with the fixture's values put back before each case. */
const SHARED = ["", "&room"];
const shared = new Map<string, PageHandle>();

/** `size`: the view's box, "600x400" unless told. `fresh`: a page of its own, for a case about what a page does the first time, or one that leaves its page broken. */
type RigOpts = { size?: string; hardwareGl?: boolean; fresh?: boolean };

export async function rig(query: string, run: (r: Rig) => Promise<void>, { size = "600x400", hardwareGl = false, fresh = false }: RigOpts = {}): Promise<void> {
  const keep = SHARED.includes(query) && !hardwareGl && !fresh;
  let h = keep ? shared.get(query) : undefined;
  // A page of another size draws what a page opened at that size draws ("after a resize the picture is a fresh page's at that size").
  if (h) await h.page.evaluate(`Object.assign(window.__lens.set, structuredClone(window.__start)); window.__lens.resize(${size.replace("x", ", ")})`);
  else {
    h = await openReady(`${server.url}/test/pages/fixtures/lens.html?stage-test&headless${query}&size=${size}`, { ready: "window.__lens !== undefined && window.__stage !== undefined", viewport: hardwareGl ? { width: 2000, height: 1400 } : { width: 1000, height: 600 }, hardwareGl });
    await h.page.evaluate("void (window.__start = structuredClone(window.__lens.set))");
  }
  const page = h;
  const call = <T>(fn: string, ...args: unknown[]): Promise<T> =>
    page.page.evaluate(([f, a]) => (window as unknown as { __lens: Record<string, (...x: unknown[]) => unknown> }).__lens[f as string]!(...(a as unknown[])), [fn, args] as const) as Promise<T>;
  let passed = false;
  try {
    await run({
      h: page,
      call,
      async at(values, ms = 1000) {
        await page.page.evaluate(({ shot, ...rest }) => {
          const { set } = (window as unknown as { __lens: { set: { shot: object } } }).__lens;
          Object.assign(set, rest);
          Object.assign(set.shot, shot);
        }, values);
        await page.stage("seek", ms);
      },
      sharp: (region, way, colour) => call("sharp", region, way ?? "both", colour ?? 0),
      reports: async () => (await page.stage<{ views: { lens: Report[] }[] }>("state")).views[0]!.lens,
    });
    passed = true;
  } finally {
    // After a case that failed the next one gets a new page, so one fault does not show as many.
    if (keep && passed) shared.set(query, page);
    else {
      if (keep) shared.delete(query);
      await page.close();
    }
  }
}

/** The sharpness of the three boards with every effect off. */
export async function plainOf(r: Rig): Promise<Record<"near" | "subject" | "far", number>> {
  await r.at({ shot: { aperture: 0, shutter: 0 } });
  return { near: await r.sharp("near"), subject: await r.sharp("subject"), far: await r.sharp("far") };
}

export const SHUTTER = 1 / 50;
/** World units a second: more than the lens's longest smear (8 px here) for the subject and for the far board, while the shutter is open. */
export const FAST = 10;
