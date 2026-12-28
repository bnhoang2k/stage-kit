import type { Grade, GradeInput, Stock, StockKey } from "../types.js";

/** The grade the `plain` finish applies whatever the scene sets: identity values, no tone curve, no bloom, vignette or grain. */
export const PLAIN_GRADE: Readonly<Grade> = Object.freeze({
  exposure: 1,
  light: Object.freeze({ contrast: 1, saturation: 1, split: 0 }),
  tone: "none",
  contrast: 1,
  saturation: 1,
  lift: 0,
  gain: 1,
  vignette: 0,
  grain: 0,
  bloom: Object.freeze({ threshold: 1, strength: 0, radius: 1 }),
});

/** The grade a view has until its scene sets one. */
export const DEFAULT_GRADE: Readonly<Grade> = Object.freeze({
  // Identity values: no change to the light or the display value.
  exposure: 1,
  light: Object.freeze({ contrast: 1, saturation: 1, split: 0 }),
  // The tone curve: `agx` by default, `aces`, or `none`.
  tone: "agx",
  contrast: 1,
  saturation: 1,
  lift: 0,
  gain: 1,
  // src: the midpoint of the stock's vignette band 0.1 to 0.35.
  vignette: 0.225,
  // src: the midpoint of the stock's grain band 0.016 to 0.035.
  grain: 0.0255,
  bloom: Object.freeze({
    // Bloom takes only light above 1.0.
    threshold: 1,
    // src: the light above the threshold is added once.
    strength: 1,
    // src: all 6 pyramid levels at full weight.
    radius: 1,
  }),
});

/**
 * The bands every scene's grade stays inside. Only keys a source gives a band for are listed. They are a
 * gate, kept on bar 02: `stock-drift` fails a film view outside them.
 *
 * The grain and vignette formula shapes are our own (finish/grain.ts, finish/finish.ts): only the band numbers
 * were fixed in advance. A band number therefore means what our shape makes it mean. Changing a shape
 * means checking its band again.
 */
export const STOCK: Stock = Object.freeze({
  grain: { min: 0.016, max: 0.035, src: 'the grain band: 0.016-0.035 in every scene' },
  vignette: { min: 0.1, max: 0.35, src: 'the vignette band: 0.1 to 0.35' },
});

/** Reads one stock key out of a grade. */
function valueOf(g: Grade, key: StockKey): number {
  if (key.startsWith("bloom.")) return g.bloom[key.slice("bloom.".length) as keyof Grade["bloom"]];
  return g[key as Exclude<StockKey, `bloom.${string}`>];
}

/** Lists each grade value outside its band, as "<key> = <value>, outside <min> to <max>". Empty when the grade is inside the stock. */
export function checkStock(g: Grade, stock: Stock = STOCK): string[] {
  const out: string[] = [];
  for (const [key, band] of Object.entries(stock) as [StockKey, { min: number; max: number }][]) {
    const v = valueOf(g, key);
    if (!(v >= band.min && v <= band.max)) out.push(`${key} = ${v}, outside ${band.min} to ${band.max}`);
  }
  return out;
}

/** A new grade: `base` with `values` laid over it (bloom and light too, key by key). */
export function mergeGrade(base: Readonly<Grade>, values: GradeInput): Grade {
  const { bloom, light, ...rest } = values;
  return { ...base, ...rest, light: { ...base.light, ...light }, bloom: { ...base.bloom, ...bloom } };
}
