"use strict";
// Probe: does a WebGL2 context come up on this page? Reads false, never hangs, when it does not.
const gl = document.createElement("canvas").getContext("webgl2");
window.__probe = { webgl2: gl !== null };
