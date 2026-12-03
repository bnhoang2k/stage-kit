import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeBrowser, openPage } from "../../src/checks/harness.ts";
import { serve } from "../../src/checks/serve.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
let server: Awaited<ReturnType<typeof serve>>;

beforeAll(async () => {
  server = await serve(ROOT);
});
afterAll(async () => {
  await closeBrowser();
  await server.close();
});

async function probe(query: string): Promise<{ webgl2: boolean }> {
  const h = await openPage(`${server.url}/test/pages/fixtures/blank.html${query}`);
  try {
    // Bounded wait: a page that never sets the probe fails the test instead of hanging it.
    await h.page.waitForFunction("window.__probe !== undefined", undefined, { timeout: 10_000 });
    return await h.page.evaluate("window.__probe");
  } finally {
    await h.close();
  }
}

describe("harness", () => {
  it("reads webgl2: true when the context comes up", async () => {
    expect(await probe("")).toEqual({ webgl2: true });
  });
  it("reads webgl2: false when getContext returns null (planted fault)", async () => {
    expect(await probe("?nogl")).toEqual({ webgl2: false });
  });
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
