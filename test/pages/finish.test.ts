import { describe, expect, it } from "vitest";
import { waitFrames as frames } from "../../src/checks/check.ts";
import type { PageHandle } from "../../src/checks/harness.ts";
import { lightGrade } from "../../src/finish/light.ts";
import type { GradeInput } from "../../src/types.ts";
import { openReady, serveRepo } from "./rig.ts";

const server = serveRepo();

type State = { t: number; bloomRuns: number; caps: { float: boolean }; views: { id: string; finish: string }[] };
type Fx = {
  fx: { grade: GradeInput; light: number };
  row(y: number, x0: number, x1: number): number[][];
  px(x: number, y: number): number[];
  readView(x: number, y: number): number[];
  agxRef(v: number): number;
};

const PAGE = "/test/pages/fixtures/hdr.html";
// The view's box on the page is (100, 100, 600, 400); fixture points below are page CSS px.
// The 4.0 spot is 20 x 20, centred at (400, 250).
const NEAR_SPOT = { x: 430, y: 250 }; // 20 px right of the spot's right edge, on the 0.2 ground
const NEAR_EDGE = { x: 415, y: 250 }; // 5 px right of the spot's right edge
const GREY_18 = { x: 180, y: 250 }; // the 0.18 patch's centre
const OPAQUE = { x: 250, y: 450 }; // the opaque 0.5 patch's centre
const HALF = { x: 550, y: 450 }; // the 50% coverage 0.5 patch's centre
const COLOUR = { x: 400, y: 450 }; // the coloured patch's centre (?colour only)
/** No look but the tone curve: no vignette, grain or bloom, so a pixel reads the curve plus at most the dither. */
const PLAIN: GradeInput = { vignette: 0, grain: 0, bloom: { strength: 0 } };

const open = (query = ""): Promise<PageHandle> =>
  openReady(`${server.url}${PAGE}?stage-test&headless${query}`, { viewport: { width: 1280, height: 720 }, frames: 4 });

const fx = <T>(h: PageHandle, fn: (f: Fx, arg: unknown) => T, arg?: unknown): Promise<T> =>
  h.page.evaluate(([src, a]) => new Function("f", "a", `return (${src as string})(f, a)`)((window as unknown as { __fx: Fx }).__fx, a) as T, [fn.toString(), arg] as const);
const state = (h: PageHandle): Promise<State> => h.stage<State>("state");

async function grade(h: PageHandle, g: GradeInput): Promise<void> {
  await fx(h, (f, a) => {
    f.fx.grade = a as GradeInput;
  }, g);
  await frames(h, 3);
}

const px = (h: PageHandle, p: { x: number; y: number }): Promise<number[]> => fx(h, (f, a) => f.px((a as number[])[0] as number, (a as number[])[1] as number), [p.x, p.y]);

/** The red channel's mean over a 5 x 5 patch centred on p. */
async function patch(h: PageHandle, p: { x: number; y: number }): Promise<number> {
  const rows = await fx(h, (f, a) => {
    const [x, y] = a as number[];
    const out: number[][][] = [];
    for (let dy = -2; dy <= 2; dy++) out.push(f.row((y as number) + dy, (x as number) - 2, (x as number) + 3));
    return out;
  }, [p.x, p.y]);
  const reds = rows.flat().map((c) => c[0] ?? 0);
  return reds.reduce((s, v) => s + v, 0) / reds.length;
}

