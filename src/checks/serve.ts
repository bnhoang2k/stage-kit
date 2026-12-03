import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import { createReadStream } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".glb": "model/gltf-binary",
  ".webp": "image/webp",
  ".txt": "text/plain; charset=utf-8",
};

/** Resolves bare imports in fixture pages. The served root must be the repo root. */
export const IMPORT_MAP = {
  imports: {
    three: "/node_modules/three/build/three.module.js",
    "stage-kit": "/dist/src/index.js",
    "stage-kit/embed": "/dist/src/embed.js",
  },
};

const IMPORT_MAP_TAG = `<script type="importmap">${JSON.stringify(IMPORT_MAP)}</script>`;

/** Puts the import map first in <head> (an import map must come before any module script). */
export function withImportMap(html: string): string {
  const m = /<head[^>]*>/i.exec(html);
  if (!m) return IMPORT_MAP_TAG + html;
  const at = m.index + m[0].length;
  return html.slice(0, at) + IMPORT_MAP_TAG + html.slice(at);
}

export type ServeOpts = {
  /** The address to listen on. Default 127.0.0.1. */
  host?: string;
  /** Called first for every request. Return true when it answered the request itself. */
  intercept?: (req: IncomingMessage, res: ServerResponse) => boolean | Promise<boolean>;
  /** Rewrites a served .html page. `url` is the request URL (path and query). */
  transformHtml?: (html: string, url: URL) => string;
  /** Extra response headers for the file at a URL path. They win over the defaults, so a rule can set `Content-Type` or `Content-Encoding`. */
  headers?: HeadersFor;
};

export type HeadersFor = (pathname: string) => Record<string, string>;

/** Serves `root` as static files on a free port (or `port`), with HTTP Range and an import map in every .html. */
export async function serve(root: string, port = 0, opts: ServeOpts = {}): Promise<{ url: string; port: number; close(): Promise<void> }> {
  const base = path.resolve(root);
  const server = createServer(async (req, res) => {
    try {
      if (opts.intercept && (await opts.intercept(req, res))) return;
      const reqUrl = new URL(req.url ?? "/", "http://x");
      const pathname = decodeURIComponent(reqUrl.pathname);
      let file = path.join(base, pathname);
      if (file !== base && !file.startsWith(base + path.sep)) throw new Error("outside root");
      if (pathname.endsWith("/")) file = path.join(file, "index.html");
      let info = await stat(file);
      if (info.isDirectory()) {
        file = path.join(file, "index.html");
        info = await stat(file);
      }
      const type = TYPES[path.extname(file)] ?? "application/octet-stream";
      const head = { "Content-Type": type, "Cache-Control": "no-store", "Accept-Ranges": "bytes", ...opts.headers?.(pathname) };
      if (path.extname(file) === ".html") {
        const html = withImportMap(await readFile(file, "utf8"));
        const body = Buffer.from(opts.transformHtml ? opts.transformHtml(html, reqUrl) : html);
        res.writeHead(200, { ...head, "Content-Length": body.length });
        res.end(req.method === "HEAD" ? undefined : body);
        return;
      }
      const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? "");
      if (range && (range[1] || range[2])) {
        let start = range[1] ? Number(range[1]) : info.size - Number(range[2]);
        let end = range[1] && range[2] ? Number(range[2]) : info.size - 1;
        start = Math.max(0, start);
        end = Math.min(end, info.size - 1);
        if (start > end) {
          res.writeHead(416, { ...head, "Content-Range": `bytes */${info.size}` });
          res.end();
          return;
        }
        res.writeHead(206, { ...head, "Content-Range": `bytes ${start}-${end}/${info.size}`, "Content-Length": end - start + 1 });
        if (req.method === "HEAD") res.end();
        else createReadStream(file, { start, end }).on("error", () => res.destroy()).pipe(res);
        return;
      }
      res.writeHead(200, { ...head, "Content-Length": info.size });
      if (req.method === "HEAD") res.end();
      else createReadStream(file).on("error", () => res.destroy()).pipe(res);
    } catch {
      res.writeHead(404, { "Cache-Control": "no-store" });
      res.end("not found");
    }
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, opts.host ?? "127.0.0.1", resolve);
  });
  const addr = server.address();
  if (!addr || typeof addr === "string") throw new Error("server has no port");
  return {
    url: `http://127.0.0.1:${addr.port}`,
    port: addr.port,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}
