// The lens's light (air, contact, halation), its levels, programs and passes, and what it does where it cannot draw. Its blurs are in lens.test.ts.
import { describe, expect, it } from "vitest";
import { LENS_SAMPLES } from "../../src/lens/shaders.ts";
import { FAST, SHUTTER, plainOf, rig, server } from "./lens-rig.ts";
import type { Range, Region, Report, Rig, Set, ShotValues } from "./lens-rig.ts";
import { CARD, NO_CARD, openReady, withCss } from "./rig.ts";

/** The page's console errors from now on. */
function errorsOf(r: Rig): string[] {
  const errors: string[] = [];
  r.h.page.on("console", (m) => void (m.type() === "error" && errors.push(m.text())));
  r.h.page.on("pageerror", (e) => void errors.push(e.message));
  return errors;
}

describe("lens air", () => {
  it("shafts stop at shadows", () =>
    rig("&room", async (r) => {
      await r.at({});
      await r.call("keep");
      await r.at({ air: true });
      const beam = await r.call<Range>("against", "beam", "less");
      expect(Math.min(...beam.least)).toBeGreaterThanOrEqual(0.02);
      for (const dark of ["under", "over"]) expect(await r.call("fromKept", dark), dark).toBeLessThanOrEqual(0.002);
    }));

  it("airGlow adds its own light on the rays through it, and nowhere else", () =>
    rig("&room&glow=ball", async (r) => {
      await r.at({ air: true });
      await r.call("keep");
      await r.at({ glow: 0.1 });
      const ball = await r.call<Range>("against", "ball", "less");
      expect(ball.least[0]).toBeGreaterThan(0.02);
      expect([...ball.least.slice(1), ...ball.most.slice(1)]).toEqual([0, 0, 0, 0]);
      for (const away of ["right", "low"]) expect(await r.call("fromKept", away), away).toBe(0);
    }));

  it("an airGlow that does not compile is an error that names it", () =>
    rig("&room&glow=broken", async (r) => {
      const errors = errorsOf(r);
      await r.at({ air: true });
      expect(errors.join("\n")).toMatch(/Material Name: .*airGlow/);
    }));

  it("a light whose target is not in the scene lights a moment one way, however often the lens has drawn", () =>
    rig("&room&loose", async (r) => {
      const seen: number[] = [];
      for (const ms of [1000, 2000, 1000]) {
        await r.at({ air: true }, ms);
        seen.push(await r.call("hash"));
      }
      expect(seen[2]).toBe(seen[0]);
    }));

  it.each([["VSMShadowMap", "&vsm", 1], ["default", "", 0]])("the lens warns once of a shadow map it cannot read, and of no other: the %s type", (_, query, times) =>
    rig(`&room${query}`, async (r) => {
      const warnings: string[] = [];
      r.h.page.on("console", (m) => void (/createLens.*VSMShadowMap/.test(m.text()) && warnings.push(m.type())));
      for (const ms of [1000, 2000]) await r.at({ air: true }, ms);
      expect(warnings).toEqual(Array(times).fill("warning"));
    }, { fresh: true }));

  it("a light with no shadow map yet draws no shafts, and no error", () =>
    rig("&room&nomap", async (r) => {
      const errors = errorsOf(r);
      await r.at({ air: true });
      expect(await r.call("fromLayer")).toBeLessThanOrEqual(1 / 255);
      expect(errors).toEqual([]);
    }));
});

