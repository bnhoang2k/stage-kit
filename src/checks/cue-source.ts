import type { Check, GateState } from "./check.js";

type Sheet = GateState["players"][number];

/** Every cue without a `src`, as "scene.cue". A `src` is a non-empty string saying where the cue's numbers come from. */
function cuesWithoutSource(sheet: Sheet): string[] {
  const out: string[] = [];
  for (const b of sheet.beats) for (const c of b.cues) if (typeof c.src !== "string" || c.src.trim() === "") out.push(`${sheet.scene}.${c.id}`);
  return out;
}

/** Passes when every cue of every cue sheet the page shows on the walk (each view's and each page player's) has a `src`. */
export const check: Check = {
  name: "cue-source",
  subject: "page",
  watch() {
    // By whose sheet it is, so a sheet read at every stop is reported once.
    const bare = new Map<string, string[]>();
    let any = false;
    const read = (whose: string, sheet: Sheet): void => {
      any ||= sheet.beats.some((b) => b.cues.length > 0);
      const cues = cuesWithoutSource(sheet);
      if (cues.length > 0) bare.set(whose, cues);
    };
    return {
      visit({ state }) {
        for (const v of state.views) read(`view ${v.id}`, v.sheet);
        state.players.forEach((sheet, k) => read(`player ${k} ${sheet.scene}`, sheet));
      },
      found: () => ({ failures: [...bare.values()].flat().map((id) => `cue-source: cue ${id} has no src; say where its numbers come from`), ...(!any && { na: "no cue sheet of the page has a cue" }) }),
    };
  },
};
