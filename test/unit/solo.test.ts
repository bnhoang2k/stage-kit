import { describe, expect, it } from "vitest";
import { readSolo } from "../../src/stage/solo.ts";

describe("readSolo", () => {
  it("reads the scene id from ?scene=", () => {
    expect(readSolo("?scene=track")).toBe("track");
    expect(readSolo("?stage-test&scene=a%20b&headless")).toBe("a b");
  });
  it("is null with no scene, or an empty one", () => {
    expect(readSolo("")).toBeNull();
    expect(readSolo("?stage-test")).toBeNull();
    expect(readSolo("?scene=")).toBeNull();
  });
});