describe("lens contact", () => {
  /** 10 cm, half the box's side. */
  const contact = { reach: 0.1 };

  it("darkens the floor at the foot of the box, and not the open floor", () =>
    rig("&room", async (r) => {
      await r.at({});
      await r.call("keep");
      await r.at({ shot: { contact } });
      expect(Math.max(...(await r.call<Range>("against", "gap", "share")).most)).toBeLessThan(0.9);
      const open = await r.call<Range>("against", "open", "share");
      expect(Math.min(...open.least)).toBeGreaterThan(0.99);
      expect(Math.max(...open.most)).toBeLessThan(1.01);
    }));

  // A misread slope shows there as dark bands, and which rows are misread depends on how the pixels round, so on what draws them. Each half of the cure
  // has its sizes: with rays not through the middle of the pixel read, 0.93 on a card at 450x300; with the slope read over two pixels, 0.987 at 1800x1200.
  it.for([
    [0.4, "600x400", "software"],
    [0.4, "900x600", "software"],
    [0.1, "450x300", "a graphics card"],
    [0.4, "450x300", "a graphics card"],
    [0.4, "600x400", "a graphics card"],
    [0.4, "900x600", "a graphics card"],
    [0.1, "1200x800", "a graphics card"],
    [0.4, "1200x800", "a graphics card"],
    [0.4, "1800x1200", "a graphics card"],
    [0.4, "1801x1201", "a graphics card"],
  ] as const)("leaves open floor alone: a reach of %s at %s, drawn by %s", ([reach, size, by], { skip }) => {
    skip(by === "a graphics card" && CARD === null, NO_CARD);
    return rig("&room", async (r) => {
      await r.at({});
      await r.call("keep");
      for (const light of [false, true]) {
        await r.at({ shot: { contact: { reach }, light } });
        const level = light ? "light level" : "full level";
        expect(Math.max(...(await r.call<Range>("against", "gap", "share")).most), level).toBeLessThan(0.95);
        const open = await r.call<Range>("against", "open", "share");
        expect(Math.min(...open.least), level).toBeGreaterThan(0.99);
        expect(Math.max(...open.most), level).toBeLessThan(1.01);
      }
    }, { size, hardwareGl: by === "a graphics card" });
  });

  // The camera's turn puts the floor along each border in turn. Near one, the slope's step on that side ends outside the picture. Without the check for
  // that: 0.83 at the right and 0.70 at the top on a card, where the step came to nothing; 0.98 at the left in software and at the bottom on a card at
  // 1800x1200, where it only came out short.
  it.for([
    ["601x401", "software"],
    ["600x400", "a graphics card"],
    ["1800x1200", "a graphics card"],
  ] as const)("leaves open floor alone up to every border of the picture: %s, drawn by %s", ([size, by], { skip }) => {
    skip(by === "a graphics card" && CARD === null, NO_CARD);
    return rig("&room", async (r) => {
      const seen: Record<string, number> = {};
      for (const [side, roll] of [["bottom", 0], ["top", 180], ["left", 90], ["right", -90]] as const) {
        // At 2 s the camera is 2 m to the left, and the box out of the frame.
        await r.at({ cameraV: -2, roll, shot: { contact: { reach: 0.4, strength: 0 } } }, 2000);
        await r.call("keep");
        for (const light of [false, true]) {
          await r.at({ shot: { contact: { reach: 0.4 }, light } }, 2000);
          seen[`the floor along the ${side}, ${light ? "light" : "full"} level`] = await r.call<number>("onFloor");
        }
      }
      // Infinity: no pixel showed the floor, so nothing was checked.
      expect(Object.entries(seen).filter(([, least]) => !(Number.isFinite(least) && least > 0.99))).toEqual([]);
    }, { size, hardwareGl: by === "a graphics card" });
  });

  // The two borders where a step that ends outside the picture comes to nothing. Without the check software drew no shade of its own there: the light
  // left was 0.86 at the right and 0.91 at the top, from the shade the smoothing spreads from farther in.
  it.for([
    ["601x401", "software"],
    ["600x400", "a graphics card"],
  ] as const)("shades the foot of the box up to the picture's right and top borders: %s, drawn by %s", ([size, by], { skip }) => {
    skip(by === "a graphics card" && CARD === null, NO_CARD);
    return rig("&room", async (r) => {
      for (const [region, roll, zoom] of [["footRight", -90, 1.69], ["footTop", 180, 1.13]] as const) {
        // At 2 s the box is in the middle, and at this zoom the picture ends a centimetre or two in front of it.
        await r.at({ cameraV: -0.25, roll, zoom, shot: { contact: { reach: 0.4, strength: 0 } } }, 2000);
        await r.call("keep");
        for (const light of [false, true]) {
          await r.at({ shot: { contact: { reach: 0.4 }, light } }, 2000);
          expect(Math.max(...(await r.call<Range>("against", region, "share")).most), `${region}, ${light ? "light" : "full"} level`).toBeLessThan(0.8);
        }
      }
    }, { size, hardwareGl: by === "a graphics card" });
  });

  it("does not shade a lamp", () =>
    rig("&room", async (r) => {
      await r.at({});
      await r.call("keep");
      await r.at({ shot: { contact } });
      expect(await r.call("fromKept", "lamp")).toBeLessThanOrEqual(1 / 255);
    }));
});

