import type { InputEvent } from "../stage/input-log.js";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { check as cueSource } from "./cue-source.js";
import { check as endpointIdentity } from "./endpoint-identity.js";
import { filmFreeze, filmHandback, filmSeam, filmStale } from "./film.js";
import { check as firstFrameSpike } from "./first-frame-spike.js";
import { check as hdrHeadroom } from "./hdr-headroom.js";
import { check as pageSeek } from "./page-seek.js";
import { check as reducedCollapse } from "./reduced-collapse.js";
import { check as reverseMirror } from "./reverse-mirror.js";
import { check as rest } from "./rest.js";
import { check as scrubSymmetry } from "./scrub-symmetry.js";
import { check as noScreenWrites, SCREEN_WRITES_INIT } from "./no-screen-writes.js";
import { check as occluded } from "./occluded.js";
import { check as ownLoop, OWN_LOOP_INIT, scanSource } from "./own-loop.js";
import { check as rendererHygiene } from "./renderer-hygiene.js";
import { check as scheduler } from "./scheduler-check.js";
import { check as seekTwice } from "./seek-twice.js";
import { check as stockDrift } from "./stock-drift.js";
import { check as swim } from "./swim.js";
import { closeBrowser, openPage } from "./harness.js";
import type { PageHandle } from "./harness.js";
import { serve, type HeadersFor } from "./serve.js";
import { NoFrameError, loaded, playLog, readState, scrollAt, waitFrames } from "./check.js";
import type { Check, Exemption, Finding, GateCtx, GateState, Opened, SubjectFinding } from "./check.js";

/** The checks the gate runs on a page, in the order they run. */
export const CHECKS: readonly Check[] = [
  noScreenWrites,
  rendererHygiene,
  occluded,
  swim,
  endpointIdentity,
  reverseMirror,
  seekTwice,
  pageSeek,
  scrubSymmetry,
  hdrHeadroom,
  firstFrameSpike,
  stockDrift,
  reducedCollapse,
  scheduler,
  ownLoop,
  cueSource,
  rest,
];

/**
 * The checks that run only when `--checks` names them. They need the machine's real graphics card and take minutes, and `film-freeze` opens a
 * visible browser window, so the default run leaves them out. A page with no `film/` folder answers `n/a` to each (src/checks/film.ts).
 */
export const OPT_IN_CHECKS: readonly Check[] = [filmSeam, filmFreeze, filmHandback, filmStale];

/**
 * The checks that no page can run, each with the reason. The gate prints them as `n/a`, never as skipped: the check
 * has its own test elsewhere, so a pass here claims nothing about it.
 */
export const NOT_PAGE_CHECKS: Readonly<Record<string, string>> = {
  "liveness-parity": "runs in the page's own rules test",
};

/** The exempt file: `stage-exempt.json`, `{ file, reason }[]`. */
export const EXEMPT_FILE = "stage-exempt.json";

export type GateOptions = {
  /** The folder the page is served from. A page's `/dist` and `/node_modules` paths resolve against it. */
  root: string;
  /** The page to run the runtime checks on, a path inside `root` (a query may follow). */
  page?: string;
  /** A folder of source files for the static half of `own-loop`, or several: every folder named is scanned, each with its own `stage-exempt.json`. */
  source?: string | readonly string[];
  /** The checks to run (names). Default: every check the gate runs. */
  checks?: string[];
  /** One moment, in milliseconds, for the seek checks to go to, in place of each beat's midpoint and end read from the page's cue sheets. */
  seekMs?: number;
  /** Only these views are looked at by the per-view checks (`--views`). */
  views?: string[];
  /**
   * An input log (`--log <file.json>`, events as `__stage.log()` returns them). The replay checks (seek-twice, page-seek, scrub-symmetry,
   * reduced-collapse) reach what it needs, load or play it, and test the views it mounts and opens.
   */
  log?: InputEvent[];
  /**
   * Extra response headers by URL path for the served page (`--headers <vercel.json>`, see `headersFromVercel`), so a page whose assets need
   * a header (a brotli model sent as `Content-Encoding: br`) loads under the gate as it does in production.
   */
  headers?: HeadersFor;
  /** The gate's bound for one check, in milliseconds (`--check-limit-s`; default `CHECK_LIMIT_MS`). */
  checkLimitMs?: number;
  /** `--all`: every difference, not only the first (`GateCtx.all`). A diagnostic: the verdict is the same. */
  all?: boolean;
};

