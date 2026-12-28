// What the page tests share: the served repo, the waits for a page to be up, the cases that need a graphics card, and the reads of a page's picture.
import path from "node:path";
import { afterAll, beforeAll, inject, it } from "vitest";
import { waitFrames } from "../../src/checks/check.ts";
import { closeBrowser, openPage } from "../../src/checks/harness.ts";
import type { OpenOpts, PageHandle } from "../../src/checks/harness.ts";
import { serve } from "../../src/checks/serve.ts";
import type { ServeOpts } from "../../src/checks/serve.ts";

export const ROOT = path.resolve(import.meta.dirname, "../..");

/** Serves the repo while a test file runs: call it at the top of the file. The browser the file's pages shared is closed after its last test. */
export function serveRepo(opts?: ServeOpts): { readonly url: string } {
  let server: Awaited<ReturnType<typeof serve>> | undefined;
  beforeAll(async () => {
    server = await serve(ROOT, 0, opts);
  });
  afterAll(async () => {
    await closeBrowser();
    await server?.close();
  });
  return {
    get url() {
      if (!server) throw new Error("the repo is served only while the file's tests run");
      return server.url;
    },
  };
}

/** An init script: CSS that stands before the page's own code runs. For a case that needs less of a fixture than the page shows. */
export const withCss = (css: string): string =>
  `document.addEventListener("readystatechange", () => document.head.insertAdjacentHTML("beforeend", ${JSON.stringify(`<style>${css}</style>`)}), { once: true });`;

/** True once a fixture's script has run: it sets `__fx` last. */
export const FIXTURE_UP = "window.__fx !== undefined && window.__stage !== undefined";

/**
 * Opens a page and waits until it is up: `ready`, an expression in the page, holds, and then the stage has drawn `frames` frames. A page that is
 * not up in `within` ms is closed, so it does not go on drawing beside the tests after it.
 */
export async function openReady(url: string, { ready = FIXTURE_UP, frames = 0, within = 15_000, ...opts }: OpenOpts & { ready?: string; frames?: number; within?: number } = {}): Promise<PageHandle> {
  const h = await openPage(url, opts);
  try {
    await h.page.waitForFunction(ready, undefined, { timeout: within });
    if (frames > 0) await waitFrames(h, frames);
    return h;
  } catch (e) {
    await h.close();
    throw e;
  }
}

/**
 * Gives the value of `code`, an expression in the page, which reads the canvas through fixtures/pixels.ts: `px` is that module, `gl` the canvas's
 * context, and `box` the first view's box. The code is text, as the test runner rewrites an `import()` inside a function.
 */
export const onCanvas = <T>(h: PageHandle, code: string): Promise<T> =>
  h.page.evaluate<T>(`(async () => {
    const px = await import("/dist/test/pages/fixtures/pixels.js");
    const canvas = document.querySelector("canvas");
    const gl = canvas.getContext("webgl2");
    const box = window.__stage.state().views[0]?.box;
    return ${code};
  })()`);

/** The graphics card WebGL draws with, or null when this machine draws in software. Asked once for the whole run (setup.ts). */
export const CARD: string | null = inject("card");

/** Why a case that needs a graphics card did not run. */
export const NO_CARD = "no graphics card here: WebGL draws in software";

/** A case that needs a graphics card. With none it opens no page and says why it did not run (not-run.ts prints the reasons). */
export function onCard(name: string, body: () => Promise<void>, timeout?: number): void {
  it(
    name,
    async ({ skip }) => {
      skip(CARD === null, NO_CARD);
      await body();
    },
    timeout,
  );
}
