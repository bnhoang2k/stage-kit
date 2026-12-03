// Probe: does a WebGL2 context come up on this page? Reads false, never hangs, when it does not.
const gl = document.createElement("canvas").getContext("webgl2");
(window as unknown as { __probe: { webgl2: boolean } }).__probe = { webgl2: gl !== null };
