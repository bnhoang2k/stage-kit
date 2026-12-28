// The lens's two blurs: focus and motion. Its light, its levels and its limits are in lens-light.test.ts.
import { describe, expect, it } from "vitest";
import { FAST, SHUTTER, plainOf, rig } from "./lens-rig.ts";
import type { Set } from "./lens-rig.ts";
import { CARD, NO_CARD } from "./rig.ts";

describe("lens focus", () => {
  it("the subject stays sharp and the rest blurs", () =>
    rig("", async (r) => {
      const plain = await plainOf(r);
      expect(Math.min(plain.near, plain.subject, plain.far)).toBeGreaterThan(0.9);
      await r.at({ shot: { aperture: 0.02 } });
      expect(await r.sharp("subject")).toBeGreaterThan(0.9 * plain.subject);
      expect(await r.sharp("near")).toBeLessThan(0.5 * plain.near);
      expect(await r.sharp("far")).toBeLessThan(0.5 * plain.far);
      expect(await r.reports()).toEqual([{ blur: 0, inFrame: true, soft: false, level: "full" }]);
    }));

  it("focus follows the subject to another distance", () =>
    rig("", async (r) => {
      await r.at({ subjectZ: -8 });
      const plain = await r.sharp("subject");
      await r.at({ shot: { aperture: 0.02 } });
      expect(await r.sharp("subject")).toBeGreaterThan(0.9 * plain);
    }));

  it("a distance or a point in the world takes the focus from the subject", () =>
    rig("", async (r) => {
      const plain = await plainOf(r);
      for (const focus of [{ distance: 12 }, { at: [3, 1, -12] }]) {
        await r.at({ shot: { aperture: 0.02, focus } });
        expect(await r.sharp("far"), JSON.stringify(focus)).toBeGreaterThan(0.9 * plain.far);
        expect(await r.sharp("subject"), JSON.stringify(focus)).toBeLessThan(0.5 * plain.subject);
      }
      expect((await r.reports())[0]!.blur).toBeCloseTo(0.04, 6);
    }));

  it("an offset of 1.5 blurs the subject", () =>
    rig("", async (r) => {
      const plain = await plainOf(r);
      await r.at({ shot: { aperture: 0.02, offset: 1.5, soft: true } });
      expect(await r.sharp("subject")).toBeLessThan(0.5 * plain.subject);
      expect(await r.reports()).toEqual([{ blur: 0.01, inFrame: true, soft: true, level: "full" }]);
    }));

  it("all off is the input", () =>
    rig("", async (r) => {
      await r.at({ subjectV: FAST, cameraV: FAST });
      expect(await r.call("fromLayer")).toBeLessThanOrEqual(1 / 255);
    }));

  it("a view of an odd size keeps its last column and row sharp", () =>
    rig("&fill", async (r) => {
      await r.at({ shot: { aperture: 0.02 } });
      expect((await r.h.stage<{ views: { target: unknown }[] }>("state")).views[0]!.target).toEqual({ w: 601, h: 401 });
      expect(await r.sharp("all")).toBeGreaterThan(0.9);
      expect(await r.call("fromLayer")).toBeLessThanOrEqual(1 / 255);
    }, { size: "601x401" }));

  // Light 1 is a white page; 8 is a lamp's. The limit is one for both: what shows is the light that lands beside the edge, not where it came from.
  it.for([
    ["600x400", 1, "software"],
    ["603x403", 1, "software"],
    ["501x335", 1, "software"],
    ["451x301", 1, "software"],
    ["900x600", 1, "software"],
    ["901x601", 1, "software"],
    ["600x400", 8, "software"],
    ["603x403", 8, "software"],
    ["501x335", 8, "software"],
    ["900x600", 8, "software"],
    ["901x601", 8, "software"],
    // At this size a graphics card counts the board's last column of pixels as a quarter covered, and software as not covered.
    ["603x403", 1, "a graphics card"],
    ["603x403", 8, "a graphics card"],
  ] as const)("a sharp bright edge gives no light to the blur round it: %s, light %s, drawn by %s", ([size, bright, by], { skip }) => {
    skip(by === "a graphics card" && CARD === null, NO_CARD);
    return rig("", async (r) => {
      const seen: Record<string, number> = {};
      for (const step of [false, true]) {
        await r.at({ bright, alone: true, step, shot: { aperture: 0 } });
        expect(await r.call("around")).toBeLessThan(0.001);
        for (const light of [false, true]) {
          await r.at({ shot: { aperture: 0.02, light } });
          seen[`${step ? "a step in depth" : "nothing"} behind it, ${light ? "light" : "full"} level`] = await r.call<number>("around");
        }
      }
      expect(Object.entries(seen).filter(([, most]) => !(most <= 1 / 255))).toEqual([]);
      // The blur was on.
      await r.at({ alone: false, step: false });
      expect(await r.sharp("far")).toBeLessThan(0.5);
    }, { size, hardwareGl: by === "a graphics card" });
  });

  // Behind the bars lies one flat colour, so the right difference is 0. Beside an edge LAST reads the blur a little way off it, and must not land on the
  // thing across the gap. The limits, for gaps of 3, 4, 5, 6 and 7 px: what a gap this narrow showed before LAST took that read any farther off, and 1/255.
  it.each([
    ["bright", 0, 0, [0.094, 0.094, 0, 0, 0]],
    ["bright", 0.5, 0, [0.188, 0, 0, 0, 0]],
    ["bright", 0, 20, [0.243, 0.086, 0.027, 0, 0]],
    ["dark", 0, 0, [0.094, 0.094, 0, 0, 0]],
    ["dark", 0.5, 0, [0.188, 0, 0, 0, 0]],
    ["dark", 0, 20, [0.239, 0.086, 0.027, 0, 0]],
  ])("a narrow gap between sharp things shows what is behind it: %s bars, %s px off, turned %s degrees", (kind, off, turn, before) =>
    rig(`&gaps=${kind}&off=${off}&turn=${turn}`, async (r) => {
      await r.at({ shot: { aperture: 0 } });
      await r.call("keep");
      for (const light of [false, true]) {
        await r.at({ shot: { aperture: 0.02, light } });
        const seen = await r.call<number[]>("inGaps");
        expect(seen).toHaveLength(before.length);
        expect(seen.map((most, i) => (most <= before[i]! + 1 / 255 ? "clean" : most)), light ? "light level" : "full level").toEqual(before.map(() => "clean"));
      }
      // The blur was on: with the focus far behind the bars, they blur into every gap.
      await r.at({ shot: { focus: { distance: 12 }, light: false } });
      expect(Math.min(...(await r.call<number[]>("inGaps")))).toBeGreaterThan(0.1);
    }));

  it("the frame's outermost pixel is as blurred as the ones beside it", () =>
    rig("&band", async (r) => {
      await r.at({ shot: { aperture: 0.02 } });
      const inward = (await r.call<number[]>("mean", "inward"))[0]!;
      expect(inward).toBeGreaterThan(0.2);
      expect(Math.abs((await r.call<number[]>("mean", "border"))[0]! - inward)).toBeLessThan(0.1);
    }));

  it("a join shows two layers, each blurred by its own distance", () =>
    rig("", async (r) => {
      const plain = await plainOf(r);
      await r.at({ join: true });
      for (const b of ["near", "subject", "far"] as const) expect(await r.sharp(b), b).toBeGreaterThan(0.9 * plain[b]);
      await r.at({ shot: { aperture: 0.02 } });
      expect(await r.sharp("subject")).toBeGreaterThan(0.9 * plain.subject);
      expect(await r.sharp("far")).toBeLessThan(0.5 * plain.far);
      await r.at({ shot: { focus: { distance: 12 } } });
      expect(await r.sharp("subject")).toBeLessThan(0.5 * plain.subject);
      expect(await r.sharp("far")).toBeGreaterThan(0.9 * plain.far);
    }));
});

