import { existsSync, readFileSync, statSync } from "node:fs";
import { mkdir, open } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import { serve } from "../checks/serve.js";
import type { HeadersFor } from "../checks/serve.js";
import { limitsFor } from "./sampler.js";
import type { LongTaskSource } from "./sampler.js";

export type ProbeServerOpts = {
  root: string;
  port: number;
  host: string;
  outDir: string;
  /** A browser module served as `walk.js` in place of the built default walk. A path; it is read on each request. */
  walk?: string;
  /** Extra response headers by URL path (see `headersFromVercel`). */
  headers?: HeadersFor;
  /** Called after each result is written. */
  onResult?: (file: string, result: Record<string, unknown>) => void;
};
export type ProbeServer = { url: string; port: number; close(): Promise<void> };

/** The URL the injected script loads. The files come from the built package, so a served page needs no copy of them. */
const WALK_PREFIX = "/__stage-kit/";
const WALK_TAG = `<script type="module" src="${WALK_PREFIX}walk.js"></script>`;

/**
 * Play mode's first script, ahead of the page's own: a page module that throws before the stage has a view runs before the walk, which is a
 * module too. It keeps the page's errors and the stage's reports in `window.__probeErrors`, so the result can say what went wrong.
 */
const ERRORS_TAG = `<script>(() => { const said = (window.__probeErrors = []); addEventListener("error", (e) => said.push(e.message || "did not load: " + (e.target?.src || e.target?.href)), true); addEventListener("unhandledrejection", (e) => said.push(String(e.reason?.message || e.reason))); const log = console.error.bind(console); console.error = (...a) => { const line = a.map(String).join(" "); if (line.startsWith("stage-kit: ")) said.push(line); log(...a); }; })();</script>`;

/** The most a result may weigh. Most are a few hundred bytes. A play result has a time per frame: 180 s at 120 frames a second is under 200 kB. */
const MAX_BODY = 1_000_000;

/** The built probe folder: `dist/src/probe` under the package root, found by walking up to package.json. */
function builtProbeDir(): string {
  let dir = import.meta.dirname;
  while (!existsSync(path.join(dir, "package.json"))) {
    const up = path.dirname(dir);
    if (up === dir) throw new Error("probe: no package.json above " + import.meta.dirname);
    dir = up;
  }
  return path.join(dir, "dist", "src", "probe");
}

/** The header rules of a `vercel.json`, as a `headers` option: a rule applies to its exact `source`, or, when the source ends in `(.*)`, to every path under it. */
export function headersFromVercel(config: { headers?: { source: string; headers: { key: string; value: string }[] }[] }): HeadersFor {
  return (pathname) => {
    const out: Record<string, string> = {};
    for (const rule of config.headers ?? []) {
      const hit = rule.source.endsWith("(.*)") ? pathname.startsWith(rule.source.slice(0, -4)) : rule.source === pathname;
      if (hit) for (const h of rule.headers) out[h.key] = h.value;
    }
    return out;
  };
}

/** Lowercase letters and digits joined by single hyphens. */
export function slug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** A short device name from a User-Agent: iphone, ipad, mac, android or other, then the OS major version when the string has one. */
export function deviceFromUserAgent(ua: string): string {
  const ios = /\b(iPhone|iPad)\b.*?OS (\d+)[_.]/.exec(ua);
  if (ios) return `${(ios[1] ?? "").toLowerCase()}${ios[2]}`;
  const android = /Android (\d+)/.exec(ua);
  if (android) return `android${android[1]}`;
  const mac = /Mac OS X (\d+)[_.]/.exec(ua);
  if (mac) return `mac${mac[1]}`;
  return "other";
}

/**
 * The variant tag of a result's file name: each "+"-joined part slugged, empty parts dropped. A walk that measures one page under several
 * switches (a speed sitting) sends `?variant=`, so each variant's result has its own name, not a "-2" of another's.
 */
export function variantTag(text: string): string {
  return text
    .split("+")
    .map(slug)
    .filter(Boolean)
    .join("+");
}

/** The stem of a result's file: `<date>-<device>-<page>`, then `.<variant>` when the walk named one. */
export function resultStem(date: string, device: string, page: string, variant = ""): string {
  const v = variantTag(variant);
  return `${date}-${device}-${page}${v ? "." + v : ""}`;
}

function today(): string {
  const d = new Date(); // motion-kit:not-motion
  const two = (n: number): string => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

/** Writes `json` to `<dir>/<stem>.json`, or `<stem>-2.json`, `-3`, ... An existing file is never overwritten. Returns the path. */
async function writeNew(dir: string, stem: string, json: string): Promise<string> {
  for (let n = 1; ; n++) {
    const file = path.join(dir, `${stem}${n === 1 ? "" : "-" + n}.json`);
    try {
      const fh = await open(file, "wx");
      await fh.writeFile(json);
      await fh.close();
      return file;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
    }
  }
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const parts: Buffer[] = [];
    req.on("data", (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY) reject(new Error("body too large"));
      else parts.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(parts).toString("utf8")));
    req.on("error", reject);
  });
}

