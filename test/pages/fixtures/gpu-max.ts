// Under ?gpumax=<n>, the WebGL 2 context reports MAX_TEXTURE_SIZE, MAX_RENDERBUFFER_SIZE and MAX_VIEWPORT_DIMS no larger than n, so the stage's
// GPU-side cap (targets.ts pixelRatioFor's `gpu`) bites at a test size. Import it before the stage is made.
const max = Number(new URLSearchParams(location.search).get("gpumax"));
if (Number.isFinite(max) && max > 0) {
  const proto = WebGL2RenderingContext.prototype as unknown as { getParameter(p: number): unknown };
  const getParameter = proto.getParameter;
  proto.getParameter = function (this: WebGL2RenderingContext, p: number) {
    const v = getParameter.call(this, p);
    if (p === this.MAX_TEXTURE_SIZE || p === this.MAX_RENDERBUFFER_SIZE) return Math.min(Number(v), max);
    if (p === this.MAX_VIEWPORT_DIMS) return Int32Array.from(v as ArrayLike<number>, (x) => Math.min(x, max));
    return v;
  };
}

export {};
