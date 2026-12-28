import { describe, expect, it } from "vitest";
import { serveRepo } from "./rig.ts";

const server = serveRepo();

describe("harness", () => {
  it("serves the import map to pages", async () => {
    const html = await (await fetch(`${server.url}/test/pages/fixtures/blank.html`)).text();
    expect(html).toContain('"three":"/node_modules/three/build/three.module.js"');
    expect(html).toContain('"stage-kit":"/dist/src/index.js"');
  });
  it("answers a directory path with 404, not a crash, and keeps serving", async () => {
    const dir = await fetch(`${server.url}/src`);
    expect(dir.status).toBe(404);
    expect((await fetch(`${server.url}/test/pages/fixtures/blank.html`)).status).toBe(200);
  });
  it("answers a Range request with 206 and Content-Range", async () => {
    const res = await fetch(`${server.url}/package.json`, { headers: { Range: "bytes=0-9" } });
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toMatch(/^bytes 0-9\/\d+$/);
    expect((await res.text()).length).toBe(10);
  });
});
