/** The memory of a page that has run no frame, at scroll position `scrollY`. */
export const freshFrameMemory = (scrollY) => ({
    frameIndex: 0,
    last: undefined,
    scrollAt: scrollY,
    readAt: { x: 0, y: 0 },
    scrolledAt: -Infinity,
    heldStill: 0,
    lastClockT: 0,
    frameGap: 0,
    owed: 0,
    moved: false,
    slow: false,
    quiet: 0,
});
/** The memory of a view no frame has seen. */
export const freshViewMemory = () => ({
    box: null,
    drawn: false,
    inWindow: false,
    stepped: false,
    needsRender: true,
    restSince: null,
    same: false,
    rest: false,
});
