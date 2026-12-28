import type { Check } from "./check.js";
/**
 * Passes when, under reduced motion, two frames 0.5 s of page time apart differ only in opacity after EACH beat has landed. The check opens the
 * page as a visitor whose system asks for reduced motion (`prefers-reduced-motion`), brings each view into the window (one the scheduler does not
 * update there is untested), and for each beat that plays on its own (the first, then each one the clock moves on to by itself) waits for it to land: the clock is at that beat and every beat up to it is at its end. It then reads the view's target
 * twice, 0.5 s apart, before the finishing pass. Colour is compared with the alpha divided out (the canvas is premultiplied), only where both frames have
 * alpha above 1/255: a change in alpha alone is an opacity change and is allowed. A page's own opacity pulse sits on the placeholder, which is not in
 * the target. A beat that does not land within its bound (the previous beat's delay, length and hold, plus 1 s, in page time) is a failure line.
 * A pair that straddles the clock moving to the next beat, or the view leaving the window, is not compared, and the beat is printed as untested.
 *
 * With `--log`, the views are the ones the log reaches or opens (`GateCtx.listed`). Each page plays the log under reduced motion (`playLog`: its scrolls, then
 * its input moments at the log's own pace, ending where the viewer left the page); after each input moment, when the view is drawn, its beat then
 * is sampled the same way, with the longest beat of its sheet (delay, length and hold, plus 1 s) as the bound. A view no input drew is not tested.
 */
export declare const check: Check;
