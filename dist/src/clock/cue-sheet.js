import { EASES } from "./ease.js";
/** Thrown for a malformed cue sheet. The message names the cue (or beat) at fault. */
export class CueSheetError extends Error {
    id;
    constructor(id, message) {
        super(id + ": " + message);
        this.name = "CueSheetError";
        this.id = id;
    }
}
// The parseCueSheet contract: a cue states numbers and a source, never a feel word.
const FEEL_WORD = /calm|sleek|snappy|whimsical/i;
// The timing fields (spring.* is checked where the spring is read).
const TIMING_FIELDS = ["start", "dur", "ease", "delay", "hold"];
const DRIVES = ["time", "step", "scroll", "input"];
const ROLES = ["lead", "support", "decoration", "static"];
const isObj = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
function timing(id, field, v) {
    if (typeof v === "string" && FEEL_WORD.test(v)) {
        throw new CueSheetError(id, field + " holds a feel word (" + JSON.stringify(v) + "); give a number");
    }
    if (typeof v !== "number" || !Number.isFinite(v) || v < 0) {
        throw new CueSheetError(id, field + " must be a finite number of 0 or more, got " + JSON.stringify(v));
    }
    return v;
}
/** Throw when any key at any depth names a feel word. */
function noFeelKeys(id, v) {
    if (!isObj(v))
        return;
    for (const key of Object.keys(v)) {
        if (FEEL_WORD.test(key))
            throw new CueSheetError(id, "key " + JSON.stringify(key) + " names a feel word; give numbers");
        noFeelKeys(id, v[key]);
    }
}
function parseCue(raw, beatId, seen) {
    if (!isObj(raw))
        throw new CueSheetError(beatId, "a cue must be an object");
    const id = raw["id"];
    if (typeof id !== "string" || id === "")
        throw new CueSheetError(beatId, "a cue is missing its id");
    noFeelKeys(id, raw);
    for (const field of TIMING_FIELDS) {
        const v = raw[field];
        if (typeof v === "string" && FEEL_WORD.test(v)) {
            throw new CueSheetError(id, field + " holds a feel word (" + JSON.stringify(v) + "); give a number or a curve name");
        }
    }
    if (seen.has(id))
        throw new CueSheetError(id, "duplicate cue id");
    seen.add(id);
    const role = raw["role"];
    if (!ROLES.includes(role))
        throw new CueSheetError(id, "unknown role " + JSON.stringify(role));
    const src = raw["src"];
    if (typeof src !== "string" || src.trim() === "")
        throw new CueSheetError(id, "missing src: say where the numbers come from");
    const motion = raw["motion"];
    const rel = raw["rel"];
    if (typeof motion !== "string")
        throw new CueSheetError(id, "motion must be a string");
    if (typeof rel !== "string")
        throw new CueSheetError(id, "rel must be a string");
    const start = timing(id, "start", raw["start"]);
    const base = { id, role: role, start, src, motion, rel };
    const hasSpring = "spring" in raw;
    const hasDur = "dur" in raw;
    const hasEase = "ease" in raw;
    if (hasSpring && (hasDur || hasEase))
        throw new CueSheetError(id, "give dur + ease or spring, not both");
    if (hasSpring) {
        const sp = raw["spring"];
        if (!isObj(sp))
            throw new CueSheetError(id, "spring must be an object");
        const visualDuration = timing(id, "spring.visualDuration", sp["visualDuration"]);
        const bounce = timing(id, "spring.bounce", sp["bounce"]);
        if (visualDuration === 0)
            throw new CueSheetError(id, "spring.visualDuration must be above 0");
        return { ...base, spring: { visualDuration, bounce } };
    }
    if (!hasDur && !hasEase)
        throw new CueSheetError(id, "no timing: give dur + ease or spring");
    if (!hasDur || !hasEase)
        throw new CueSheetError(id, "dur and ease go together");
    const dur = timing(id, "dur", raw["dur"]);
    const ease = raw["ease"];
    if (typeof ease === "string" && FEEL_WORD.test(ease)) {
        throw new CueSheetError(id, "ease holds a feel word (" + JSON.stringify(ease) + "); name a curve");
    }
    if (typeof ease !== "string" || !Object.hasOwn(EASES, ease)) {
        throw new CueSheetError(id, "unknown ease " + JSON.stringify(ease));
    }
    return { ...base, dur, ease: ease };
}
function parseBeat(raw, seen, earlier, afterSide) {
    if (!isObj(raw))
        throw new CueSheetError("(beat)", "a beat must be an object");
    const id = raw["id"];
    if (typeof id !== "string" || id === "")
        throw new CueSheetError("(beat)", "a beat is missing its id");
    if (earlier.has(id))
        throw new CueSheetError(id, "duplicate beat id");
    const drive = raw["drive"];
    if (!DRIVES.includes(drive))
        throw new CueSheetError(id, "unknown drive " + JSON.stringify(drive));
    const beat = { id, drive: drive, cues: [] };
    for (const field of ["delay", "dur", "hold"]) {
        if (field in raw)
            beat[field] = timing(id, field, raw[field]);
    }
    if ("clock" in raw) {
        if (typeof raw["clock"] !== "boolean")
            throw new CueSheetError(id, "clock must be true or false");
        // a time beat (a hand's clock) or a step beat (a schedule its cues time from input or idle, not from the beat); an input or scroll beat
        // plays nothing by itself, so a clock mark there would mean nothing
        if (raw["clock"] && drive !== "time" && drive !== "step")
            throw new CueSheetError(id, "only a time or step beat can be a clock");
        beat.clock = raw["clock"];
    }
    if (!("after" in raw) && afterSide)
        throw new CueSheetError(id, "it follows a side beat, so it must say what it hangs off (after)");
    if ("after" in raw) {
        const after = raw["after"];
        // a beat hangs off a beat written before it, so the sheet's order is still an order to play it in
        if (typeof after !== "string" || !earlier.has(after))
            throw new CueSheetError(id, "after names no earlier beat (" + JSON.stringify(after) + ")");
        beat.after = after;
    }
    const cues = raw["cues"];
    if (!Array.isArray(cues))
        throw new CueSheetError(id, "cues must be an array");
    beat.cues = cues.map((c) => parseCue(c, id, seen));
    earlier.add(id);
    return beat;
}
/** Check a cue sheet (parsed JSON) and return it typed. Throws `CueSheetError` on the first fault. */
export function parseCueSheet(json) {
    if (!isObj(json))
        throw new CueSheetError("(sheet)", "a cue sheet must be an object");
    const scene = json["scene"];
    if (typeof scene !== "string" || scene === "")
        throw new CueSheetError("(sheet)", "missing scene name");
    const beats = json["beats"];
    if (!Array.isArray(beats))
        throw new CueSheetError(scene, "beats must be an array");
    const seen = new Set();
    const earlier = new Set();
    const out = [];
    // a beat with no `after` hangs off the beat before it; after a side beat that would move the rest of the line onto the side stop, so it must say
    for (const b of beats)
        out.push(parseBeat(b, seen, earlier, out[out.length - 1]?.after !== undefined));
    return { scene, beats: out };
}
