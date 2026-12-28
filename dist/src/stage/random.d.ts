/**
 * A seeded random stream, mulberry32 (Tommy Ettinger's public-domain generator). Same seed, same values, in the same order.
 * The stage hands each scene one as `ctx.random`, and a seek starts it again from its seed, so a scene that draws its
 * randomness here is a pure function of the clock and the input log. `Math.random` is not: a seek cannot rewind it.
 */
export declare function createRandom(seed: number): () => number;
/** A 32-bit seed from a name (FNV-1a), so each view gets its own stream and the same view always gets the same one. */
export declare function seedOf(name: string): number;
