// The probe's play mode: it samples a page that plays by itself, from the first picture until the page rests.
import { spawn, spawnSync } from "node:child_process";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { openPage } from "../../src/checks/harness.ts";
import { FIELDS, serveProbe } from "./probe-rig.ts";
import { ROOT } from "./rig.ts";

const server = serveProbe();

type Seen = { first: number; firstAt: number; end: number | null; done: number | null; ends: number; slowAt: number | null; lens: string | null; frames: number; scrollY: number; now: number; p: number; calls: { scroll: number; handoff: number; feed: number } };
type Played = { r: Record<string, unknown> & { frames: number; frameMs: number[] }; seen: Seen; file: string };

/** Counts every call that would scroll the page, move a hand-off or press it. */
const SPY = `
window.__calls = { scroll: 0, handoff: 0, feed: 0 };
for (const name of ["scroll", "scrollTo", "scrollBy"]) {
  const real = window[name].bind(window);
  window[name] = (...a) => { window.__calls.scroll++; real(...a); };
}
const into = Element.prototype.scrollIntoView;
Element.prototype.scrollIntoView = function (...a) { window.__calls.scroll++; into.apply(this, a); };
let hook;
Object.defineProperty(window, "__stage", {
  configurable: true,
  get: () => hook,
  set: (v) => { hook = { ...v, handoff: (...a) => (window.__calls.handoff++, v.handoff(...a)), feed: (...a) => (window.__calls.feed++, v.feed(...a)) }; },
});
`;

/** Makes the page's `performance.now` run this many times faster, so the longest time comes in seconds. Frame timestamps stay real. */
const CLOCK_RATE = 60;
const FAST_CLOCK = `const real = performance.now.bind(performance); performance.now = () => real() * ${CLOCK_RATE};`;

/** Opens `url`, waits for the walk to post, and reads the page and the result file. */
async function playAt(url: string, initScripts: string[] = []): Promise<Played> {
  const h = await openPage(url, { viewport: { width: 1280, height: 800 }, initScripts: [SPY, ...initScripts] });
  try {
    await h.page.waitForFunction("window.__probeDone !== undefined || window.__probeError !== undefined", undefined, { timeout: 30_000 }).catch(() => undefined);
    expect(await h.page.evaluate("window.__probeError")).toBeUndefined();
    const done = await h.page.evaluate<{ file: string } | undefined>("window.__probeDone");
    expect(done, "the walk posted no result").toBeDefined();
    const seen = await h.page.evaluate<Seen>("({ ...window.__play, frames: window.__play.frames(), scrollY: window.scrollY, now: performance.now(), p: window.__stage.state().views[0].p[0], calls: window.__calls })");
    const file = path.resolve(done!.file);
    return { r: JSON.parse(await readFile(file, "utf8")) as Played["r"], seen, file: path.basename(file) };
  } finally {
    await h.close();
  }
}

const playPage = (query: string, initScripts?: string[]): Promise<Played> => playAt(`${server.url}/test/pages/fixtures/play.html?stage-test&probe&play${query}`, initScripts);