const FIELDS = ["p50", "p95", "dropShare", "frames", "longTasks", "renderer", "dpr", "scale", "device", "page", "at"];

/** A result file's text: indented, with a play run's frame times on one line, not one line for each frame. */
function fileText(result: Record<string, unknown>): string {
  const text = JSON.stringify(result, null, 2) + "\n";
  const frameMs = result["frameMs"];
  return Array.isArray(frameMs) ? text.replace(/"frameMs": \[[^\]]*\]/, () => `"frameMs": ${JSON.stringify(frameMs)}`) : text;
}

const isFile = (file: string): boolean => statSync(file, { throwIfNoEntry: false })?.isFile() === true;

/** Serves `root` and accepts `POST /probe`. A page requested with `?probe` gets the walk script injected. */
export async function createProbeServer(opts: ProbeServerOpts): Promise<ProbeServer> {
  const probeDir = builtProbeDir();
  const outDir = path.resolve(opts.outDir);
  if (opts.walk !== undefined && !isFile(path.resolve(opts.walk))) throw new Error(`probe: --walk ${opts.walk} is not a file`);

  async function post(req: IncomingMessage, res: ServerResponse): Promise<void> {
    try {
      const url = new URL(req.url ?? "/", "http://x");
      const result = JSON.parse(await readBody(req)) as Record<string, unknown>;
      const missing = FIELDS.filter((f) => !(f in result));
      if (missing.length) {
        res.writeHead(400).end("missing: " + missing.join(", "));
        return;
      }
      const source = result["longTaskSource"];
      if (source !== "observer" && source !== "frame-gap") {
        res.writeHead(400).end("longTaskSource must be observer or frame-gap");
        return;
      }
      if (result["mode"] !== "views" && result["mode"] !== "scroll" && result["mode"] !== "hand" && result["mode"] !== "play") {
        res.writeHead(400).end("mode must be views, scroll, hand or play");
        return;
      }
      // A views walk scrolls by jumps from view to view and a play walk never scrolls, so their largest scroll step says nothing about a flick:
      // it is left out of the file.
      if (result["mode"] === "views" || result["mode"] === "play") delete result["maxScrollStep"];
      // caps is optional (scroll-mode results omit it); when present it must be { float: boolean, samples: whole number >= 0 }.
      if ("caps" in result) {
        const c = result["caps"] as Record<string, unknown> | null;
        if (!c || typeof c !== "object" || typeof c["float"] !== "boolean" || !Number.isInteger(c["samples"]) || (c["samples"] as number) < 0) {
          res.writeHead(400).end("caps must be { float: boolean, samples: integer >= 0 }");
          return;
        }
      }
      const device = slug(url.searchParams.get("device") ?? "") || deviceFromUserAgent(req.headers["user-agent"] ?? "");
      const page = slug(String(url.searchParams.get("page") ?? result["page"] ?? "")) || "page";
      const variant = variantTag(url.searchParams.get("variant") ?? "");
      await mkdir(outDir, { recursive: true });
      // The limits come from the server, never from the page.
      const limits = limitsFor(source as LongTaskSource, result["mode"] === "play");
      const saved = { ...result, limits, device, ...(variant && { variant }), userAgent: req.headers["user-agent"] ?? "" };
      const file = await writeNew(outDir, resultStem(today(), device, page, variant), fileText(saved));
      res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ file: path.relative(process.cwd(), file) }));
      opts.onResult?.(file, saved);
    } catch (e) {
      res.writeHead(400).end(String((e as Error).message));
    }
  }

  const s = await serve(opts.root, opts.port, {
    host: opts.host,
    ...(opts.headers ? { headers: opts.headers } : {}),
    intercept(req, res) {
      const pathname = new URL(req.url ?? "/", "http://x").pathname;
      if (req.method === "POST" && pathname === "/probe") {
        void post(req, res);
        return true;
      }
      if (pathname.startsWith(WALK_PREFIX)) {
        const name = path.basename(pathname);
        const file = name === "walk.js" && opts.walk ? path.resolve(opts.walk) : path.join(probeDir, name);
        // A folder here would throw after the answer had begun.
        if (!name.endsWith(".js") || !isFile(file)) {
          res.writeHead(404).end("not found");
          return true;
        }
        res.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-store" }).end(readFileSync(file));
        return true;
      }
      return false;
    },
    transformHtml(html, url) {
      if (!url.searchParams.has("probe")) return html;
      // The errors script goes first in the head, or after the doctype of a page with no head tag, which must stay first.
      const head = /<head(\s[^>]*)?>/i.exec(html) ?? /<!doctype[^>]*>/i.exec(html);
      const top = head ? head.index + head[0].length : 0;
      const page = url.searchParams.has("play") ? html.slice(0, top) + ERRORS_TAG + html.slice(top) : html;
      const at = page.lastIndexOf("</body>");
      return at < 0 ? page + WALK_TAG : page.slice(0, at) + WALK_TAG + page.slice(at);
    },
  });
  return { url: s.url, port: s.port, close: s.close };
}
