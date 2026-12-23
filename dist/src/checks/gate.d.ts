import type { InputEvent } from "../stage/input-log.js";
import { type HeadersFor } from "./serve.js";
import type { Check } from "./check.js";
/** The checks the gate runs on a page, in the order they run. */
export declare const CHECKS: readonly Check[];
/**
 * The checks that run only when `--checks` names them. They need the machine's real graphics card and take minutes, and `film-freeze` opens a
 * visible browser window, so the default run leaves them out. A page with no `film/` folder answers `n/a` to each (src/checks/film.ts).
 */
export declare const OPT_IN_CHECKS: readonly Check[];
/**
 * The checks that no page can run, each with the reason. The gate prints them as `n/a`, never as skipped: the check
 * has its own test elsewhere, so a pass here claims nothing about it.
 */
export declare const NOT_PAGE_CHECKS: Readonly<Record<string, string>>;
/** The exempt file: `stage-exempt.json`, `{ file, reason }[]`. */
export declare const EXEMPT_FILE = "stage-exempt.json";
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
export declare const CHECK_LIMIT_MS: number;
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
export declare class GateUsageError extends Error {
}
/** Runs the gate and returns the report. It starts and stops its own server and browser. */
export declare function runGate(opts: GateOptions): Promise<GateReport>;
/** The lines the command prints: the verdict, each failure (first word is the check), then warnings, untested subjects, n/a checks, exemptions and the kit line. */
export declare function formatReport(r: GateReport): string[];
