// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { readCutout } from "../../src/stage/cutout.ts";

/** jsdom has no layout, so a test gives an element its box by hand. */
function boxed(el: Element, x: number, y: number, w: number, h: number): void {
  el.getBoundingClientRect = () =>
    ({ x, y, left: x, top: y, width: w, height: h, right: x + w, bottom: y + h, toJSON: () => ({}) }) as DOMRect;
}

function div(parent: Element, style: string): HTMLElement {
  const el = document.createElement("div");
  el.setAttribute("style", style);
  parent.appendChild(el);
  return el;
}

afterEach(() => {
  document.body.replaceChildren();
});

describe("readCutout", () => {
  it("reads the box from getBoundingClientRect", () => {
    const el = div(document.body, "");
    boxed(el, 10, 20, 300, 200);
    expect(readCutout(el)?.box).toEqual({ x: 10, y: 20, w: 300, h: 200 });
  });

  it("multiplies opacity up the ancestor chain: 0.5 inside 0.5 reads 0.25", () => {
    const parent = div(document.body, "opacity: 0.5");
    const el = div(parent, "opacity: 0.5");
    expect(readCutout(el)?.opacity).toBeCloseTo(0.25, 6);
  });

  it("reads hidden when an ancestor is visibility: hidden", () => {
    const parent = div(document.body, "visibility: hidden");
    const el = div(parent, "visibility: visible");
    expect(readCutout(el)?.hidden).toBe(true);
  });

  it("reads hidden when an ancestor is display: none", () => {
    const parent = div(document.body, "display: none");
    const el = div(parent, "");
    expect(readCutout(el)?.hidden).toBe(true);
  });

  it("reads hidden false for a plain element", () => {
    expect(readCutout(div(document.body, ""))?.hidden).toBe(false);
  });

  it("clips to a grandparent with overflow: hidden", () => {
    const grand = div(document.body, "overflow: hidden");
    boxed(grand, 0, 0, 100, 100);
    const parent = div(grand, "");
    boxed(parent, 0, 0, 500, 500);
    const el = div(parent, "");
    boxed(el, 20, 30, 300, 300);
    const c = readCutout(el);
    expect(c?.box).toEqual({ x: 20, y: 30, w: 300, h: 300 });
    expect(c?.clip).toEqual({ x: 0, y: 0, w: 100, h: 100 });
  });

  it("intersects every overflow ancestor and reads an empty clip as zero size", () => {
    const outer = div(document.body, "overflow: clip");
    boxed(outer, 0, 0, 200, 200);
    const inner = div(outer, "overflow: auto");
    boxed(inner, 50, 50, 400, 400);
    const el = div(inner, "");
    boxed(el, 0, 0, 10, 10);
    expect(readCutout(el)?.clip).toEqual({ x: 50, y: 50, w: 150, h: 150 });

    const zero = div(document.body, "overflow: clip");
    boxed(zero, 5, 5, 600, 0);
    const el2 = div(zero, "");
    boxed(el2, 5, 5, 600, 400);
    expect(readCutout(el2)?.clip).toEqual({ x: 5, y: 5, w: 600, h: 0 });
  });

  it("gives clip null when no ancestor clips", () => {
    expect(readCutout(div(document.body, ""))?.clip).toBeNull();
  });

  it("reads the top-left border radius in px", () => {
    const el = div(document.body, "border-top-left-radius: 12px");
    expect(readCutout(el)?.radius).toBe(12);
  });

  it("returns null for a detached element", () => {
    const el = document.createElement("div");
    expect(readCutout(el)).toBeNull();
    const el2 = div(document.body, "");
    el2.remove();
    expect(readCutout(el2)).toBeNull();
  });
});
