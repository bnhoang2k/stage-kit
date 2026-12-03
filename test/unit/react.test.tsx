// @vitest-environment jsdom
import { act } from "react";
import type { ReactElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createScheduler } from "../../src/stage/scheduler.ts";
import type { Stage } from "../../src/stage/stage.ts";
import type { SceneDef } from "../../src/types.ts";

// A stage needs WebGL, which jsdom has not: `createStage` is replaced by a fake that records its calls.
const made = vi.hoisted(() => ({ stages: [] as unknown[], options: [] as unknown[] }));
vi.mock("../../src/stage/stage.ts", () => ({
  createStage: (options: unknown) => {
    const s = fakeStage();
    made.stages.push(s);
    made.options.push(options);
    return s;
  },
}));

import { StageContext, StageProvider, View } from "../../src/react/index.tsx";
import { withStage } from "../../src/react/story.tsx";

/** ids whose `ready` waits until the test lands them: a view page code registers after its own async work */
const late = new Map<string, (() => void) | null>();
const land = async (id: string): Promise<void> => {
  await act(async () => {
    late.get(id)?.();
    await Promise.resolve();
  });
};
/** lets the decorator's `ready(...).then` run */
const settle = async (): Promise<void> => {
  await act(async () => {
    await Promise.resolve();
  });
};

function fakeStage() {
  const handles: { dispose: ReturnType<typeof vi.fn> }[] = [];
  const stage = {
    view: vi.fn((_el: unknown, _scene: unknown, _opts?: unknown) => {
      const h = { id: "x", clock: {}, dispose: vi.fn() };
      handles.push(h);
      return h;
    }),
    seekScene: vi.fn(),
    seek: vi.fn(async () => undefined),
    /** `ready(id)` resolves at once for a registered id (any `view` call made, or one named in `late` once `land(id)` runs) */
    ready: vi.fn((id: string) => (late.has(id) ? new Promise<void>((r) => late.set(id, r)) : Promise.resolve())),
    dispose: vi.fn(),
    handles,
  };
  return stage;
}

const def = { id: "a", cost: "light", sheet: { scene: "a", beats: [{ id: "only", drive: "time", cues: [] }] }, create: () => ({}) as never } as unknown as SceneDef;