describe("lens halation", () => {
  it("a bright lamp gets a glow more red than blue, and a grey surface none", () =>
    rig("&room", async (r) => {
      await r.at({});
      await r.call("keep");
      await r.at({ shot: { halation: 1 } });
      const beside = await r.call<Range>("against", "beside", "less");
      expect(Math.min(...beside.least)).toBeGreaterThan(0);
      expect(beside.least[0]).toBeGreaterThan(0.02);
      expect(beside.least[0]).toBeGreaterThan(2 * beside.most[2]!);
      for (const grey of ["open", "above"]) expect(await r.call("fromKept", grey), grey).toBeLessThanOrEqual(1 / 255);
    }));

  it("a lamp of 5000 leaves a finite picture, at both levels", () =>
    rig("&room&bright=5000", async (r) => {
      for (const light of [false, true]) {
        await r.at({ ...ALL_ROOM, shot: { ...ALL_ROOM.shot, light } });
        expect((await r.call<number[]>("mean", "lamp"))[0]).toBeGreaterThan(1000);
        expect(await r.call("finite"), `light: ${light}`).toBe(true);
      }
    }));

  for (const bad of ["nan", "inf"]) {
    it(`one pixel that is ${bad} spreads no further`, async () => {
      const open = (query: string): Promise<number[]> => {
        let mean: number[] = [];
        return rig(`&room${query}`, async (r) => {
          await r.at(ALL_ROOM);
          expect(await r.call("finite")).toBe(true);
          mean = await r.call<number[]>("mean", "open");
        }).then(() => mean);
      };
      const plain = await open("");
      (await open(`&bad=${bad}`)).forEach((v, i) => expect(v).toBeCloseTo(plain[i]!, 2));
    });
  }
});

describe("lens edges", () => {
  it("a white line near a corner softens and its red and blue part, and one at the centre stays", () =>
    rig("&lines", async (r) => {
      await r.at({});
      await r.call("keep");
      // In green: the fringing moves red and blue off their pixels, which softens those too.
      const plain = await r.sharp("corner", "x", 1);
      expect(plain).toBeGreaterThan(0.9);
      expect(await r.call("fringe", "corner")).toBe(0);
      await r.at({ shot: { edges: 1 } });
      expect(await r.sharp("corner", "x", 1)).toBeLessThan(0.8 * plain);
      expect(await r.call("fringe", "corner")).toBeGreaterThan(0.1);
      expect(await r.call("fromKept", "middle")).toBeLessThanOrEqual(1 / 255);
    }));
});

/** Every effect at once: on the boards, with everything in motion, and in the room. */
const ALL_BOARDS: Set = { cameraV: 1, subjectV: -1, shot: { aperture: 0.02, shutter: SHUTTER, halation: 1, edges: 1 } };
const ALL_ROOM: Set = { air: true, shot: { aperture: 0.02, focus: { distance: 3 }, contact: { reach: 0.1 }, halation: 1, edges: 1 } };

describe("lens defaults", () => {
  it.each<[string, string, ShotValues]>([
    ["halation", "&room", { edges: 0 }],
    ["edges", "&lines", { halation: 0 }],
  ])("%s left out is 1", (name, query, rest) =>
    rig(query, async (r) => {
      const seen: number[] = [];
      for (const v of [undefined, 1, 0]) {
        await r.at({ shot: { ...rest, [name]: v } });
        seen.push(await r.call("hash"));
      }
      expect(seen[0]).toBe(seen[1]);
      expect(seen[0]).not.toBe(seen[2]);
    }));
});

describe("lens levels", () => {
  it("the full level takes the samples bar 02's own lens took", () => {
    expect(LENS_SAMPLES.full).toEqual({ smear: 14, disc: 54, air: 22, contact: 14 });
  });

  it.each<[string, Set, Region[]]>([
    ["boards", ALL_BOARDS, ["near", "subject", "far", "all"]],
    ["room", ALL_ROOM, ["beam", "gap", "open", "lamp", "beside", "all"]],
  ])("the light level keeps the light of every region within 5%% and builds no program: the %s", (name, values, regions) =>
    rig(name === "room" ? "&room" : "", async (r) => {
      const means = async (): Promise<number[][]> => {
        const out: number[][] = [];
        for (const region of regions) out.push(await r.call("mean", region));
        return out;
      };
      await r.at(values);
      const [full, built] = [await means(), await r.call("built")];
      expect((await r.reports()).map((x) => x.level)).toEqual(["full"]);
      await r.at({ shot: { light: true } });
      const light = await means();
      expect((await r.reports()).map((x) => x.level)).toEqual(["light"]);
      regions.forEach((region, i) => {
        for (let c = 0; c < 3; c++) expect(Math.abs(light[i]![c]! / full[i]![c]! - 1), `${region}, colour ${c}`).toBeLessThanOrEqual(0.05);
      });
      await r.at({ shot: { light: false } });
      expect(await r.call("built")).toBe(built);
    }, { fresh: true }));

  it.each<[string, string, Set]>([
    ["blur discs", "", { shot: { aperture: 0.02 } }],
    ["motion blur", "", { cameraV: 1, shot: { shutter: SHUTTER } }],
    ["shafts", "&room", { air: true }],
    ["contact darkening", "&room", { shot: { contact: { reach: 0.1 } } }],
  ])("each effect's samples follow the level: the %s", (_, query, values) =>
    rig(query, async (r) => {
      const seen: number[] = [];
      for (const light of [false, true, false]) {
        await r.at({ ...values, shot: { ...values.shot, light } });
        seen.push(await r.call("hash"));
      }
      expect(seen[1]).not.toBe(seen[0]);
      expect(seen[2]).toBe(seen[0]);
    }));
});

