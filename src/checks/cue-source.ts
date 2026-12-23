import type { Check, GateState } from "./check.js";
import { readLoaded } from "./check.js";

type Sheet = GateState["players"][number];

/** Every cue without a `src`, as "scene.cue". A `src` is a non-empty string saying where the cue's numbers come from. */
export function cuesWithoutSource(sheet: Sheet): string[] {
  const out: string[] = [];
  for (const b of sheet.beats) for (const c of b.cues) if (typeof c.src !== "string" || c.src.trim() === "") out.push(`${sheet.scene}.${c.id}`);
  return out;
}

/** Passes when every cue of every cue sheet (each view's and each page player's) has a `src`. */
export const check: Check = {
  name: "cue-source",
  subject: "page",
  async run(ctx) {
    const h = await ctx.open();
    try {
      const s = await readLoaded(h);
      const sheets = [...s.views.map((v) => v.sheet), ...s.players];
      return { failures: sheets.flatMap(cuesWithoutSource).map((id) => `cue-source: cue ${id} has no src; say where its numbers come from`) };
    } finally {
      await h.close();
    }
  },
};
