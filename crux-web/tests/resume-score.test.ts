import { describe, expect, it } from "vitest";

import { scoreBand, verifyScore } from "@/lib/resume/score";

describe("verifyScore", () => {
  it("accepts factors that sum to the score", () => {
    expect(
      verifyScore(85, [{ weighted_points: 18 }, { weighted_points: 40 }, { weighted_points: 27 }]),
    ).toBe(true);
  });

  it("accepts a sum that rounds to the score", () => {
    // Weighted points are fractional; the stored score is the rounded total.
    expect(verifyScore(85, [{ weighted_points: 42.4 }, { weighted_points: 42.3 }])).toBe(true);
  });

  it("rejects a score that does not follow from its factors", () => {
    // The case this exists to stop: a number nobody can reproduce.
    expect(verifyScore(99, [{ weighted_points: 18 }, { weighted_points: 20 }])).toBe(false);
  });

  it("rejects an empty or missing breakdown", () => {
    expect(verifyScore(0, [])).toBe(false);
    expect(verifyScore(0, undefined as never)).toBe(false);
  });

  it("rejects non-numeric points rather than coercing them", () => {
    expect(verifyScore(10, [{ weighted_points: "ten" as never }])).toBe(false);
    expect(verifyScore(10, [{ weighted_points: NaN }])).toBe(false);
  });

  it("accepts a genuine zero", () => {
    expect(verifyScore(0, [{ weighted_points: 0 }, { weighted_points: 0 }])).toBe(true);
  });
});

describe("scoreBand", () => {
  it("labels the bands", () => {
    expect(scoreBand(92).label).toBe("Strong");
    expect(scoreBand(74).label).toBe("Solid");
    expect(scoreBand(60).label).toBe("Needs work");
    expect(scoreBand(31).label).toBe("Weak");
  });

  it("is exhaustive across the whole range", () => {
    for (let score = 0; score <= 100; score += 1) {
      expect(scoreBand(score).label).toBeTruthy();
    }
  });
});
