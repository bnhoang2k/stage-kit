/** A video recorded from older take code is stale: it is fresh only when its code matches the build's. */
export function isFresh(side, code) {
    return side.code === code;
}