/**
 * The gate's bound for one check: 15 min. A check that runs past it fails with what the open pages still had pending (`Stage.pending`), and
 * the gate stops there, so no run waits without end. The heaviest measured page is a heavy scroll-driven page: about 64 s of pending work before its first
 * check, so a seek-twice over such a page's log of five moments (eleven pages) needs about 12 min. A hang guard, not a tolerance.
 */
export const CHECK_LIMIT_MS = 15 * 60_000;

/** Thrown in a check still running after the gate's bound passed: the gate closed its pages and opens no more. */
class GateStopped extends Error {}

export type GateReport = {
  ok: boolean;
  seconds: number;
  /** The checks that ran. */
  ran: string[];
  failures: string[];
  warnings: string[];
  /** `n/a: <check>: <why>` lines: a check with nothing to test on this page, or one that runs elsewhere. Not a skip. */
  na: string[];
  /** `untested: <check>: <what>` lines: a view or hand-off the page showed that the check compared nothing of, or a part of its work it left out. */
  untested: string[];
  exempt: string[];
  kit: string | null;
};

/** A usage mistake: a name that is no check, or nothing to run. */
export class GateUsageError extends Error {}

function readExemptions(dir: string): Exemption[] {
  const file = path.join(dir, EXEMPT_FILE);
  if (!existsSync(file)) return [];
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    throw new GateUsageError(`${file} is not valid JSON: ${(e as Error).message}`);
  }
  if (!Array.isArray(raw)) throw new GateUsageError(`${file} must be a list of { file, reason }`);
  return raw.map((e: unknown) => {
    const x = e as { file?: unknown; reason?: unknown };
    if (typeof x.file !== "string" || typeof x.reason !== "string" || x.reason.trim() === "") {
      throw new GateUsageError(`${file}: each exemption needs a file and a reason`);
    }
    return { file: x.file, reason: x.reason };
  });
}

/** One line naming what the page took from the kit: the stage's canvas, clock, scheduler and finishing pass, and the views, hand-offs and players bound to it. */
async function describeKit(h: PageHandle): Promise<string> {
  const s = await readState(h);
  const names = (xs: string[]): string => (xs.length > 0 ? xs.join(", ") : "none");
  const plain = s.views.filter((v) => v.finish === "plain").map((v) => v.id);
  const own = plain.length > 0 ? `; plain finish, no grade and so no stock bands: ${names(plain)}` : "";
  return `kit: the stage (one canvas, one clock, the scheduler and the finishing pass) came from stage-kit; views ${names(s.views.map((v) => v.id))}; hand-offs ${names(s.handoffs.map((x) => x.id))}; page players ${names(s.players.map((p) => p.scene))}${own}`;
}

async function waitForStage(h: PageHandle): Promise<void> {
  // Polled on a timer, not on a frame, so a page with no loop of its own still answers.
  await h.page.waitForFunction("window.__stage !== undefined", undefined, { timeout: 15_000, polling: 100 });
}

