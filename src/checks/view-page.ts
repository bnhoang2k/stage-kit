import type { InputEvent } from "../stage/input-log.js";
import type { GateCtx, GateState, Place } from "./check.js";
import { reach, readState, waitFrames, walkDown } from "./check.js";
import type { PageHandle } from "./harness.js";
import type { GateWindow } from "./page-driver.js";

type View = GateState["views"][number];

/**
 * True when the view's target holds a picture of the last frame: the scheduler let its scene update, and there is a target to draw into. `drawn` says
 * less, only that the box is in the drawn band: a view that a hold or a heavier neighbour keeps from updating is `drawn` too, with an old picture in
 * its target or none.
 */
export const pictured = (v: View | undefined): boolean => v !== undefined && v.mode === "update" && v.target !== null;

/** The `untested` phrase for a view with no picture to judge, in scheduler mode `mode` ("gone": the page has no such view). */
export const unpictured = (id: string, mode = "gone"): string => `view "${id}" was not drawn (mode ${mode})`;

/** The view `id` of the page's state now. */
export const viewOf = async (h: PageHandle, id: string): Promise<View | undefined> => (await readState(h)).views.find((v) => v.id === id);

/** Scrolls view `id` to the middle of the window, at once. One that stands there stays. */
export const centre = (h: PageHandle, id: string): Promise<void> =>
  h.page.evaluate((at) => (window as unknown as GateWindow).__stage.element(at)?.scrollIntoView({ block: "center", inline: "center", behavior: "instant" }), id);

/**
 * Opens a page and brings it to view `id`, found at `place`: the walk's own way down for one the page makes only when it is scrolled to, or the log
 * played to the input that brought it. The view is then in the middle of the window with three frames drawn, or, with a log, where the viewer had it if
 * it is drawn there. `view` is its state then; whether it has a picture is for the caller to ask (`pictured`).
 * `open`: opens the page, for a check that changes something on it before the first view shows.
 */
export async function openAtView(
  ctx: GateCtx,
  id: string,
  place: Place,
  open: () => Promise<PageHandle> = () => ctx.openAt(place.fed > 0 ? place.fed : null),
): Promise<{ h: PageHandle; view: View | undefined }> {
  const h = await open();
  try {
    if (place.y !== null) await walkDown(h, async () => undefined, place.y);
    if (place.fed === 0 || !pictured(await viewOf(h, id))) {
      await centre(h, id);
      await waitFrames(h, 3);
    }
    return { h, view: await viewOf(h, id) };
  } catch (e) {
    await h.close();
    throw e;
  }
}

/** A page a check seeks, to read view after view, or one, at moments of the page clock. */
export type SeekPage = {
  h: PageHandle;
  /** Its state before the first seek. */
  start: GateState;
  /** The inputs every seek replays for view `id`, from time 0: with a log the log, without one the scroll that shows the view and what the page set of its own. */
  input(id: string): Promise<InputEvent[]>;
  /**
   * Seeks to `ms` with the inputs of view `id` and returns the state then. A seek starts at the top of the page, where a view further down is out of
   * the window and holds an old picture, so the scroll to the view is replayed at time 0. With a log the view is where the log leaves it; when that is
   * out of sight, the scroll to it takes the place of the log's own.
   */
  seek(id: string, ms: number): Promise<GateState>;
};

const scroll = (e: InputEvent): boolean => "kind" in e && e.kind === "scroll";

/** The scroll position with view `id` in the middle of the window, or null when the page has no such view. */
const middleOf = (h: PageHandle, id: string): Promise<number | null> =>
  h.page.evaluate((at) => {
    const r = (window as unknown as GateWindow).__stage.element(at)?.getBoundingClientRect();
    return r ? Math.max(0, r.top + scrollY + r.height / 2 - innerHeight / 2) : null;
  }, id);

/**
 * Opens a page to seek, with every view of `places` on it: brought there live as a viewer would (`openAtView`), the last one last, or with a log by its
 * scrolls (`reach`), for each seek replays the rest of the log.
 */
export async function openToSeek(ctx: GateCtx, places: readonly (Place & { view: { id: string } })[]): Promise<SeekPage> {
  const { log } = ctx;
  const last = places.reduce((a, b) => ((b.y ?? 0) >= (a.y ?? 0) ? b : a));
  const h = log ? await ctx.openAt(null) : (await openAtView(ctx, last.view.id, last)).h;
  try {
    if (log) await reach(h, log);
    const start = await readState(h);
    // What the page set of its own on the way (a section that opens once it is reached) is part of how the view stands, so each seek starts with it.
    // Read before the first seek, which clears the page's log.
    const own = log ? [] : (await h.stage<InputEvent[]>("log")).filter((e) => "kind" in e && (e.kind === "flag" || e.kind === "value")).map((e) => ({ ...e, t: 0 }));
    /** Views the log leaves out of sight, each with the inputs that show it. */
    const aside = new Map<string, InputEvent[]>();
    const input: SeekPage["input"] = async (id) => {
      if (log) return aside.get(id) ?? log;
      return [{ t: 0, kind: "scroll", y: (await middleOf(h, id)) ?? 0 }, ...own];
    };
    const go = async (events: InputEvent[], ms: number): Promise<GateState> => {
      await h.stage("input", events);
      // A seek held at the pending barrier draws later: the state is read once it has.
      await h.stage("seek", ms);
      return readState(h);
    };
    const seek: SeekPage["seek"] = async (id, ms) => {
      const s = await go(await input(id), ms);
      if (!log || aside.has(id) || pictured(s.views.find((v) => v.id === id))) return s;
      const y = await middleOf(h, id);
      if (y === null) return s;
      aside.set(id, [{ t: 0, kind: "scroll", y }, ...log.filter((e) => !scroll(e))]);
      return go(aside.get(id) as InputEvent[], ms);
    };
    return { h, start, input, seek };
  } catch (e) {
    await h.close();
    throw e;
  }
}
