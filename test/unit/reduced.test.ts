// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { isReduced, watchReduced } from "../../src/stage/reduced.ts";

afterEach(() => {
  delete document.documentElement.dataset["motion"];
  vi.unstubAllGlobals();
});

/** A media query stub the test can flip. */
function stubMedia(initial: boolean): { set(v: boolean): void } {
  let matches = initial;
  const listeners = new Set<() => void>();
  vi.stubGlobal("matchMedia", () => ({
    get matches() {
      return matches;
    },
    addEventListener: (_: string, f: () => void) => listeners.add(f),
    removeEventListener: (_: string, f: () => void) => listeners.delete(f),
  }));
  return {
    set(v) {
      matches = v;
      for (const f of [...listeners]) f();
    },
  };
}

const flush = (): Promise<void> => new Promise((r) => setTimeout(r, 0)); // motion-kit:not-motion

describe("watchReduced", () => {
  it("calls onChange(true) when data-motion=reduced is set after the start", async () => {
    const seen: boolean[] = [];
    const stop = watchReduced((r) => seen.push(r));
    document.documentElement.dataset["motion"] = "reduced";
    await flush();
    expect(seen).toEqual([true]);
    delete document.documentElement.dataset["motion"];
    await flush();
    expect(seen).toEqual([true, false]);
    stop();
  });

  it("calls onChange when the OS media query flips", () => {
    const mq = stubMedia(false);
    const seen: boolean[] = [];
    const stop = watchReduced((r) => seen.push(r));
    mq.set(true);
    mq.set(false);
    expect(seen).toEqual([true, false]);
    stop();
  });

  it("stays silent for a change that leaves the reading as it was, and after stop", async () => {
    const mq = stubMedia(true);
    const seen: boolean[] = [];
    const stop = watchReduced((r) => seen.push(r));
    document.documentElement.dataset["motion"] = "reduced"; // the media query already says reduced
    await flush();
    expect(seen).toEqual([]);
    stop();
    mq.set(false);
    expect(seen).toEqual([]);
  });

  it("isReduced reads either source", () => {
    expect(isReduced()).toBe(false);
    document.documentElement.dataset["motion"] = "reduced";
    expect(isReduced()).toBe(true);
  });
});
