// Saves the letter's pictures from letter-paper.html, drawn by paint-kit.
//   node make_paper.mjs <paint-kit folder, built>
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
const here = import.meta.dirname;
const kit = path.resolve(process.argv[2]);
const { chromium } = createRequire(kit + "/package.json")("playwright");
const type = { ".js": "text/javascript", ".html": "text/html" };
const server = createServer(async (q, r) => {
  const p = new URL(q.url, "http://x").pathname;
  try {
    const f = p === "/letter-paper.html" ? path.join(here, p) : path.join(kit, path.normalize(p));
    const body = await readFile(f);
    r.writeHead(200, { "content-type": type[path.extname(f)] ?? "application/octet-stream" }).end(body);
  } catch {
    r.writeHead(404).end();
  }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const browser = await chromium.launch();
// US letter, 8.5 x 11 in.
const page = await browser.newPage({ viewport: { width: 850, height: 1100 }, deviceScaleFactor: 1.5 });
page.on("console", (m) => m.type() === "error" && console.log(m.text()));
page.on("pageerror", (e) => console.log(e.message));
for (const [name, q] of [["paper_written", ""], ["paper_blank", "?blank"]]) {
  await page.goto(`http://127.0.0.1:${server.address().port}/letter-paper.html${q}`);
  await page.waitForTimeout(2500);
  await page.addStyleTag({ content: "#hand { visibility: hidden !important; }" }).catch(() => {});
  await page.screenshot({ path: path.join(here, name + ".jpg"), type: "jpeg", quality: 92 });
}
await browser.close();
server.close();