/** Runs the gate and returns the report. It starts and stops its own server and browser. */
export async function runGate(opts: GateOptions): Promise<GateReport> {
  const started = Date.now();
  const names = new Set<string>([...CHECKS.map((c) => c.name), ...OPT_IN_CHECKS.map((c) => c.name), ...Object.keys(NOT_PAGE_CHECKS)]);
  for (const n of opts.checks ?? []) if (!names.has(n)) throw new GateUsageError(`"${n}" is no check; the checks are ${[...names].join(", ")}`);
  const sources = opts.source === undefined ? [] : typeof opts.source === "string" ? [opts.source] : [...opts.source];
  if (!opts.page && sources.length === 0) throw new GateUsageError("give a page to run, or --source <dir> for the static scan");
  const asked = opts.checks;
  if (asked && asked.length === 0) throw new GateUsageError("--checks needs at least one check name");
  // With no page, only the static half of own-loop can run.
  const wired = (asked ? [...CHECKS, ...OPT_IN_CHECKS] : CHECKS).filter((c) => (asked ? asked.includes(c.name) : true)).filter((c) => opts.page || c.name === "own-loop");
  if (wired.length === 0 && sources.length === 0) throw new GateUsageError("none of the checks asked for runs in the gate yet; " + (asked ?? []).join(", "));
  const na = Object.keys(NOT_PAGE_CHECKS)
    .filter((n) => (asked ? asked.includes(n) : opts.page !== undefined))
    .map((n) => `n/a: ${n}: ${NOT_PAGE_CHECKS[n]}`);

  const exemptions: Exemption[] = [];
  const pageDir = opts.page ? path.dirname(path.resolve(opts.root, opts.page.split("?")[0] ?? "")) : null;
  if (pageDir) exemptions.push(...readExemptions(pageDir));
  const sourceExempt = sources.map((dir) => readExemptions(path.resolve(dir)));
  exemptions.push(...sourceExempt.flat());
  const usedExemptions = new Set<Exemption>();

  const failures: string[] = [];
  const warnings: string[] = [];
  const untested: string[] = [];
  const ran: string[] = [];
  let kit: string | null = null;
  const limitMs = opts.checkLimitMs ?? CHECK_LIMIT_MS;
  /** The pages open now, so a check past the bound can say what they had pending, and be closed. */
  const live = new Set<PageHandle>();
  /** What checks registered with `GateCtx.track` (a browser of their own), closed when a check passes the bound. */
  const tracked = new Set<() => Promise<void>>();
  /** Set once a check passed the bound: every later open throws, so the check still running in the background ends. */
  let stopped = false;
  const server = opts.page ? await serve(path.resolve(opts.root), 0, opts.headers ? { headers: opts.headers } : {}) : null;
  try {
    if (opts.page && server) {
      const [file, query = ""] = opts.page.split("?") as [string, string?];
      const rel = path.relative(path.resolve(opts.root), path.resolve(opts.root, file)).split(path.sep).join("/");
      if (rel.startsWith("..") || !existsSync(path.resolve(opts.root, file))) throw new GateUsageError(`${opts.page} is not a file inside ${opts.root}`);
      const open = async (extra = ""): Promise<PageHandle> => {
        if (stopped) throw new GateStopped("the gate stopped");
        const q = ["stage-test", "headless", query, extra].filter((x) => x !== "").join("&");
        const h = await openPage(`${server.url}/${rel}?${q}`, { initScripts: [OWN_LOOP_INIT, SCREEN_WRITES_INIT] });
        if (stopped) {
          await h.close().catch(() => undefined);
          throw new GateStopped("the gate stopped");
        }
        live.add(h);
        return { ...h, close: () => (live.delete(h), h.close()) };
      };
      /**
       * Runs `work` under the gate's bound. Past it: reads what each open page still has pending, closes the pages, stops the gate (every later
       * open throws) and returns the failure line; the work left running ends on its next page call.
       */
      const bounded = async <T,>(name: string, work: () => Promise<T>): Promise<{ done: T } | { over: string }> => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const run = work();
        run.catch(() => undefined);
        const over = new Promise<"over">((r) => (timer = setTimeout(() => r("over"), limitMs)));
        try {
          const first = await Promise.race([run.then((done) => ({ done })), over]);
          if (first !== "over") return first;
        } finally {
          clearTimeout(timer);
        }
        stopped = true;
        const held: string[] = [];
        for (const h of [...live]) {
          const read = h.page.evaluate(() => {
            const s = (window as unknown as { __stage?: { state(): { t: number; pending?: { labels: string[]; late: string[] } } } }).__stage?.state();
            return s ? { t: s.t, labels: s.pending?.labels ?? [], late: s.pending?.late ?? [] } : null;
          });
          const s = await Promise.race([read.catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), 5_000))]);
          if (s) held.push(`page clock ${s.t.toFixed(2)} s, pending ${s.labels.length > 0 ? s.labels.map((l) => `"${l}"`).join(", ") : "nothing"}${s.late.length > 0 ? `, late ${s.late.map((l) => `"${l}"`).join(", ")}` : ""}`);
          else held.push("a page that did not answer in 5 s");
          live.delete(h);
          await h.close().catch(() => undefined);
        }
        for (const close of [...tracked]) {
          tracked.delete(close);
          await Promise.race([close().catch(() => undefined), new Promise<void>((r) => setTimeout(r, 5_000))]);
        }
        return { over: `${name}: did not finish in ${limitMs / 1000} s (the gate's bound for one check, --check-limit-s); the gate stopped here. Open pages then: ${held.length > 0 ? held.join("; ") : "none"}` };
      };
      const wants = (id: string): boolean => !opts.views || opts.views.includes(id);
      const log = opts.log ?? null;
      /** Every view and hand-off a page of this run showed: at load, at a scroll stop, or while the log played. */
      const views = new Set<string>();
      const handoffs = new Set<string>();
      let players = 0;
      const met = (s: GateState): void => {
        for (const v of s.views) if (wants(v.id)) views.add(v.id);
        for (const x of s.handoffs) if (wants(x.at)) handoffs.add(x.id);
        players = Math.max(players, s.players.length);
      };
      let openedOnce: Promise<Opened[]> | null = null;
      const opened: GateCtx["opened"] = async () => {
        if (!log) return null;
        // One page plays the log for every check that asks. With --views it stops once each named view has been exercised (`Opened.active`),
        // not only listed: a view built at load and held until an input opens it is listed long before it is opened.
        openedOnce ??= (async () => {
          const h = await open();
          try {
            await waitForStage(h);
            await waitFrames(h, 3);
            const named = opts.views;
            const all = [...(await playLog(h, log, named ? { stop: (seen) => named.every((id) => (seen.get(id)?.active ?? null) !== null) } : {})).values()];
            for (const o of all) if (wants(o.view.id)) views.add(o.view.id);
            met(await readState(h));
            return all;
          } finally {
            await h.close();
          }
        })();
        return openedOnce;
      };
      const stops: GateCtx["stops"] = async () => {
        const o = await opened();
        if (!o) return [null];
        // Each wanted view's stop is the moment it was first exercised; a view never exercised keeps the moment it was listed.
        return [...new Set(o.filter((x) => wants(x.view.id)).map((x) => x.active ?? x.fed))].sort((a, b) => a - b);
      };
      const openAt: GateCtx["openAt"] = async (stop, extra) => {
        const h = await open(extra);
        try {
          await waitForStage(h);
          if (stop === null) await loaded(h);
          await waitFrames(h, 3);
          if (stop !== null && log) await playLog(h, log, { upto: stop });
          return h;
        } catch (e) {
          await h.close();
          throw e;
        }
      };
      const walk: GateCtx["walk"] = async (visit) => {
        for (const stop of await stops()) await walkFrom(stop, visit);
      };
      const walkFrom = async (stop: number | null, visit: Parameters<GateCtx["walk"]>[0]): Promise<void> => {
        const h = await openAt(stop);
        try {
          const { max, step } = await h.page.evaluate(() => ({ max: Math.max(0, document.documentElement.scrollHeight - innerHeight), step: Math.max(1, Math.floor(innerHeight / 2)) }));
          // Half a window apart, so every point of the page is in the window at some stop.
          for (let y = 0; ; y = Math.min(max, y + step)) {
            await scrollAt(h, y);
            await waitFrames(h, 3);
            met(await readState(h));
            await visit(h, y);
            if (y >= max) break;
          }
        } finally {
          await h.close();
        }
      };
      const ctx: GateCtx = {
        track: (close) => (tracked.add(close), () => void tracked.delete(close)),
        url: (extra = "") => `${server.url}/${rel}?${[query, extra].filter((x) => x !== "").join("&")}`,
        pageFile: path.resolve(opts.root, file),
        open: async (extra) => {
          const h = await open(extra);
          await waitForStage(h);
          await waitFrames(h, 3);
          return h;
        },
        walk,
        opened,
        stops,
        openAt,
        exemptions,
        usedExemptions,
        seekMs: opts.seekMs ?? null,
        views: opts.views ?? null,
        wants,
        log,
        all: opts.all === true,
      };
      // Open once to read what the page took from the kit. A page with no stage ends the run here.
      try {
        const h = await open();
        try {
          await waitForStage(h);
          // No longer than one check may take: this read is outside `bounded`, and work that never settles is for a check to name.
          await loaded(h, undefined, Math.min(limitMs, 60_000));
          await waitFrames(h, 3);
          kit = await describeKit(h);
          met(await readState(h));
        } finally {
          await h.close();
        }
      } catch (e) {
        failures.push(`page: ${opts.page} has no stage after 15 s (${String((e as Error).message).split("\n")[0]}); call createStage and load the page with ?stage-test`);
      }
      if (kit !== null) {
        /** What each check that tests views one by one found, by check. */
        const tested = new Map<string, string[]>();
        const found: { c: Check; f: SubjectFinding }[] = [];
        for (const c of wired) {
          if (stopped) {
            failures.push(`${c.name}: not run: the gate stopped when a check passed its bound`);
            continue;
          }
          ran.push(c.name);
          let f: Finding;
          try {
            const r = await bounded(c.name, () => c.run(ctx));
            f = "done" in r ? r.done : { failures: [r.over] };
          } catch (e) {
            f = { failures: [e instanceof NoFrameError ? `${c.name}: ${e.message}` : `${c.name}: could not run: ${String((e as Error).message).split("\n")[0]}`] };
          }
          failures.push(...f.failures);
          warnings.push(...(f.warnings ?? []));
          if (f.na !== undefined) na.push(`n/a: ${c.name}: ${f.na}`);
          for (const u of f.untested ?? []) untested.push(`untested: ${c.name}: ${u}`);
          if (c.subject === "page") continue;
          // A check that could not run tested nothing.
          const sf: SubjectFinding = { ...f, tested: "tested" in f ? (f.tested as string[]) : [] };
          found.push({ c, f: sf });
          if (c.subject === "view") tested.set(c.name, sf.tested);
        }
        // What the page showed and a check compared nothing of. Read once every check has run, so a view only the last walk met counts too. A check
        // that failed may have stopped at its first fault, and its failure already says so.
        for (const { c, f } of found) {
          if (f.failures.length > 0 || (f.na !== undefined && !f.none)) continue;
          for (const id of c.subject === "view" ? views : handoffs) {
            if (!f.tested.includes(id) && !(f.none && id in f.none)) untested.push(`untested: ${c.name}: ${c.subject === "view" ? "view" : "hand-off"} "${id}"`);
          }
        }
        // A page that shows no view and plays no sheet gives every check nothing to look at. Under --views the lines below say it by name.
        if (!opts.views && !stopped && !log && views.size === 0 && players === 0) await bounded("page", () => walk(async () => undefined)).catch(() => undefined);
        if (!opts.views && !stopped && views.size === 0 && players === 0) failures.push(`page: no view and no page player appeared ${log ? "at load or while the --log played" : "at load or on a walk; a page that opens its views on an input needs --log"}, so the checks tested nothing`);
        // A view named by --views that never shows up would leave every per-view check with nothing to test, and the run would pass. One
        // walk from top to bottom collects the views the page makes; a named view never seen is a failure.
        if (opts.views && !stopped) {
          const seen = new Set<string>();
          try {
            // With --log, the views are the ones the log reaches or opens (`opened`: the page plays it), which is what every per-view check
            // tests; without one, a walk from top to bottom collects them.
            const r = await bounded("views", async () => {
              if (log) for (const o of (await opened()) ?? []) seen.add(o.view.id);
              else
                await walk(async (h) => {
                  for (const v of (await h.stage<{ views: { id: string }[] }>("state")).views) seen.add(v.id);
                });
            });
            if ("over" in r) failures.push(r.over);
          } catch (e) {
            failures.push(`views: could not ${log ? "play the log" : "walk the page"} to find the views --views names (${String((e as Error).message).split("\n")[0]})`);
          }
          for (const id of stopped ? [] : opts.views) {
            if (!seen.has(id)) failures.push(`views: --views names "${id}", but no view "${id}" appeared ${log ? "while the --log played" : "on a walk from top to bottom"}, so the per-view checks tested nothing for it`);
            // A view that appears on the walk can still be one no check tested: mounted only when its section is reached, or held until a click
            // opens it. Every asked check that tests views one by one must not have left it out.
            else if (tested.size > 0 && ![...tested.values()].some((ids) => ids.includes(id))) {
              failures.push(`views: --views names "${id}", but no asked check tested it (${[...tested.keys()].join(", ")} each reported n/a or never listed it); pass --log with a recorded input log that reaches and opens it`);
            }
          }
        }
      }
    }
    if (sources.length > 0 && (asked ? asked.includes("own-loop") : true)) {
      if (!ran.includes("own-loop")) ran.push("own-loop");
      // one folder: paths relative to it, as before; several: each path starts with its folder as named, so two folders' scene.js stay apart
      sources.forEach((dir, k) => failures.push(...scanSource(path.resolve(dir), sourceExempt[k]!, sources.length > 1 ? dir.replace(/\/+$/, "") + "/" : "", usedExemptions).failures));
    }
    // An exemption nothing needed is a hole left open. Known only once both halves that could need it have run to their end.
    if (ran.includes("own-loop") && !stopped && !failures.some((l) => l.startsWith("own-loop: could not run"))) {
      for (const e of exemptions) if (!usedExemptions.has(e)) warnings.push(`own-loop: the exemption for ${e.file} let nothing through; take it off ${EXEMPT_FILE}`);
    }
  } finally {
    await closeBrowser();
    await server?.close();
  }
  const exempt = exemptions.map((e) => `exempt: ${e.file}: ${e.reason}`);
  return { ok: failures.length === 0, seconds: (Date.now() - started) / 1000, ran, failures, warnings: warnings.map((w) => `warning: ${w}`), na, untested, exempt, kit };
}

/** The lines the command prints: the verdict, each failure (first word is the check), then warnings, untested subjects, n/a checks, exemptions and the kit line. */
export function formatReport(r: GateReport): string[] {
  const nas = r.na.filter((l) => r.ran.some((n) => l.startsWith(`n/a: ${n}:`))).length;
  const head = r.ok ? `passed (${r.seconds.toFixed(1)} s, ${r.ran.length} checks${nas > 0 ? `, ${nas} n/a` : ""}${r.untested.length > 0 ? `, ${r.untested.length} untested` : ""})` : `failed: ${r.failures.length}`;
  return [head, ...r.failures, ...r.warnings, ...r.untested, ...r.na, ...r.exempt, ...(r.kit ? [r.kit] : [])];
}
