import type { Cue, CueSheet } from "../types.js";

const COLUMNS = ["Element", "Role", "Starts", "Duration", "Motion", "Relationship"] as const;

const cell = (s: string): string => s.replace(/\|/g, "\\|").replace(/\r?\n/g, " ");

function durationCell(c: Cue): string {
  return "spring" in c ? "spring(" + c.spring.visualDuration + ", " + c.spring.bounce + ")" : c.dur + "s " + c.ease;
}

/** The Markdown table a person reads, one row per cue, sorted by beat then start. Numbers only. */
export function cueTable(sheet: CueSheet): string {
  const rows: string[][] = [];
  for (const beat of sheet.beats) {
    // Array.prototype.sort is stable, so cues with equal starts keep their sheet order.
    for (const c of [...beat.cues].sort((a, b) => a.start - b.start)) {
      rows.push([c.id, c.role, c.start + "s", durationCell(c), c.motion, c.rel]);
    }
  }
  const line = (cols: readonly string[]): string => "| " + cols.map(cell).join(" | ") + " |";
  return [line(COLUMNS), line(COLUMNS.map(() => "---")), ...rows.map(line)].join("\n");
}
