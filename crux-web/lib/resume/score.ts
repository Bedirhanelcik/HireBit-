/**
 * Score verification on the TypeScript side.
 *
 * Mirrors `verify_score` in `intencareer_ai/scoring/ats.py`. Duplicated
 * deliberately rather than trusted: the check exists so a score that does not
 * reconstruct from its factors never reaches the database, and a check that
 * only ran in the service it is meant to police would not be a check at all.
 */

export interface ScoreFactor {
  weighted_points: number;
}

/** True when the stored factors sum (and round) to the stored score. */
export function verifyScore(score: number, factors: ScoreFactor[]): boolean {
  if (!Array.isArray(factors) || factors.length === 0) return false;

  let total = 0;
  for (const factor of factors) {
    const points = Number(factor?.weighted_points);
    if (!Number.isFinite(points)) return false;
    total += points;
  }

  return Math.round(total) === score;
}

/** Bands used for the UI's wording. Thresholds are the product's, not a vendor's. */
export function scoreBand(score: number): { label: string; tone: "positive" | "caution" | "critical" } {
  if (score >= 85) return { label: "Strong", tone: "positive" };
  if (score >= 70) return { label: "Solid", tone: "positive" };
  if (score >= 55) return { label: "Needs work", tone: "caution" };
  return { label: "Weak", tone: "critical" };
}
