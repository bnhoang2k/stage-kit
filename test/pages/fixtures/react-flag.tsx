// Fixture for the React commit test (test/pages/seek.test.ts): a React tree under `StageProvider`. `Floor`'s `open` is React state that follows the
// flag "open" (`stage.onFlag`), and when it is true React renders `#opened`. `ticked` follows the clock: the floor's bind write puts the cue of a
// timed player in a store React reads (`useSyncExternalStore`), and React renders `#ticked` once that cue has ended. Both are `.late`, which fades
// in from its first style (`@starting-style`, in the HTML). The floor's root is bound with `stage.bind`, so the stage runs those fades on the page
// clock once React has rendered them. The test
// bundles this file (fixtures/gate-bundle.ts, `bundleReact`), because React ships CommonJS. Query flags: ?stage-test and ?headless.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { StageProvider, useStage } from "../../../src/react/index.js";
import type { CueSheet } from "../../../src/index.js";

/** The timed player's cue, seconds: `#ticked` appears when it ends, after the open at 0.5 s, so no replayed event commits it. The fades' length is in the CSS. */
const MOTION_TICK = 0.8;

/** The page player the floor is bound to: one time beat that plays from load. */
const SHEET: CueSheet = { scene: "floor", beats: [{ id: "rest", drive: "time", cues: [{ id: "rest", role: "lead", start: 0, dur: MOTION_TICK, ease: "linear", src: "test", motion: "m", rel: "none" }] }] };

/** A store the bind write sets from the clock, so React content follows the clock. */
let tick = false;
const subs = new Set<() => void>();
const tickStore = {
  set(v: boolean): void {
    if (v === tick) return;
    tick = v;
    for (const f of subs) f();
  },
  get: (): boolean => tick,
  subscribe(f: () => void): () => void {
    subs.add(f);
    return () => subs.delete(f);
  },
};

function Floor(): ReactElement {
  const stage = useStage();
  const [open, setOpen] = useState(false);
  const ticked = useSyncExternalStore(tickStore.subscribe, tickStore.get);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = ref.current;
    if (!stage || !root) return;
    const player = stage.player(SHEET);
    const unbind = stage.bind(root, SHEET.scene, "rest", (_el, v) => tickStore.set(v >= 1));
    const off = stage.onFlag("open", setOpen);
    (window as unknown as Record<string, unknown>)["__fx"] = {
      stage,
      /** The computed opacity of `#opened` or `#ticked`, or null while React has not rendered it. */
      opacity: (id: string): string | null => {
        const el = root.querySelector(`#${id}`);
        return el ? getComputedStyle(el).opacity : null;
      },
      /** The CSS transitions and animations under the floor that run on their own clock now. */
      running: (): number => root.getAnimations({ subtree: true }).filter((a) => a.playState === "running").length,
    };
    return () => {
      off();
      unbind();
      player.dispose();
    };
  }, [stage]);
  return (
    <div id="floor" ref={ref}>
      {open ? <div id="opened" className="late" /> : null}
      {ticked ? <div id="ticked" className="late" /> : null}
    </div>
  );
}

createRoot(document.getElementById("app") as HTMLElement).render(
  <StageProvider>
    <Floor />
  </StageProvider>,
);
