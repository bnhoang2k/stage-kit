/**
 * The kit's own frame request. Under the gate it calls the original function, so a wrapped call that the gate sees is a scene's.
 * With no gate it is `requestAnimationFrame`.
 */
export function kitFrame(cb) {
    const orig = globalThis.__stageOriginals?.requestAnimationFrame;
    return orig ? orig(cb) : requestAnimationFrame(cb); // motion-kit:clock
}
