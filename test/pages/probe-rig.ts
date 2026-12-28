// The probe's own server on this repo, for the probe tests: it takes the walks' results into a temp folder.
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll } from "vitest";
import { closeBrowser } from "../../src/checks/harness.ts";
import { createProbeServer } from "../../src/probe/server.ts";
import { ROOT } from "./rig.ts";

/** What every result file holds. */
export const FIELDS = ["p50", "p95", "dropShare", "frames", "longTasks", "renderer", "dpr", "scale", "device", "page", "at", "limits", "longTaskSource", "mode", "views"];

/** Runs the server while a test file runs: call it at the top of the file. `outDir` is where the results land. */
export function serveProbe(): { readonly url: string; readonly outDir: string } {
  const at = { url: "", outDir: "" };
  let close = async (): Promise<void> => undefined;
  beforeAll(async () => {
    at.outDir = await mkdtemp(path.join(os.tmpdir(), "stage-kit-probe-"));
    const server = await createProbeServer({ root: ROOT, port: 0, host: "127.0.0.1", outDir: at.outDir });
    at.url = server.url;
    close = () => server.close();
  });
  afterAll(async () => {
    await closeBrowser();
    await close();
    await rm(at.outDir, { recursive: true, force: true });
  });
  return at;
}