describe("finishing pass", () => {
  it("hdr-headroom: the view target holds light above 1.0 at the spot", async () => {
    const h = await open();
    try {
      // Box px: the spot is at (300, 150), the ground at (300, 50).
      const spot = await fx(h, (f) => f.readView(300, 150));
      const ground = await fx(h, (f) => f.readView(300, 50));
      for (let i = 0; i < 3; i++) expect(spot[i]).toBeGreaterThan(1);
      // Half-float storage of 0.2 is exact to 1/2048 (10 mantissa bits).
      for (let i = 0; i < 3; i++) expect(Math.abs((ground[i] ?? 0) - 0.2)).toBeLessThan(1 / 1024);
    } finally {
      await h.close();
    }
  });

  it("light above white blooms", async () => {
    const h = await open();
    try {
      await grade(h, { vignette: 0, grain: 0 });
      const on = await patch(h, NEAR_SPOT);
      await grade(h, PLAIN);
      const off = await patch(h, NEAR_SPOT);
      // The dither moves each byte by at most 1 per draw, so two means of the same light differ by at most 2.
      expect(on - off).toBeGreaterThan(2);
    } finally {
      await h.close();
    }
  });

  it("under reduced motion the grain holds: two draws inside the view are equal", async () => {
    const h = await open();
    try {
      await h.page.emulateMedia({ reducedMotion: "reduce" });
      await h.page.waitForFunction("window.__stage.state().reduced === true", undefined, { timeout: 15_000 });
      await frames(h, 2);
      const read = (): Promise<number[][]> => fx(h, (f) => f.row(200, 110, 380));
      const first = await read();
      await frames(h, 3);
      // The same row moves with the seed in "no grain on the page" below; held, it is byte for byte the same.
      expect(await read()).toEqual(first);
    } finally {
      await h.close();
    }
  });

  it("no grain on the page", async () => {
    const h = await open();
    try {
      // The page: rows outside the view's box (above it, left and right of it), and a row inside the box where the
      // scene drew nothing (y 410, in the empty strip between the ground and the patches), where alpha is 0.
      // Then one row inside the view on the 0.2 ground.
      const read = (): Promise<{ page: number[][][]; view: number[][] }> =>
        fx(h, (f) => ({ page: [f.row(50, 0, 1280), f.row(250, 0, 100), f.row(250, 700, 1280), f.row(410, 100, 700)], view: f.row(200, 110, 380) }));
      const first = await read();
      await frames(h, 1);
      const second = await read();
      // The seed moved: the grain inside the view differs between the two draws.
      expect(JSON.stringify(second.view)).not.toBe(JSON.stringify(first.view));
      // Outside the view, both draws are the same transparent pixels.
      expect(second.page).toEqual(first.page);
      for (const r of first.page) for (const p of r) expect(p).toEqual([0, 0, 0, 0]);
    } finally {
      await h.close();
    }
  });

  it("film curve is the default: mid-grey 0.18 maps to three's AgX within 2/255", async () => {
    const h = await open();
    try {
      await grade(h, PLAIN);
      const got = await px(h, GREY_18);
      const want = await fx(h, (f) => f.agxRef(0.18));
      // The plain sRGB encode of 0.18, so the check can tell the curve from no curve.
      const plain = Math.round((1.055 * Math.pow(0.18, 1 / 2.4) - 0.055) * 255);
      expect(Math.abs(want - plain)).toBeGreaterThan(2);
      for (let i = 0; i < 3; i++) expect(Math.abs((got[i] ?? -999) - want)).toBeLessThanOrEqual(2);
      expect(got[3]).toBe(255);
    } finally {
      await h.close();
    }
  });

  it("light works before the tone curve", async () => {
    const h = await open();
    try {
      const light = { contrast: 1.25, saturation: 1, split: 0 };
      await grade(h, { ...PLAIN, light });
      // 0.18 sits beside the 0.16 pivot, so contrast barely moves it; the 0.5 patch is where a wrong place for the step shows.
      for (const [at, v] of [[GREY_18, 0.18], [OPAQUE, 0.5]] as const) {
        const got = await px(h, at);
        const want = await fx(h, (f, x) => f.agxRef(x as number), lightGrade([v, v, v], light)[0]);
        for (let i = 0; i < 3; i++) expect(Math.abs((got[i] ?? -999) - want)).toBeLessThanOrEqual(2);
      }
      // The control: on the 0.5 patch the new value moves the byte by more than the tolerance.
      const [moved, plain] = await fx(h, (f, x) => [f.agxRef(x as number), f.agxRef(0.5)], lightGrade([0.5, 0.5, 0.5], light)[0]);
      expect(Math.abs((moved ?? 0) - (plain ?? 0))).toBeGreaterThan(2);
    } finally {
      await h.close();
    }
  });

  it("light's defaults change nothing: a view with no light set draws the tone curve of the untouched value", async () => {
    const h = await open();
    try {
      await grade(h, PLAIN);
      for (const [at, v] of [[GREY_18, 0.18], [OPAQUE, 0.5]] as const) {
        const got = await px(h, at);
        const want = await fx(h, (f, x) => f.agxRef(x as number), v);
        for (let i = 0; i < 3; i++) expect(Math.abs((got[i] ?? -999) - want)).toBeLessThanOrEqual(2);
      }
    } finally {
      await h.close();
    }
  });

  it("light on a colour: saturation and split each land where lightGrade puts them", async () => {
    const h = await open("&colour");
    try {
      // Tone "none" is a clamp, so the byte to expect is the plain sRGB encode of lightGrade's answer.
      const light = { contrast: 1.25, saturation: 0.5, split: 0.8 };
      await grade(h, { ...PLAIN, tone: "none", light });
      const got = await px(h, COLOUR);
      const encode = (v: number): number => Math.round((v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(Math.min(v, 1), 1 / 2.4) - 0.055) * 255);
      const want = lightGrade([0.4, 0.2, 0.1], light).map(encode);
      for (let i = 0; i < 3; i++) expect(Math.abs((got[i] ?? -999) - (want[i] ?? 0))).toBeLessThanOrEqual(2);
    } finally {
      await h.close();
    }
  });

  it("no float fallback: the page draws and no bloom pass runs", async () => {
    const float = await open();
    let floatGround: number;
    try {
      await grade(float, { vignette: 0, grain: 0 });
      floatGround = await patch(float, { x: 200, y: 200 });
      // The control: with float buffers the bloom pyramid is built.
      expect((await state(float)).bloomRuns).toBeGreaterThan(0);
    } finally {
      await float.close();
    }
    const h = await open("&nofloat");
    try {
      await grade(h, { vignette: 0, grain: 0 });
      const s = await state(h);
      expect(s.caps.float).toBe(false);
      expect(s.bloomRuns).toBe(0);
      const ground = await patch(h, { x: 200, y: 200 });
      expect((await px(h, { x: 200, y: 200 }))[3]).toBe(255);
      // sRGB8 storage moves 0.2 by under half a step (under one output byte after the curve), plus the dither's 1 per draw.
      expect(Math.abs(ground - floatGround)).toBeLessThanOrEqual(3);
    } finally {
      await h.close();
    }
  });

  it("half alpha keeps its colour", async () => {
    const h = await open();
    try {
      await grade(h, PLAIN);
      const opaque = await px(h, OPAQUE);
      const half = await px(h, HALF);
      expect(opaque[3]).toBe(255);
      expect(Math.abs((half[3] ?? 0) - 128)).toBeLessThanOrEqual(1);
      // Premultiplied, the half pixel is the opaque colour times 0.5. Each byte carries at most 1 of dither and 0.5 of
      // rounding, so twice the half byte is within 3 of its true value and the opaque byte within 1.5: at most 4 apart.
      for (let i = 0; i < 3; i++) expect(Math.abs(2 * (half[i] ?? 0) - (opaque[i] ?? 0))).toBeLessThanOrEqual(4);
    } finally {
      await h.close();
    }
  });

  it("a grey just above the threshold blooms", async () => {
    const h = await open();
    try {
      // Grey 1.05 against threshold 1.0: 0.05 of it is above. Strength 20 lifts that small glow clear of the dither;
      // when the firefly divide runs before the threshold (1.05 / 1.126 < 1), nothing blooms at any strength.
      await fx(h, (f) => {
        f.fx.light = 1.05;
      });
      await grade(h, { vignette: 0, grain: 0, bloom: { strength: 20 } });
      const on = await patch(h, NEAR_EDGE);
      await grade(h, PLAIN);
      const off = await patch(h, NEAR_EDGE);
      // Two means of the same light differ by at most 2 (the dither moves each byte by at most 1 per draw).
      expect(on - off).toBeGreaterThan(2);
    } finally {
      await h.close();
    }
  });

  it("bloom stays inside the view that made it", async () => {
    const h = await open("&pair");
    try {
      await grade(h, { vignette: 0, grain: 0 });
      // View a's spot ends at page x 390; the views share the edge at x 400. Rows y 245 to 255.
      const read = (x0: number, x1: number): Promise<number[][][]> =>
        fx(h, (f, a) => {
          const [l, r] = a as number[];
          const out: number[][][] = [];
          for (let y = 245; y <= 255; y++) out.push(f.row(y, l as number, r as number));
          return out;
        }, [x0, x1]);
      const litA = await read(392, 399);
      const litB = await read(401, 417);
      await fx(h, (f) => {
        f.fx.light = 0.2;
      });
      await frames(h, 3);
      const darkA = await read(392, 399);
      const darkB = await read(401, 417);
      const red = (rows: number[][][]): number[] => rows.flat().map((c) => c[0] ?? 0);
      const mean = (v: number[]): number => v.reduce((s, x) => s + x, 0) / v.length;
      // The light is there and glows in its own view, between the spot and the shared edge.
      expect(mean(red(litA)) - mean(red(darkA))).toBeGreaterThan(2);
      // View b is the same with or without a's light: each pixel within the 2 the dither allows across two draws.
      const lb = red(litB);
      const db = red(darkB);
      const worst = Math.max(...lb.map((v, i) => Math.abs(v - (db[i] ?? -999))));
      expect(worst).toBeLessThanOrEqual(2);
    } finally {
      await h.close();
    }
  });

  it("a plain view ignores its grade and draws what the identity grade draws, encode and dither included", async () => {
    // The identity grade scenes used before the plain finish existed: every value leaves the light alone.
    const IDENTITY: GradeInput = { exposure: 1, tone: "none", contrast: 1, saturation: 1, lift: 0, gain: 1, vignette: 0, grain: 0, bloom: { strength: 0 } };
    const rows = async (query: string, look: GradeInput): Promise<number[][][]> => {
      const h = await open(query);
      try {
        if (query.includes("plain")) expect((await state(h)).views.find((v) => v.id === "hdr")?.finish).toBe("plain");
        await grade(h, look);
        // The dither is seeded by the frame index, and two pages read live are often a frame apart: two seeds differ by up to 2. A seek sets the index
        // from its time and leaves the loop halted, so both pages and both rows are read with one seed.
        await h.stage("seek", 1000);
        // The 4.0 spot and its ground, the 0.18 patch, and both bottom-strip patches (opaque, and 50% coverage).
        return await Promise.all([250, 450].map((y) => fx(h, (f, y0) => f.row(y0 as number, 150, 650), y)));
      } finally {
        await h.close();
      }
    };
    const film = await rows("", IDENTITY);
    // A loud grade on the plain view: if the plain finish read it, the vignette, grain and bloom would move these pixels.
    const plain = await rows("&plain", { exposure: 2, tone: "agx", vignette: 0.35, grain: 0.12, bloom: { strength: 1 } });
    let worst = 0;
    film.forEach((row, r) => row.forEach((p, i) => p.forEach((c, k) => (worst = Math.max(worst, Math.abs(c - (plain[r]?.[i]?.[k] ?? -999)))))));
    // One seed, one dither: the same pixels.
    expect(worst).toBe(0);
  });

  it("a bypass view is listed and written raw", async () => {
    const h = await open();
    try {
      expect((await state(h)).views.map((v) => [v.id, v.finish])).toEqual([
        ["hdr", "film"],
        ["raw", "bypass"],
      ]);
      // View "raw" is a flat linear 0.25 at (800, 450, 200, 200). Raw: the stored byte is 0.25 * 255, not its sRGB
      // encode (137) or any curve, and no grain or dither moves it between draws.
      const first = await fx(h, (f) => f.row(550, 810, 990));
      await frames(h, 1);
      const second = await fx(h, (f) => f.row(550, 810, 990));
      expect(second).toEqual(first);
      for (const p of first) {
        // 63.75 rounds to 64; the GL spec lets a conversion to 8 bits land on either neighbour.
        for (let i = 0; i < 3; i++) expect(Math.abs((p[i] ?? -999) - 0.25 * 255)).toBeLessThan(1);
        expect(p[3]).toBe(255);
      }
    } finally {
      await h.close();
    }
  });
});
