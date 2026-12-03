/** The gate wraps the page's `requestAnimationFrame` before any script runs and keeps the original here (see `checks/own-loop.ts`). */
type Originals = { requestAnimationFrame?: (cb: FrameRequestCallback) => number };

/**
 * The kit's own frame request. Under the gate it calls the original function, so a wrapped call that the gate sees is a scene's.
 * With no gate it is `requestAnimationFrame`.
 */
export function kitFrame(cb: FrameRequestCallback): number {
  const orig = (globalThis as { __stageOriginals?: Originals }).__stageOriginals?.requestAnimationFrame;
  return orig ? orig(cb) : requestAnimationFrame(cb); // motion-kit:clock
}