describe("play mode", () => {
  // The view takes 2 s to draw, and the end side still moves 1 s after the hand-off ends.
  let run: Played;
  beforeAll(async () => {
    run = await playPage("&device=Play&late=2000&tail=1");
  });

  it("never scrolls, never moves a hand-off and never presses", () => {
    expect(run.r["mode"]).toBe("play");
    expect(run.seen.calls).toEqual({ scroll: 0, handoff: 0, feed: 0 });
    expect(run.seen.scrollY).toBe(0);
    expect(run.r["views"]).toEqual(["v", "w"]);
    expect(run.r).not.toHaveProperty("maxScrollStep");
  });

  it("starts at the first picture and ends when no hand-off runs and every view that runs answers same", () => {
    expect(run.r["stoppedBy"]).toBe("end");
    expect(run.seen.end).not.toBeNull();
    // It sampled to the end of the play, the tail after the hand-off with it (three frames of slack: whose frame callback runs first)...
    expect(run.r.frames).toBeGreaterThanOrEqual(run.seen.end! - run.seen.first - 3);
    // ...none of the 2 s before the first picture, and none of the rest that ended the run.
    expect(run.r.frames).toBeLessThanOrEqual(run.seen.end! - run.seen.first + 4);
  });

  it("saves the time to the first picture, which no frame time holds", () => {
    // The view takes 2 s to draw.
    expect(run.r["firstPictureMs"]).toBeGreaterThanOrEqual(2000);
    expect(run.r["firstPictureMs"]).toBeLessThanOrEqual(run.seen.now);
    expect(run.r["limits"]).toContain("the wait for the first picture, its own frame with it, is in no frame time: firstPictureMs");
    expect(run.r["reduced"]).toBe(false);
  });

  it("saves one time for each frame, to 0.1 ms", () => {
    expect(run.r.frames).toBeGreaterThan(0);
    expect(run.r.frameMs).toHaveLength(run.r.frames);
    for (const ms of run.r.frameMs) expect(ms).toBe(Math.round(ms * 10) / 10);
  });

  it("does not end while a beat's cue still runs, and slowFrom is null when the slow watch never turned on", async () => {
    // The scene answers `same` from the first frame, so no view moves and the watch cannot turn on.
    const { r, seen } = await playPage("&device=Hold&hold");
    expect(seen.p).toBe(1);
    expect(r["stoppedBy"]).toBe("end");
    expect(r["slowFrom"]).toBeNull();
  });

  it("slowFrom is the page time the slow watch first turned on", async () => {
    const { r, seen } = await playPage("&device=Jank&jank=0.5");
    expect(seen.slowAt).not.toBeNull();
    expect(r["slowFrom"]).toBe(seen.slowAt);
  });

  it("counts no long task for the first picture's own frame, which no frame time holds", async () => {
    // The page's own list of long tasks, to tell the one that drew the picture from those after it.
    const tasks = `window.__long = []; new PerformanceObserver((l) => window.__long.push(...l.getEntries())).observe({ type: "longtask", buffered: true });`;
    const h = await openPage(`${server.url}/test/pages/fixtures/play.html?stage-test&probe&play&device=Stall&stall`, { viewport: { width: 1280, height: 800 }, initScripts: [tasks] });
    try {
      await h.page.waitForFunction("window.__probeDone !== undefined || window.__probeError !== undefined", undefined, { timeout: 30_000 });
      const { at, long, file } = await h.page.evaluate<{ at: number; long: [number, number][]; file: string }>("({ at: window.__play.firstAt, long: window.__long.filter((e) => e.duration > 100).map((e) => [e.startTime, e.duration]), file: window.__probeDone.file })");
      const r = JSON.parse(await readFile(path.resolve(file), "utf8")) as { longTasks: number; longTaskSource: string };
      expect(r.longTaskSource).toBe("observer");
      // The fixture's stall was a long task, begun before the picture was drawn...
      expect(long.filter(([start]) => start <= at).length).toBeGreaterThan(0);
      // ...and the result counts only tasks begun after it.
      expect(r.longTasks).toBeLessThanOrEqual(long.filter(([start]) => start > at).length);
    } finally {
      await h.close();
    }
  });

  it("stops at its longest time on a page that never comes to rest, and the result says so", async () => {
    const { r, seen } = await playPage("&device=Endless&endless", [FAST_CLOCK]);
    expect(r["stoppedBy"]).toBe("longest-time");
    expect(r["longestS"]).toBe(180);
    expect(seen.now).toBeGreaterThanOrEqual(180_000);
    // 180 s at the fast rate is 3 s of real time, counted from the walk's start: the wait for the picture and the frames fill it.
    const waited = (r["firstPictureMs"] as number) / CLOCK_RATE;
    expect(waited + r.frameMs.reduce((a, b) => a + b, 0)).toBeGreaterThan((0.6 * 180_000) / CLOCK_RATE);
  });

  it("files the run under the address's switches, or under the variant the address names", async () => {
    const switched = await playPage("&device=Va&lens=off");
    expect(switched.r["variant"]).toBe("lens-off");
    expect(switched.file).toMatch(/-va-play\.lens-off\.json$/);
    const named = await playPage("&device=Vb&variant=mine&lens=off");
    expect(named.r["variant"]).toBe("mine");
    const plain = await playPage("&device=Vc");
    expect(plain.r).not.toHaveProperty("variant");
    expect(plain.file).toMatch(/-vc-play\.json$/);
  });

  it("the CLI prints an address with ?stage-test and the --query switches, and they reach the page", async () => {
    const out = await mkdtemp(path.join(os.tmpdir(), "stage-kit-play-"));
    const cli = spawn(process.execPath, ["dist/src/cli/stage-kit.js", "probe", "test/pages/fixtures/play.html", "--play", "--query", "lens=off", "--port", "0", "--out", out], { cwd: ROOT });
    try {
      let said = "";
      const url = await new Promise<string>((resolve) => {
        const read = (chunk: Buffer): void => {
          said += chunk.toString();
          const line = /^http:.*$/m.exec(said);
          if (line && said.includes("Waiting")) resolve(line[0]);
        };
        cli.stdout.on("data", read);
        cli.stderr.on("data", (c: Buffer) => (said += c.toString()));
        cli.on("exit", () => resolve("the command ended: " + said));
      });
      expect(url).toMatch(/\/test\/pages\/fixtures\/play\.html\?stage-test&probe&play&lens=off$/);
      const { r, seen } = await playAt(url);
      expect(seen.lens).toBe("off");
      expect(r["mode"]).toBe("play");
      expect(r["variant"]).toBe("lens-off");
      expect(await readdir(out)).toHaveLength(1);
    } finally {
      cli.kill();
      await rm(out, { recursive: true, force: true });
    }
  });

  it("takes a result as long as the longest run at 120 frames a second", async () => {
    const frameMs = Array<number>(180 * 120).fill(1000.5);
    const body = { ...Object.fromEntries(FIELDS.map((f) => [f, 1])), mode: "play", longTaskSource: "frame-gap", frameMs, slowFrom: null };
    const res = await fetch(`${server.url}/probe?device=Long&page=long`, { method: "POST", body: JSON.stringify(body) });
    expect(res.status).toBe(200);
  });

  it("saves a play run's frame times on one line", async () => {
    const body = { ...Object.fromEntries(FIELDS.map((f) => [f, 1])), mode: "play", longTaskSource: "frame-gap", frameMs: [16.7, 33.4], slowFrom: null };
    const res = await fetch(`${server.url}/probe?device=Line&page=line`, { method: "POST", body: JSON.stringify(body) });
    const text = await readFile(path.resolve(((await res.json()) as { file: string }).file), "utf8");
    expect(text).toContain('\n  "frameMs": [16.7,33.4],\n');
    expect((JSON.parse(text) as { frameMs: number[] }).frameMs).toEqual([16.7, 33.4]);
  });

  // A still moment inside a play is not its end.
  // `parts`: the hand-offs that must have ended. `later`: the page does more after the first one, and marks when that began or ended.
  for (const [what, query, parts, later] of [
    ["a hand-off that starts late", "start=0.6", 1, false],
    ["a pause between two hand-offs", "again=0.6", 2, true],
    ["page work that is pending, however long", "pend=1.8", 2, true],
    ["a page player that is not at rest", "player=1.8", 2, true],
    ["a page animation that runs", "css=1.8", 1, true],
  ] as const) {
    it(`does not end at ${what}`, async () => {
      const { r, seen } = await playPage(`&device=Pause&${query}`);
      expect(r["stoppedBy"]).toBe("end");
      expect(seen.ends).toBe(parts);
      if (later) expect(seen.done).not.toBeNull();
      expect(r.frames).toBeGreaterThanOrEqual(Math.max(seen.end!, seen.done ?? 0) - seen.first - 5);
    });
  }

  it("does not end while a view answers that it moves, though nothing else does", async () => {
    const { r } = await playPage("&device=Restless&restless", [FAST_CLOCK]);
    expect(r["stoppedBy"]).toBe("longest-time");
  });

  // A part that fails is dropped by the stage, so the page then looks at rest.
  for (const [what, query, error] of [
    ["a hand-off that throws mid play", "throw=0.7", 'hand-off "go" failed in view "v": boom mid play'],
    ["a view that throws mid play", "hold&throw=0.7", 'scene "v" failed: boom mid play'],
    ["a hand-off that is gone without ending", "drop=0.5", 'the hand-off in view "v" went without ending'],
    ["a page that never moves", "still", "nothing played"],
  ] as const) {
    it(`never calls ${what} a whole run`, async () => {
      const { r } = await playPage(`&device=Fail&${query}`);
      expect(r["stoppedBy"]).toBe("failed");
      expect(r["error"]).toContain(error);
    });
  }

  it("stops when the graphics context is lost", async () => {
    const { r } = await playPage("&device=Lost&lose=0.5");
    expect(r["stoppedBy"]).toBe("context-lost");
  });

  /** A play run that never gets a picture: the result and the file, with no fixture to read. */
  const failedLoad = async (query: string): Promise<Record<string, unknown>> => {
    const h = await openPage(`${server.url}/test/pages/fixtures/play.html?stage-test&probe&play&device=Load&${query}`, { viewport: { width: 1280, height: 800 }, initScripts: [FAST_CLOCK] });
    try {
      await h.page.waitForFunction("window.__probeDone !== undefined || window.__probeError !== undefined", undefined, { timeout: 20_000 }).catch(() => undefined);
      const done = await h.page.evaluate<{ file: string } | undefined>("window.__probeDone");
      expect(done, "the walk posted no result").toBeDefined();
      return JSON.parse(await readFile(path.resolve(done!.file), "utf8")) as Record<string, unknown>;
    } finally {
      await h.close();
    }
  };

  for (const [what, query, error] of [
    ["throws before it makes a view", "boom=throw", "boom before the view"],
    ["fails in a promise before it makes a view", "boom=reject", "boom in a promise"],
    ["draws nothing in the window", "below", "no picture"],
  ] as const) {
    it(`reports a page that ${what} to the Mac, with no frame and the reason`, async () => {
      const r = await failedLoad(query);
      expect(r["stoppedBy"]).toBe("failed");
      expect(r["error"]).toContain(error);
      expect(r["frames"]).toBe(0);
      expect(r["firstPictureMs"]).toBeNull();
    });
  }

  it("says in the result that reduced motion was on", async () => {
    const { r } = await playPage("&device=Reduced&reduced&again=0.3");
    expect(r["reduced"]).toBe(true);
  });

  /** Runs the CLI on the fixture with `query`, plays the address it prints, and gives what it said about the result. */
  const said = async (query: string): Promise<string> => {
    const out = await mkdtemp(path.join(os.tmpdir(), "stage-kit-play-"));
    const cli = spawn(process.execPath, ["dist/src/cli/stage-kit.js", "probe", "test/pages/fixtures/play.html", "--play", "--query", query, "--port", "0", "--out", out], { cwd: ROOT });
    try {
      let text = "";
      cli.stdout.on("data", (c: Buffer) => (text += c.toString()));
      await expect.poll(() => text, { timeout: 10_000 }).toContain("Waiting");
      await playAt(/^http:.*$/m.exec(text)![0]);
      await expect.poll(() => text, { timeout: 10_000 }).toContain("s.slow");
      return text.slice(text.indexOf("Waiting"));
    } finally {
      cli.kill();
      await rm(out, { recursive: true, force: true });
    }
  };

  it("the CLI passes and fails a whole run only, and says what was wrong with another", async () => {
    const whole = await said("lens=off");
    expect(whole).toMatch(/dropShare .* (PASS|FAIL)\n/);
    expect(whole).toMatch(/first picture \d+\.\d s after the page was asked for/);
    const still = await said("still");
    expect(still).toContain("FAILED, not a whole run: nothing played");
    expect(still).not.toMatch(/PASS|bar: 0\) FAIL/);
    const reduced = await said("reduced&again=0.3");
    expect(reduced).toContain("reduced motion is on");
    expect(reduced).not.toMatch(/PASS/);
  });

  it("the CLI refuses --query without --play, and --play with another walk", () => {
    for (const args of [["--query", "lens=off"], ["--play", "--hand"], ["--play", "--scroll"], ["--play", "--walk", "test/pages/probe.test.ts"]]) {
      const r = spawnSync(process.execPath, ["dist/src/cli/stage-kit.js", "probe", "test/pages/fixtures/play.html", "--port", "0", ...args], { cwd: ROOT, encoding: "utf8", timeout: 5000 });
      expect(r.status, args.join(" ")).toBe(1);
      expect(r.stderr).toContain("usage: stage-kit probe");
    }
  });
});
