const COLUMNS = ["Element", "Role", "Starts", "Duration", "Motion", "Relationship"];
const cell = (s) => s.replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
function durationCell(c) {
    return "spring" in c ? "spring(" + c.spring.visualDuration + ", " + c.spring.bounce + ")" : c.dur + "s " + c.ease;
}
/** The Markdown table a person reads, one row per cue, sorted by beat then start. Numbers only. */
export function cueTable(sheet) {
    const rows = [];
    for (const beat of sheet.beats) {
        // Array.prototype.sort is stable, so cues with equal starts keep their sheet order.
        for (const c of [...beat.cues].sort((a, b) => a.start - b.start)) {
            rows.push([c.id, c.role, c.start + "s", durationCell(c), c.motion, c.rel]);
        }
    }
    const line = (cols) => "| " + cols.map(cell).join(" | ") + " |";
    return [line(COLUMNS), line(COLUMNS.map(() => "---")), ...rows.map(line)].join("\n");
}
