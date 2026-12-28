import { describe, expect, it } from "vitest";
import { TAKE } from "../../bars/02-letter/scene/take.ts";
import { barOf } from "../../src/cli/film-record.ts";
import { FILM_TAKE, SEAM_MOMENTS, seamMoments } from "../../src/film/recording.ts";

describe("what the kit says about the bar with a film", () => {
  it("the take's length is the bar's own", () => {
    expect(FILM_TAKE).toBe(TAKE);
  });

  it("the seam is read at the measured moments while the take holds them all, else at as many spread over it", () => {
    expect(seamMoments(FILM_TAKE)).toEqual(SEAM_MOMENTS);
    expect(seamMoments(10)).toEqual([1, 3, 5, 7, 9]);
    for (const take of [2, 10, 39, 41]) for (const t of seamMoments(take)) expect(t).toBeLessThan(take);
  });

  it("a page address with a query is refused, not cut: its look would be recorded as the page with none", () => {
    expect(() => barOf("/r", "bars/b/index.html?look=kit-sun")).toThrow("film: bars/b/index.html?look=kit-sun has a query, which the recorder would drop; name a look with --look");
    expect(barOf("/r", "bars/b/index.html").bar).toBe("b");
  });
});
