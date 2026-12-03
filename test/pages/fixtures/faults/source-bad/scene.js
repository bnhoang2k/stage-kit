// A scene with its own loop, its own timer, its own clock and its own renderer. Each use below must fail the static scan.
import * as THREE from "three";
export function make() {
  const renderer = new THREE.WebGLRenderer();
  const started = performance.now();
  setInterval(() => renderer.dispose(), 1000);
  const loop = () => requestAnimationFrame(loop);
  return { renderer, started, loop, again: () => setTimeout(loop, 10), at: Date.now() };
}
