#!/usr/bin/env node
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import QRCode from "qrcode";
import { filmCodeOf } from "../film/code.js";
import { recordsAt, wrongRate } from "../film/recording.js";
import { GateUsageError, formatReport, runGate } from "../checks/gate.js";
import { closeBrowser } from "../checks/harness.js";
import { serve } from "../checks/serve.js";
import { record } from "./record.js";
import { filmRecord } from "./film-record.js";
import { PLAY_LONGEST_MS, SAMPLE_MS } from "../probe/sampler.js";
import { createProbeServer, headersFromVercel } from "../probe/server.js";
const USAGE = `usage: stage-kit <command>
  gate [<page.html>] [--checks a,b] [--source <dir>]... [--seek-ms N] [--views a,b] [--log <file.json>] [--headers <vercel.json>] [--check-limit-s N] [--all]   run the checks on a page, and the static scan of each --source folder (repeat it for several); --log replays a recorded input log (__stage.log()) in the replay checks; --check-limit-s bounds each check (default 900); --all prints every difference page-seek finds, not only the first (the verdict is the same); the four film checks (film-seam, film-freeze, film-handback, film-stale) are opt-in: they run only when --checks names them, as they need the real graphics card and take minutes, and film-freeze opens a visible browser window; each answers n/a for a page with no film/ folder, and a page's ?look= picks the look they test
  probe <page-or-dir> [--port N] [--scroll] [--hand] [--play [--query <string>]] [--walk <module>] [--headers <vercel.json>] [--out <dir>]   serve a page on the local network and save a phone speed report (default folder probes/); --play times a page that plays by itself, with no touch, and saves every frame's time; --query adds the page's own switches to the address (lens=full)
  record <page> (--scene <id> | --handoff <id>) --out <dir> [--fps 24] [--size 960x540] [--beat N] [--seconds S] [--frames N]   record numbered PNGs, and clip.mp4 when ffmpeg is on the PATH
  film <page> [--look <name>] [--fps 30] [--take 46] [--frames-dir <dir>] [--budget-s N] [--warm] [--encode av1|h264] [--keep-frames]   record a bar's take through the page's own seek into film/<look>.{av1,h264}.mp4 and film/<look>.json; with no --budget-s, --warm or --encode it does every step, else one step that a rerun carries on from (frames, then --warm, then one encode per run)
  film-hash [<bar>]   write bars/<bar>/film/code.json, the checksum of the bar's take code; with no bar, every bar that has a film/ folder
  serve [dir] [--port N]   serve a folder with an import map and HTTP Range`;