describe("lens motion", () => {
  it.each([["mesh", ""], ["group whose mesh is moved and scaled in it", "&group"]])("a moving subject smears along its own path, and nothing else smears: a %s", (_, query) =>
    rig(query, async (r) => {
      await r.at({ subjectV: FAST });
      await r.call("keep");
      const across = await r.sharp("subject", "x");
      await r.at({ shot: { shutter: SHUTTER } });
      const smeared = { x: await r.sharp("subject", "x"), y: await r.sharp("subject", "y") };
      expect(smeared.x).toBeLessThan(0.5 * across);
      // A moving point is read from the half-size picture, so its sharpest step up and down is 0.5, not 1. Across, smeared, it is 0.165: the limit
      // stands midway.
      expect(smeared.y).toBeGreaterThan(0.33);
      expect(await r.call("fromKept", "far")).toBe(0);
    }));

  it.each([["blurred", 0.02], ["as sharp as itself", 0]])("a moving subject in focus smears out over what is behind its outline: %s", (_, aperture) =>
    rig("", async (r) => {
      await r.at({ alone: true, subjectV: FAST, shot: { aperture } });
      // 0.75: the outline falls inside a pixel.
      expect(await r.sharp("outline", "x")).toBeGreaterThan(0.7);
      expect((await r.call<number[]>("mean", "outside"))[0]).toBeLessThanOrEqual(1 / 255);
      await r.at({ shot: { shutter: SHUTTER } });
      // The smear is 8 px long, so an even one steps by an eighth from pixel to pixel.
      expect(await r.sharp("outline", "x")).toBeLessThan(0.33);
      expect((await r.call<number[]>("mean", "outside"))[0]).toBeGreaterThan(0.05);
    }));

  it("the smear goes on past the pixels right beside the outline, over a still background in focus", () =>
    // Twice the size: 8 px of smear lie outside the outline there, and "skirt" is 4 to 6 px off it.
    rig("", async (r) => {
      await r.at({ alone: true, subjectV: FAST });
      expect((await r.call<number[]>("mean", "skirt"))[0]).toBe(0);
      await r.at({ shot: { shutter: SHUTTER } });
      expect((await r.call<number[]>("mean", "skirt"))[0]).toBeGreaterThan(0.05);
    }, { size: "1200x800" }));

  it("a still subject keeps its outline while the world streams past", () =>
    rig("&own=0", async (r) => {
      await r.at({ alone: true, cameraV: FAST, subjectV: FAST, shot: { aperture: 0.02 } });
      const plain = await r.sharp("outline", "x");
      await r.at({ shot: { shutter: SHUTTER } });
      expect(await r.sharp("outline", "x")).toBeGreaterThan(0.9 * plain);
    }));

  it("a moving camera smears what it passes", () =>
    rig("", async (r) => {
      const plain = await plainOf(r);
      await r.at({ cameraV: FAST, shot: { shutter: SHUTTER } });
      expect(await r.sharp("far", "x")).toBeLessThan(0.5 * plain.far);
    }));

  it("a picture beside a cut is not smeared across it, when `at` poses the shot of the picture's own time", () =>
    rig("&cut", async (r) => {
      const plain = await plainOf(r);
      await r.at({ shot: { shutter: SHUTTER } });
      for (const region of ["subject", "far"] as const) expect(await r.sharp(region, "x"), region).toBeGreaterThan(0.9 * plain[region]);
    }));

  it("it is smeared across the cut when `at` poses the shot of the time it is asked for", () =>
    rig("&cut=t", async (r) => {
      const plain = await plainOf(r);
      await r.at({ shot: { shutter: SHUTTER } });
      expect(await r.sharp("far", "x")).toBeLessThan(0.5 * plain.far);
    }));

  it("a zoomed camera's subject smears out to its sides", () =>
    rig("", async (r) => {
      await r.at({ zoom: 2, subjectV: FAST });
      const plain = await r.sharp("side", "x");
      expect(plain).toBeGreaterThan(0.9);
      await r.at({ shot: { shutter: SHUTTER } });
      expect(await r.sharp("side", "x")).toBeLessThan(0.5 * plain);
    }));

  it.each<[string, string, Set, number]>([
    ["with the shutter at 0", "", { subjectV: FAST, cameraV: FAST, shot: { shutter: 0 } }, 0],
    ["with the shutter left out", "", { subjectV: FAST, cameraV: FAST }, 0],
    ["with no `at`", "&noat", { subjectV: FAST, cameraV: FAST, shot: { shutter: SHUTTER } }, 0],
    ["while the camera and the subject stand still", "", { shot: { shutter: SHUTTER } }, 0],
    ["once a draw while the subject moves", "", { subjectV: FAST, shot: { shutter: SHUTTER } }, 4],
    ["once a draw while the camera moves", "", { cameraV: FAST, shot: { shutter: SHUTTER } }, 4],
  ])("reads the subject's points only for motion blur: %s", (_, query, values, count) =>
    rig(query, async (r) => {
      await r.at({ ...values, shot: { aperture: 0.01, ...values.shot } });
      expect(await r.call("pointsRead")).toBe(count);
    }));

  it("a plain box that is not in the scene can stand in for the subject: the picture is the same", async () => {
    const seen: number[] = [];
    for (const query of ["", "&standin"])
      await rig(query, async (r) => {
        await r.at({ subjectV: FAST, cameraV: 1, shot: { aperture: 0.01, shutter: SHUTTER } });
        seen.push(await r.call("hash"), (await r.reports())[0]!.blur, await r.call("pointsRead"));
        expect((await r.reports())[0]!.inFrame).toBe(true);
      });
    const [hash, blur] = seen;
    expect(seen).toEqual([hash, blur, 4, hash, blur, 0]);
  });

  it("nothing smears with no `at`", () =>
    rig("&noat", async (r) => {
      await r.at({ cameraV: FAST, subjectV: FAST, shot: { shutter: SHUTTER } });
      expect(await r.call("fromLayer")).toBeLessThanOrEqual(1 / 255);
    }));

  it("ownBlur 0 leaves a moving subject sharp", () =>
    rig("&own=0", async (r) => {
      const plain = await plainOf(r);
      await r.at({ subjectV: FAST, shot: { shutter: SHUTTER } });
      expect(await r.sharp("subject")).toBeGreaterThan(0.9 * plain.subject);
    }));
});
