export type EaseName = "linear" | "out3" | "out4" | "in3" | "io3" | "quintic" | "outBack";
export declare const EASES: Record<EaseName, (x: number) => number>;
/**
 * Closed-form spring from rest, progress 0 to 1, sampled by `x` in 0..1 of `dur`.
 *
 * Mapping from motion-kit (`src/core/convert.ts`, `toPhysics`):
 *   w0 = 2*pi / (1.2 * visualDuration)   (undamped angular frequency, mass 1)
 *   z  = max(1 - bounce, 0.05)           (damping ratio; bounce 0 is critical damping)
 * Curve: motion-kit `springProgress`, p(t) = 1 - e(t), e the offset from the target
 * starting at 1 with zero velocity (src: standard damped-oscillator solutions).
 * `dur` is the first grid time after which |1 - p| stays within SETTLE.
 */
export declare function springEase(visualDuration: number, bounce: number): {
    dur: number;
    at(x: number): number;
};