describe("lens with no float targets", () => {
  it.each([["the layer main", false], ["a join", true]])("shows the picture the scene draws with no lens, from %s", (_, join) =>
    rig("&room&nofloat", async (r) => {
      const errors = errorsOf(r);
      await r.at({ bare: true });
      await r.call("keep");
      // Grey 0.5: the floor's light went through the 8 bits and back.
      expect(await r.call("mean", "open")).toEqual([expect.closeTo(188 / 255, 3), expect.closeTo(188 / 255, 3), expect.closeTo(188 / 255, 3)]);
      await r.at({ ...ALL_ROOM, bare: false, join });
      expect(await r.call("supported")).toBe(false);
      expect(await r.call("fromKept", "all")).toBeLessThanOrEqual(1 / 255);
      expect(await r.reports()).toEqual([]);
      expect(errors).toEqual([]);
    }));

  it("a stage with float targets is supported", () =>
    rig("", async (r) => {
      await r.at({});
      expect(await r.call("supported")).toBe(true);
    }));
});

describe("lens in a scene that declares resample", () => {
  it("draws its effects into the scene's side target", () =>
    rig("&resample", async (r) => {
      const plain = await plainOf(r);
      await r.at({ shot: { aperture: 0.02 } });
      expect(await r.call("supported")).toBe(true);
      expect(await r.sharp("subject")).toBeGreaterThan(0.9 * plain.subject);
      expect(await r.sharp("far")).toBeLessThan(0.7 * plain.far);
      expect(await r.reports()).toHaveLength(1);
    }));

  it("draws none straight into the view, and says so", () =>
    rig("&resample=direct", async (r) => {
      const plain = await plainOf(r);
      await r.at({ shot: { aperture: 0.02 } });
      expect(await r.call("supported")).toBe(false);
      expect(await r.sharp("far")).toBe(plain.far);
      expect(await r.reports()).toEqual([]);
    }));
});

describe("lens programs", () => {
  it.each([["float targets", ""], ["no float targets", "&nofloat"]])("after warm() no draw builds one: with %s", (_, query) =>
    rig(`&room&warm${query}`, async (r) => {
      await r.at(ALL_ROOM);
      expect(await r.call("passes")).toBeGreaterThan(0);
      expect(await r.call("built")).toBe(0);
    }));

  it.each([["float targets", "", 10], ["no float targets", "&nofloat", 1]])("dispose() frees every one: with %s", (_, query, count) =>
    rig(`&life${query}`, async (r) => {
      const [before, warm, after] = await r.call<number[]>("life");
      expect(warm! - before!).toBe(count);
      expect(after).toBe(before);
    }));
});

describe("lens passes", () => {
  it("with every effect off the picture is the input, and the passes of air, contact and halation do not run", () =>
    rig("&room", async (r) => {
      const contact = { reach: 0.1 };
      const run: Record<string, number> = {};
      const steps: Record<string, Set> = {
        off: {},
        contact: { shot: { contact } },
        both: { air: true },
        zero: { air: false, shot: { contact: { reach: 0 } } },
        halation: { shot: { halation: 1 } },
        edges: { shot: { halation: 0, edges: 1 } },
        none: { shot: { edges: 0 } },
      };
      for (const [name, values] of Object.entries(steps)) {
        await r.at(values);
        run[name] = await r.call("passes");
        if (["off", "zero", "none"].includes(name)) expect(await r.call("fromLayer"), name).toBeLessThanOrEqual(1 / 255);
      }
      const off = run["off"] as number;
      expect(off).toBeGreaterThan(0);
      // The edges are a few lookups in the last pass, with no pass of their own.
      expect(run).toEqual({ off, contact: off + 2, both: off + 2, zero: off, halation: off + 2, edges: off, none: off });
    }));
});