// The probe's default port. The bars are a frame-time bar for a heavy page: under 5% of frames dropped, no long task over 100 ms.
const PROBE_PORT = 6040;
const DROP_BAR = 0.05;
/** The first non-internal IPv4 address of this machine, or null. */
function lanAddress() {
    for (const list of Object.values(os.networkInterfaces())) {
        for (const a of list ?? [])
            if (a.family === "IPv4" && !a.internal)
                return a.address;
    }
    return null;
}
async function probe(args) {
    let target;
    let port = PROBE_PORT;
    let scroll = false;
    let hand = false;
    let play = false;
    let query;
    let walk;
    let headersFile;
    let out = "probes";
    for (let i = 0; i < args.length; i++) {
        const a = args[i];
        if (a === "--port")
            port = Number(args[++i]);
        else if (a === "--scroll")
            scroll = true;
        else if (a === "--hand")
            hand = true;
        else if (a === "--play")
            play = true;
        else if (a === "--query")
            query = args[++i] ?? "-";
        else if (a === "--walk")
            walk = args[++i];
        else if (a === "--headers")
            headersFile = args[++i];
        else if (a === "--out")
            out = args[++i] ?? "";
        else
            target = a;
    }
    // A play walk watches the page as it is, so it takes no other walk; only its address carries switches.
    const clash = play ? scroll || hand || walk !== undefined : query !== undefined;
    if (!target || clash || query?.startsWith("-") || !Number.isInteger(port) || port < 0 || !out || (walk !== undefined && !existsSync(walk)) || (headersFile !== undefined && !existsSync(headersFile))) {
        console.error("usage: stage-kit probe <page-or-dir> [--port N] [--scroll] [--hand] [--play [--query <string>]] [--walk <existing module>] [--headers <existing vercel.json>] [--out <dir>]");
        return 1;
    }
    const abs = path.resolve(target);
    let info;
    try {
        info = statSync(abs);
    }
    catch {
        console.error(`stage-kit probe: ${target} does not exist`);
        return 1;
    }
    // The server root is the working directory: a page's /dist and /node_modules paths resolve against it, as in the tests.
    const root = process.cwd();
    const rel = path.relative(root, abs);
    if (rel.startsWith("..") || path.isAbsolute(rel)) {
        console.error(`stage-kit probe: ${target} is outside the current folder (${root}). Run the command from a folder that contains the page.`);
        return 1;
    }
    const pagePath = "/" + rel.split(path.sep).join("/") + (info.isDirectory() && rel !== "" ? "/" : "");
    const server = await createProbeServer({
        root,
        port,
        host: "0.0.0.0",
        outDir: path.resolve(out),
        ...(walk ? { walk: path.resolve(walk) } : {}),
        // The header rules of a built Vercel site, as its brotli models need `Content-Encoding: br`.
        ...(headersFile ? { headers: headersFromVercel(JSON.parse(readFileSync(headersFile, "utf8"))) } : {}),
        onResult(file, r) {
            const drop = Number(r["dropShare"]);
            const long = Number(r["longTasks"]);
            console.log(`  mode ${String(r["mode"])}: views ${Array.isArray(r["views"]) ? r["views"].join(" ") : "none"}`);
            const left = (r["notWalked"] ?? []);
            if (left.length > 0)
                console.log(`  not walked: ${left.map((v) => `${v.id} (${v.why})`).join(", ")}`);
            if (r["mode"] === "views" && r["error"] !== undefined)
                console.log(`  ${String(r["error"])}`);
            console.log(`saved ${path.relative(process.cwd(), file)}`);
            console.log(`  p50 ${r["p50"]} ms, p95 ${r["p95"]} ms, ${r["frames"]} frames`);
            // No verdict on a run with no frame, on a walk that left a view out, or on a play run that is not the whole play: its numbers would flatter the page.
            const whole = r["mode"] === "play" ? r["stoppedBy"] === "end" && r["reduced"] !== true : left.length === 0 && r["error"] === undefined;
            const judged = Number(r["frames"]) > 0 && whole;
            const verdict = (ok) => (judged ? (ok ? "PASS" : "FAIL") : "no verdict");
            console.log(`  dropShare ${drop.toFixed(3)} (bar: under ${DROP_BAR}) ${verdict(drop < DROP_BAR)}`);
            console.log(`  long tasks over 100 ms: ${long} (bar: 0) ${verdict(long === 0)}`);
            // The largest scroll between two frames. Only a hand flick measures the riding canvas's margin; scroll mode reports the walk's own pace.
            if (r["mode"] === "hand")
                console.log(`  maxScrollStep ${String(r["maxScrollStep"])} px (the hand flick: the largest scroll between two frames)`);
            else if (r["mode"] === "scroll")
                console.log(`  maxScrollStep ${String(r["maxScrollStep"])} px (the walk's own pace, not a flick)`);
            if (r["mode"] === "play") {
                const stopped = {
                    end: "the play ran to its end",
                    "longest-time": `stopped at the longest time, ${String(r["longestS"])} s: the page never came to rest`,
                    failed: `FAILED, not a whole run: ${String(r["error"])}`,
                    "context-lost": "the graphics context was lost: stopped there, not a whole run",
                };
                console.log(`  ${stopped[String(r["stoppedBy"])]}`);
                if (r["reduced"] === true)
                    console.log("  reduced motion is on: every hand-off ends at once, so these are not the play's numbers");
                console.log(r["firstPictureMs"] === null ? "  no picture was drawn" : `  first picture ${(Number(r["firstPictureMs"]) / 1000).toFixed(1)} s after the page was asked for`);
                console.log(r["slowFrom"] === null ? "  s.slow never turned on" : `  s.slow turned on at page time ${Number(r["slowFrom"]).toFixed(1)} s`);
            }
            const hs = r["heights"];
            if (hs)
                console.log(`  window heights at start ${JSON.stringify(hs.start)}, at end ${JSON.stringify(hs.end)}`);
        },
    });
    const switches = query?.replace(/^[?&]+/, "");
    const search = hand ? "?stage-test&probe&hand" : play ? "?stage-test&probe&play" + (switches ? "&" + switches : "") : scroll || walk ? "?probe" : "?stage-test&probe";
    const url = `http://${lanAddress() ?? "127.0.0.1"}:${server.port}${pagePath}${search}`;
    console.log("Open this address on the phone, in its browser, on the same Wi-Fi. Keep the screen on.");
    console.log(url);
    if (walk)
        console.log(`Custom walk: ${walk} runs in the page.`);
    if (scroll)
        console.log("Scroll mode: the page is scrolled top to bottom, with no stage.");
    if (hand)
        console.log(`Hand mode: the page does not scroll itself. Flick it by hand, fast, for ${SAMPLE_MS / 1000} s after it loads.`);
    if (play)
        console.log("Play mode: opening the address is enough, do not touch the page. Safari in the iOS Simulator on this Mac opens it too.");
    console.log(await QRCode.toString(url, { type: "utf8" }));
    console.log(`Waiting for the phone's result. Nothing is saved until ${play ? `the play ends, or for ${PLAY_LONGEST_MS / 1000} s` : "the page has walked every view"}.`);
    return -1;
}
/** `gate`: exit 0 when every check passed, 1 when one failed, 2 for a usage mistake. The page's `/dist` and `/node_modules` paths resolve against the working directory, as for `probe`. */
async function gate(args) {
    let page;
    const sources = [];
    let checks;
    let seekMs;
    let views;
    let logFile;
    let headersFile;
    let limitS;
    let all = false;
    for (let i = 0; i < args.length; i++) {
        const a = args[i];
        if (a === "--all")
            all = true;
        else if (a === "--headers")
            headersFile = args[++i] ?? "";
        else if (a === "--check-limit-s")
            limitS = Number(args[++i]);
        else if (a === "--checks")
            checks = (args[++i] ?? "").split(",").filter((x) => x !== "");
        else if (a === "--source")
            sources.push(args[++i] ?? "");
        else if (a === "--seek-ms")
            seekMs = Number(args[++i]);
        else if (a === "--views")
            views = (args[++i] ?? "").split(",").filter((x) => x !== "");
        else if (a === "--log")
            logFile = args[++i] ?? "";
        else if (a.startsWith("--")) {
            console.error(`stage-kit gate: ${a} is no option`);
            return 2;
        }
        else if (page !== undefined) {
            console.error(`stage-kit gate: one page a run: ${page} was given, and then ${a}`);
            return 2;
        }
        else
            page = a;
    }
    let log;
    if (logFile !== undefined) {
        try {
            const raw = JSON.parse(readFileSync(logFile, "utf8"));
            if (!Array.isArray(raw) || !raw.every((e) => typeof e === "object" && e !== null && typeof e.t === "number"))
                throw new Error("it must be a list of events, each with a page time t, as __stage.log() returns them");
            log = raw;
        }
        catch (e) {
            console.error(`stage-kit gate: --log ${logFile}: ${e.message}`);
            return 2;
        }
    }
    let headers;
    if (headersFile !== undefined) {
        try {
            headers = headersFromVercel(JSON.parse(readFileSync(headersFile, "utf8")));
        }
        catch (e) {
            console.error(`stage-kit gate: --headers ${headersFile}: ${e.message}`);
            return 2;
        }
    }
    if (seekMs !== undefined && !(Number.isFinite(seekMs) && seekMs >= 0)) {
        console.error("stage-kit gate: --seek-ms needs a number of 0 or more");
        return 2;
    }
    if (limitS !== undefined && !(Number.isFinite(limitS) && limitS > 0)) {
        console.error("stage-kit gate: --check-limit-s needs a number of seconds above 0");
        return 2;
    }
    try {
        const report = await runGate({ root: process.cwd(), ...(page && { page }), ...(sources.length > 0 && { source: sources }), ...(checks && { checks }), ...(seekMs !== undefined && { seekMs }), ...(views && { views }), ...(log && { log }), ...(headers && { headers }), ...(limitS !== undefined && { checkLimitMs: limitS * 1000 }), ...(all && { all }) });
        for (const line of formatReport(report))
            console.log(line);
        return report.ok ? 0 : 1;
    }
    catch (e) {
        if (e instanceof GateUsageError) {
            console.error(`stage-kit gate: ${e.message}`);
            return 2;
        }
        throw e;
    }
    finally {
        await closeBrowser();
    }
}
/** `record`: writes the frames and the clip, then says where. */
async function recordCommand(args) {
    let page;
    const o = {};
    let sizeText;
    for (let i = 0; i < args.length; i++) {
        const a = args[i];
        if (a === "--scene")
            o.scene = args[++i] ?? "";
        else if (a === "--handoff")
            o.handoff = args[++i] ?? "";
        else if (a === "--fps")
            o.fps = Number(args[++i]);
        else if (a === "--size")
            sizeText = args[++i];
        else if (a === "--out")
            o.out = args[++i] ?? "";
        else if (a === "--beat")
            o.beat = Number(args[++i]);
        else if (a === "--seconds")
            o.seconds = Number(args[++i]);
        else if (a === "--frames")
            o.frames = Number(args[++i]);
        else
            page = a;
    }
    const m = sizeText === undefined ? null : /^(\d+)x(\d+)$/.exec(sizeText);
    if (m)
        o.size = { w: Number(m[1]), h: Number(m[2]) };
    const bad = (n) => n !== undefined && !(Number.isFinite(n) && n >= 0);
    if (!page || !o.out || (o.scene === undefined) === (o.handoff === undefined) || (o.fps !== undefined && !(o.fps > 0)) || bad(o.beat) || bad(o.seconds) || bad(o.frames) || (sizeText !== undefined && !(m && Number(m[1]) >= 1 && Number(m[2]) >= 1))) {
        console.error("usage: stage-kit record <page> (--scene <id> | --handoff <id>) --out <dir> [--fps 24] [--size 960x540] [--beat N] [--seconds S] [--frames N]");
        return 2;
    }
    const r = await record({
        root: process.cwd(),
        page,
        out: o.out,
        ...(o.scene !== undefined && { scene: o.scene }),
        ...(o.handoff !== undefined && { handoff: o.handoff }),
        ...(o.fps !== undefined && { fps: o.fps }),
        ...(o.size && { size: o.size }),
        ...(o.beat !== undefined && { beat: o.beat }),
        ...(o.seconds !== undefined && { seconds: o.seconds }),
        ...(o.frames !== undefined && { frames: o.frames }),
    });
    console.log(`recorded ${r.frames} frames in ${path.relative(process.cwd(), r.dir) || "."}${r.clip === null ? `, no clip (${r.noClip})` : ", clip.mp4 written"}`);
    return r.clip === null && r.failed ? 1 : 0;
}
/** `film`: records a bar's take as video. Stages (`--budget-s`, `--encode`) are for runs that must end within a time; a plain run does all of them. */
async function filmCommand(args) {
    let page;
    const o = {};
    let bad = false;
    let restamp = false;
    for (let i = 0; i < args.length; i++) {
        const a = args[i];
        if (a === "--look")
            o.look = args[++i] ?? "";
        else if (a === "--restamp")
            restamp = true;
        else if (a === "--fps")
            o.fps = Number(args[++i]);
        else if (a === "--take")
            o.take = Number(args[++i]);
        else if (a === "--frames-dir")
            o.framesDir = args[++i] ?? "";
        else if (a === "--budget-s")
            o.budgetS = Number(args[++i]);
        else if (a === "--encode") {
            const c = args[++i];
            if (c === "av1" || c === "h264")
                o.encode = c;
            else
                bad = true;
        }
        else if (a === "--keep-frames")
            o.keepFrames = true;
        else if (a === "--warm")
            o.warm = true;
        else if (a.startsWith("--"))
            bad = true;
        else
            page = a;
    }
    const pos = (n) => n === undefined || (Number.isFinite(n) && n > 0);
    if (!page || bad || (restamp && args.length > (o.look === undefined ? 2 : 4)) || o.look === "" || o.framesDir === "" || (o.fps !== undefined && !recordsAt(o.fps)) || !pos(o.take) || !pos(o.budgetS)) {
        if (o.fps !== undefined && !recordsAt(o.fps))
            console.error(wrongRate(o.fps));
        console.error("usage: stage-kit film <page> [--look <name>] [--fps 30] [--take 46] [--frames-dir <dir>] [--budget-s N] [--warm] [--encode av1|h264] [--keep-frames]\n       stage-kit film <page> [--look <name>] --restamp");
        return 2;
    }
    if (restamp) {
        const { filmRestamp } = await import("./film-restamp.js");
        const r = await filmRestamp({ root: process.cwd(), page, ...(o.look !== undefined && { look: o.look }) });
        const name = o.look ?? "take";
        if (r.fresh)
            console.log(`${name}: already fresh, nothing to do`);
        else if (r.ok)
            console.log(`${name}: the page still draws the recorded film (${r.moments} moments, worst tenth ${r.worst.toFixed(2)} of 255); its checksum is written`);
        else {
            console.log(`${name}: the picture has changed; nothing written, re-record it with stage-kit film`);
            for (const f of r.failures)
                console.log(f);
        }
        return r.ok ? 0 : 1;
    }
    const r = await filmRecord({
        root: process.cwd(),
        page,
        ...(o.look !== undefined && { look: o.look }),
        ...(o.fps !== undefined && { fps: o.fps }),
        ...(o.take !== undefined && { take: o.take }),
        ...(o.framesDir !== undefined && { framesDir: o.framesDir }),
        ...(o.budgetS !== undefined && { budgetS: o.budgetS }),
        ...(o.warm && { warm: true }),
        ...(o.encode !== undefined && { encode: o.encode }),
        ...(o.keepFrames && { keepFrames: true }),
    });
    if (o.warm && r.encoded.length === 0)
        console.log(`warm pass saved in ${r.framesDir}; now encode with --encode av1 and --encode h264`);
    else if (r.encoded.length === 0)
        console.log(r.frames >= r.total ? `all ${r.total} frames are in ${r.framesDir}; run --warm, then encode them with --encode av1 and --encode h264` : `${r.frames} of ${r.total} frames are in ${r.framesDir}; run the same command again to go on`);
    return 0;
}
/** `film-hash`: writes `bars/<bar>/film/code.json` = `{ "code": "<hex>" }`. With no bar, it does every bar that already has a `film/` folder (none is a no-op, so the build can always run it). */
function filmHash(args) {
    const root = process.cwd();
    const bars = args.length > 0 ? args : existsSync(path.join(root, "bars")) ? readdirSync(path.join(root, "bars"), { withFileTypes: true }).filter((e) => e.isDirectory() && existsSync(path.join(root, "bars", e.name, "film"))).map((e) => e.name) : [];
    for (const bar of bars) {
        if (!existsSync(path.join(root, "bars", bar))) {
            console.error(`stage-kit film-hash: bars/${bar} does not exist`);
            return 2;
        }
        const dir = path.join(root, "bars", bar, "film");
        mkdirSync(dir, { recursive: true });
        const code = filmCodeOf(root, bar);
        writeFileSync(path.join(dir, "code.json"), JSON.stringify({ code }) + "\n");
        console.log(`bars/${bar}/film/code.json ${code.slice(0, 12)}`);
    }
    return 0;
}
/** Returns an exit code, or -1 to keep running (the server is listening). */
async function main(argv) {
    const [cmd, ...rest] = argv;
    if (cmd === "gate")
        return gate(rest);
    if (cmd === "record")
        return recordCommand(rest);
    if (cmd === "probe")
        return probe(rest);
    if (cmd === "film")
        return filmCommand(rest);
    if (cmd === "film-hash")
        return filmHash(rest);
    if (cmd === "serve") {
        let dir = ".";
        let port = 0;
        for (let i = 0; i < rest.length; i++) {
            const a = rest[i];
            if (a === "--port")
                port = Number(rest[++i]);
            else
                dir = a;
        }
        if (!Number.isInteger(port) || port < 0) {
            console.error("stage-kit serve: --port needs a whole number");
            return 1;
        }
        const s = await serve(path.resolve(dir), port);
        console.log(s.url);
        return -1;
    }
    console.error(USAGE);
    return 1;
}
const code = await main(process.argv.slice(2));
if (code >= 0)
    process.exit(code);
