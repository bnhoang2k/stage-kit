export type EaseName = "linear" | "out3" | "out4" | "in3" | "io3" | "quintic" | "outBack";

export const EASES: Record<EaseName, (x: number) => number> = {
  // src: identity, f(x) = x.
  linear: (x) => x,
  // src: Penner ease-out cubic, f(x) = 1 - (1 - x)^3.
  out3: (x) => 1 - (1 - x) ** 3,
  // src: Penner ease-out quartic, f(x) = 1 - (1 - x)^4.
  out4: (x) => 1 - (1 - x) ** 4,
  // src: Penner ease-in cubic, f(x) = x^3.
  in3: (x) => x ** 3,
  // src: Penner ease-in-out cubic, 4x^3 below 0.5, else 1 - (-2x + 2)^3 / 2.
  io3: (x) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2),
  // src: Perlin 2002, "Improving Noise" (smootherstep), 6x^5 - 15x^4 + 10x^3.
  quintic: (x) => x * x * x * (x * (x * 6 - 15) + 10),
  // src: Penner easeOutBack with s = 1.70158, f(x) = 1 + (s+1)(x-1)^3 + s(x-1)^2.
  outBack: (x) => {
    const s = 1.70158;
    return 1 + (s + 1) * (x - 1) ** 3 + s * (x - 1) ** 2;
  },
};

// A spring has settled when it is within 0.001 of 1.
const SETTLE = 0.001;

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
export function springEase(visualDuration: number, bounce: number): { dur: number; at(x: number): number } {
  if (!(visualDuration > 0)) throw new RangeError("visualDuration must be above 0, got " + visualDuration);
  if (bounce < 0) throw new RangeError("bounce must be 0 or more, got " + bounce);
  const w0 = (2 * Math.PI) / (1.2 * visualDuration);
  const z = Math.max(1 - bounce, 0.05);
  const progress = (t: number): number => {
    if (z < 1) {
      const wd = w0 * Math.sqrt(1 - z * z);
      const k = Math.exp(-z * w0 * t);
      return 1 - k * (Math.cos(wd * t) + ((z * w0) / wd) * Math.sin(wd * t));
    }
    const k = Math.exp(-w0 * t);
    return 1 - k * (1 + w0 * t);
  };
  // The offset envelope is under 2*exp(-z*w0*t/2) (the 1+w0*t factor of critical damping
  // fits inside that), so it is under SETTLE past this horizon.
  const horizon = (2 * Math.log(2 / SETTLE)) / (z * w0);
  const step = visualDuration / 200;
  let last = 0; // last grid index still outside SETTLE
  for (let i = 1; i * step <= horizon; i++) {
    if (Math.abs(1 - progress(i * step)) > SETTLE) last = i;
  }
  const dur = (last + 1) * step;
  // At `dur` the spring is only within SETTLE of 1. Scale the curve by its value there, so `at(1)` is exactly 1 and a
  // settled cue is its end state (a camera lands on its view). The scale is under 0.1%, so the shape stays motion-kit's.
  const end = progress(dur);
  return { dur, at: (x) => (x <= 0 ? 0 : x >= 1 ? 1 : progress(x * dur) / end) };
}
