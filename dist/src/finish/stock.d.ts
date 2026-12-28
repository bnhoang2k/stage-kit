import type { Grade, GradeInput, Stock } from "../types.js";
/** The grade the `plain` finish applies whatever the scene sets: identity values, no tone curve, no bloom, vignette or grain. */
export declare const PLAIN_GRADE: Readonly<Grade>;
/** The grade a view has until its scene sets one. */
export declare const DEFAULT_GRADE: Readonly<Grade>;
/**
 * The bands every scene's grade stays inside. Only keys a source gives a band for are listed. They are a
 * gate, kept on bar 02: `stock-drift` fails a film view outside them.
 *
 * The grain and vignette formula shapes are our own (finish/grain.ts, finish/finish.ts): only the band numbers
 * were fixed in advance. A band number therefore means what our shape makes it mean. Changing a shape
 * means checking its band again.
 */
export declare const STOCK: Stock;
/** Lists each grade value outside its band, as "<key> = <value>, outside <min> to <max>". Empty when the grade is inside the stock. */
export declare function checkStock(g: Grade, stock?: Stock): string[];
/** A new grade: `base` with `values` laid over it (bloom and light too, key by key). */
export declare function mergeGrade(base: Readonly<Grade>, values: GradeInput): Grade;
