/**
 * A seeded random stream, mulberry32 (Tommy Ettinger's public-domain generator). Same seed, same values, in the same order.
 * The stage hands each scene one as `ctx.random`, and a seek starts it again from its seed, so a scene that draws its
 * randomness here is a pure function of the clock and the input log. `Math.random` is not: a seek cannot rewind it.
 */
export function createRandom(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
/** A 32-bit seed from a name (FNV-1a), so each view gets its own stream and the same view always gets the same one. */
export function seedOf(name) {
    let h = 0x811c9dc5;
    for (let i = 0; i < name.length; i++) {
        h ^= name.charCodeAt(i);
        h = Math.imul(h, 0x01000193);
    }
    return h >>> 0;
}