let host: HTMLElement;
let root: Root;
beforeEach(() => {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  made.stages.length = 0;
  made.options.length = 0;
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const render = (ui: ReactElement): void => void act(() => root.render(ui));
const asStage = (s: ReturnType<typeof fakeStage>): Stage => s as unknown as Stage;

describe("<View>", () => {
  it("mounting calls stage.view once, with the placeholder div and the scene; unmounting disposes it", () => {
    const stage = fakeStage();
    render(
      <StageContext.Provider value={asStage(stage)}>
        <View scene={def} className="hero" />
      </StageContext.Provider>,
    );
    expect(stage.view).toHaveBeenCalledTimes(1);
    const [el, scene] = stage.view.mock.calls[0] as unknown as [HTMLElement, SceneDef];
    expect(el.tagName).toBe("DIV");
    expect(el.className).toBe("hero");
    expect(host.contains(el)).toBe(true);
    expect(scene).toBe(def);
    expect(stage.handles[0]!.dispose).not.toHaveBeenCalled();
    act(() => root.unmount());
    expect(stage.handles[0]!.dispose).toHaveBeenCalledTimes(1);
    // The root is mounted again so the afterEach unmount has something to unmount.
    root = createRoot(host);
  });

  it("binds nothing until the stage exists, then binds once", () => {
    const stage = fakeStage();
    render(
      <StageContext.Provider value={null}>
        <View scene={def} />
      </StageContext.Provider>,
    );
    expect(stage.view).not.toHaveBeenCalled();
    render(
      <StageContext.Provider value={asStage(stage)}>
        <View scene={def} />
      </StageContext.Provider>,
    );
    expect(stage.view).toHaveBeenCalledTimes(1);
  });

  it("passes the edges to the view, and binds again only when the edges change in value", () => {
    const stage = fakeStage();
    const ui = (edges: { top: number }): ReactElement => (
      <StageContext.Provider value={asStage(stage)}>
        <View scene={def} edges={edges} />
      </StageContext.Provider>
    );
    render(ui({ top: 20 }));
    expect(stage.view.mock.calls[0]?.[2]).toEqual({ edges: { top: 20 } });
    render(ui({ top: 20 }));
    expect(stage.view).toHaveBeenCalledTimes(1);
    render(ui({ top: 40 }));
    expect(stage.view).toHaveBeenCalledTimes(2);
    expect(stage.handles[0]!.dispose).toHaveBeenCalledTimes(1);
  });
});

describe("<StageProvider>", () => {
  it("makes one stage with its options, scheduler included, and flushSync as its commit, gives it to the views below and disposes it on unmount", () => {
    const scheduler = createScheduler({ maxHeavy: 2 });
    render(
      <StageProvider options={{ scheduler, headless: true }}>
        <View scene={def} />
      </StageProvider>,
    );
    expect(made.stages).toHaveLength(1);
    // The adapter adds React's commit (StageOptions.commit), so React content commits inside each stage step.
    expect(made.options[0]).toEqual({ commit: flushSync, scheduler, headless: true });
    expect((made.options[0] as { scheduler: unknown }).scheduler).toBe(scheduler);
    expect((made.options[0] as { commit: unknown }).commit).toBe(flushSync);
    const stage = made.stages[0] as ReturnType<typeof fakeStage>;
    expect(stage.view).toHaveBeenCalledTimes(1);
    act(() => root.unmount());
    expect(stage.dispose).toHaveBeenCalledTimes(1);
    expect(stage.handles[0]!.dispose).toHaveBeenCalledTimes(1);
    root = createRoot(host);
  });
});

describe("package exports", () => {
  it("lists the decorator's entry beside the three other entries", async () => {
    const { readFileSync } = await import("node:fs");
    const pkg = JSON.parse(readFileSync("package.json", "utf8")) as { exports: Record<string, unknown> };
    expect(Object.keys(pkg.exports)).toEqual([".", "./react", "./react/story", "./embed"]);
  });
});

describe("withStage (the Storybook decorator)", () => {
  afterEach(() => late.clear());

  it("mounts a provider and calls seekScene with its arguments once the story's view is ready", async () => {
    const decorator = withStage({ scene: "a", beat: 1, t: 0.5 });
    render(decorator(() => <View scene={def} />));
    await settle();
    const stage = made.stages[0] as ReturnType<typeof fakeStage>;
    expect(stage.ready).toHaveBeenCalledWith("a");
    expect(stage.seekScene).toHaveBeenCalledTimes(1);
    expect(stage.seekScene).toHaveBeenCalledWith("a", 1, 0.5);
    expect(stage.view.mock.invocationCallOrder[0]).toBeLessThan(stage.seekScene.mock.invocationCallOrder[0] as number);
  });

  it("takes the scene's id from a definition too, and carries its moment for a test to read", async () => {
    const decorator = withStage({ scene: def, beat: 0, t: 0 });
    expect(decorator.moment).toEqual({ scene: "a", beat: 0, t: 0 });
    render(decorator(() => <View scene={def} />));
    await settle();
    const stage = made.stages[0] as ReturnType<typeof fakeStage>;
    expect(stage.seekScene).toHaveBeenCalledWith("a", 0, 0);
  });

  it("a view registered after mount (page code's own async work) is seeked when it is ready, not missed and not thrown on", async () => {
    late.set("desk", null);
    render(withStage({ scene: "desk", beat: 0, t: 0 })(() => <div />));
    await settle();
    const stage = made.stages[0] as ReturnType<typeof fakeStage>;
    expect(stage.seekScene).not.toHaveBeenCalled();
    await land("desk");
    expect(stage.seekScene).toHaveBeenCalledTimes(1);
    expect(stage.seekScene).toHaveBeenCalledWith("desk", 0, 0);
  });

  it("a story unmounted before its view is ready never seeks", async () => {
    late.set("desk", null);
    render(withStage({ scene: "desk", beat: 0, t: 0 })(() => <div />));
    const stage = made.stages[0] as ReturnType<typeof fakeStage>;
    act(() => root.render(<div />));
    await land("desk");
    expect(stage.seekScene).not.toHaveBeenCalled();
    expect(stage.seek).not.toHaveBeenCalled();
  });

  it("a page player's moment seeks the page to its time with its log, once the player is registered", async () => {
    late.set("film", null);
    const log = [{ t: 0, kind: "step", owner: "film" }] as const;
    const decorator = withStage({ player: "film", ms: 9000, log });
    expect(decorator.moment).toEqual({ player: "film", ms: 9000, log });
    render(decorator(() => <div />));
    await settle();
    const stage = made.stages[0] as ReturnType<typeof fakeStage>;
    expect(stage.seek).not.toHaveBeenCalled();
    await land("film");
    expect(stage.seek).toHaveBeenCalledTimes(1);
    expect(stage.seek).toHaveBeenCalledWith(9000, log);
    expect(stage.seekScene).not.toHaveBeenCalled();
  });

  it("inside a provider (a preview that gives every story one) and with no options, it seeks the enclosing stage and makes no second one", async () => {
    render(<StageProvider>{withStage({ scene: "a", beat: 1, t: 0.5 })(() => <View scene={def} />)}</StageProvider>);
    await settle();
    expect(made.stages).toHaveLength(1);
    const stage = made.stages[0] as ReturnType<typeof fakeStage>;
    expect(stage.view).toHaveBeenCalledTimes(1);
    expect(stage.seekScene).toHaveBeenCalledWith("a", 1, 0.5);
  });

  it("inside a provider but given options, it makes its own stage with them, and the story's view and seek go to that one", async () => {
    render(<StageProvider>{withStage({ scene: "a", beat: 0, t: 0, options: { headless: true } })(() => <View scene={def} />)}</StageProvider>);
    await settle();
    expect(made.stages).toHaveLength(2);
    // The inner provider's effect runs before the outer's, so the stages are found by their options, not their order.
    const i = made.options.findIndex((o) => (o as { headless?: boolean }).headless === true);
    expect(made.options[i]).toEqual({ commit: flushSync, headless: true });
    const inner = made.stages[i] as ReturnType<typeof fakeStage>;
    const outer = made.stages[1 - i] as ReturnType<typeof fakeStage>;
    expect(outer.view).not.toHaveBeenCalled();
    expect(inner.view).toHaveBeenCalledTimes(1);
    expect(inner.seekScene).toHaveBeenCalledWith("a", 0, 0);
  });
});
