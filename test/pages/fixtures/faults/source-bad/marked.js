// These uses carry a marker, so the scan lets them through. The words in this comment (requestAnimationFrame, setTimeout) are not code.
/* a block comment may name setInterval and Date.now too */
export const raf = (cb) => requestAnimationFrame(cb); // motion-kit:clock
export const tween = () => setTimeout(() => undefined, 10); // motion-kit:not-motion
