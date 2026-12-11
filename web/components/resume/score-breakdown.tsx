import { cn } from "@/lib/utils";
import { scoreBand, verifyScore } from "@/lib/resume/score";
import type { ResumeFactor } from "@/lib/resume/queries";

/**
 * The ATS score and the factors it is made of.
 *
 * The number and the breakdown are rendered together, always, because the
 * breakdown is what makes the number meaningful. Each row shows what was
 * measured, how heavily it counted, and what it contributed — so a reader can
 * add the contributions up and arrive at the total themselves.
 */
export function ScoreBreakdown({
  score,
  scoringVersion,
  factors,
  className,
}: {
  score: number;
  scoringVersion: string;
  factors: ResumeFactor[];
  className?: string;
}) {
  const band = scoreBand(score);
  // Recomputed at render time. If a stored score ever stopped matching its
  // factors, the page says so rather than presenting a figure it cannot
  // justify -- the write path refuses such a row, so this is a last line.
  const consistent = verifyScore(score, factors);
  const sorted = [...factors].sort((a, b) => a.weighted_points - b.weighted_points);

  return (
    <section className={cn("flex flex-col gap-8", className)} aria-labelledby="ats-heading">
      <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 id="ats-heading" className="eyebrow">
            ATS-oriented score
          </h2>
          <p className="mt-3 flex items-baseline gap-3">
            <span className="display tnum text-6xl text-fg sm:text-7xl">{score}</span>
            <span className="text-lg text-faint">/ 100</span>
            <span
              className={cn(
                "mono-label",
                band.tone === "positive" && "text-positive",
                band.tone === "caution" && "text-caution",
                band.tone === "critical" && "text-critical",
              )}
            >
              {band.label}
            </span>
          </p>
        </div>

        <p className="max-w-xs text-xs leading-relaxed text-faint">
          Computed from the seven factors below, not produced by a language model. Scoring{" "}
          <span className="font-mono">{scoringVersion}</span>.
        </p>
      </div>

      {!consistent ? (
        <p role="alert" className="border border-critical/40 bg-critical-soft p-3 text-sm text-critical">
          This score does not match its stored breakdown and should not be trusted.
        </p>
      ) : null}

      <ol className="flex flex-col gap-px border border-line bg-line">
        {sorted.map((factor) => {
          const maxPoints = factor.weight * 100;
          const share = maxPoints > 0 ? factor.weighted_points / maxPoints : 0;

          return (
            <li key={factor.key} className="bg-surface p-4 sm:p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h3 className="text-sm font-medium text-fg">{factor.label}</h3>
                <p className="tnum text-xs text-faint">
                  <span className="text-fg">{factor.weighted_points.toFixed(1)}</span>
                  {" of "}
                  {maxPoints.toFixed(0)} points
                </p>
              </div>

              {/* Width is the share of this factor's own maximum, so a reader
                  sees how much of the available credit was earned rather than
                  a bar whose scale changes per row. */}
              <div
                className="mt-3 h-1 w-full bg-surface-3"
                role="img"
                aria-label={`${factor.label}: ${Math.round(share * 100)} percent of available points`}
              >
                <div
                  className={cn(
                    "h-full transition-all",
                    share >= 0.8 ? "bg-positive" : share >= 0.5 ? "bg-caution" : "bg-critical",
                  )}
                  style={{ width: `${Math.max(share * 100, 1.5)}%` }}
                />
              </div>

              <p className="mt-3 text-xs leading-relaxed text-muted">{factor.detail}</p>
            </li>
          );
        })}
      </ol>

      <p className="text-xs leading-relaxed text-faint">
        This is an ATS-oriented analysis: it measures properties applicant tracking systems and the
        people reading their output are known to weigh. No commercial applicant tracking system has
        been tested against.
      </p>
    </section>
  );
}
