/**
 * The kit's own frame request. Under the gate it calls the original function, so a wrapped call that the gate sees is a scene's.
 * With no gate it is `requestAnimationFrame`.
 */
export declare function kitFrame(cb: FrameRequestCallback): number;