describe("lens reports", () => {
  it("go to the view being drawn: a hand-off in view b that draws view a's live scene", async () => {
    // Both boxes at a quarter of their size: the case reads reports, and no picture.
    const h = await openReady(`${server.url}/test/pages/fixtures/faults/lens-focus.html?stage-test&ok&handoff&side`, { ready: "window.__stage !== undefined", viewport: { width: 400, height: 900 }, initScripts: [withCss(".ph { width: 150px; height: 100px }")] });
    type State = { views: { id: string; restSince: number | null; lens: Report[] | null }[]; handoffs: { p: number }[] };
    const read = async () => {
      const s = await h.stage<State>("state");
      return { p: s.handoffs[0]!.p, a: s.views.find((v) => v.id === "a")!, b: s.views.find((v) => v.id === "b")! };
    };
    try {
      // View a's beat takes 1 s, and then a draws no more of its own accord; the hand-off takes 30.
      await h.page.waitForFunction("window.__stage?.state().views.find((v) => v.id === 'a')?.restSince != null", undefined, { timeout: 15_000 });
      const before = await read();
      await h.page.waitForFunction((p) => (window as unknown as { __stage: { state(): State } }).__stage.state().handoffs[0]!.p > p + 0.02, before.p, { timeout: 15_000 });
      const after = await read();
      expect(after.a.restSince).toBe(before.a.restSince);
      const sharp = [{ blur: 0, inFrame: true, soft: false, level: "full" }];
      expect({ a: after.a.lens, b: after.b.lens }).toEqual({ a: sharp, b: sharp });
    } finally {
      await h.close();
    }
  });
});

describe("lens frames", () => {
  // The camera drifts slowly enough to keep the boards in the picture from 0 to 2 s, and fast enough to smear them.
  const MOVING: Set = { cameraV: 1, subjectV: -1, shot: { aperture: 0.01, shutter: 1 / 20 } };

  it("a moment is one picture, sought from before, from after and in a fresh page", async () => {
    const seen: number[] = [];
    await rig("", async (r) => {
      await r.at(MOVING);
      seen.push(await r.call("hash"));
      await r.at({}, 2000);
      expect(await r.call("hash")).not.toBe(seen[0]);
      await r.at({});
      seen.push(await r.call("hash"));
    }, { fresh: true });
    await rig("", async (r) => {
      await r.at(MOVING);
      seen.push(await r.call("hash"));
    }, { fresh: true });
    expect(seen).toEqual([seen[0], seen[0], seen[0]]);
  });

  it("after a resize the picture is a fresh page's at that size", async () => {
    const seen: number[] = [];
    await rig("", async (r) => {
      await r.at(MOVING);
      await r.call("resize", 300, 200);
      await r.at({});
      seen.push(await r.call("hash"));
    }, { fresh: true });
    await rig("", async (r) => {
      await r.at(MOVING);
      seen.push(await r.call("hash"));
    }, { size: "300x200", fresh: true });
    expect(seen[0]).toBe(seen[1]);
  });

  it("a subject behind the camera or hidden leaves a finite picture and a report that says so", () =>
    rig("", async (r) => {
      const values: Set = { subjectV: FAST, cameraV: FAST, shot: { aperture: 0.02, shutter: SHUTTER } };
      for (const gone of [{ subjectZ: 4 }, { subjectZ: -4, subjectVisible: false }]) {
        await r.at({ ...values, ...gone });
        expect(await r.call("finite"), JSON.stringify(gone)).toBe(true);
        expect((await r.reports()).map((x) => x.inFrame), JSON.stringify(gone)).toEqual([false]);
      }
    }));

  it.each<[string, Set, RegExp]>([
    ["another kind of camera", { ortho: true }, /createLens.*PerspectiveCamera/],
    ["a layer never drawn", { mistake: "missing" }, /createLens has no layer "nowhere"/],
    ["a main layer of another size", { mistake: "small" }, /createLens's layer "main" is 300 x 200, and lens\.draw writes 600 x 400/],
  ])("%s is an error that names createLens and the mistake", (_, values, says) =>
    rig("", async (r) => {
      const errors: string[] = [];
      r.h.page.on("console", (m) => void (m.type() === "error" && errors.push(m.text())));
      await r.at(values);
      expect(errors.join("\n")).toMatch(says);
    }, { fresh: true }));
});
