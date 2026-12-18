"use client";

/**
 * The application result (plan 2.3, step 6): no data tables. A big score,
 * green badges for matched skills, grey locked badges for missing ones, a
 * short comment from the Advisor, and what to do next.
 */

import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";

import { AtsRing } from "@/components/ats/ats-ring";
import { Mascot } from "@/components/pixel/mascot";
import { PixelCard } from "@/components/pixel/pixel-card";
import { PixelIcon } from "@/components/pixel/pixel-icon";
import { factorLabel } from "@/lib/ats/labels";
import { useLocale, useT } from "@/lib/i18n/client";
import type { Advice } from "@/lib/ats/machine";
import type { ApplicationSummary, Factor } from "@/lib/ats/types";
import { useReducedMotion } from "@/lib/motion";
import { cn } from "@/lib/utils";

export interface ResultView {
  title: string;
  company: string;
  score: number;
  matched: string[];
  missing: string[];
  factors: Pick<Factor, "key" | "label" | "weighted_points" | "weight">[];
}

function Badge({ skill, matched, index }: { skill: string; matched: boolean; index: number }) {
  const reduced = useReducedMotion();
  return (
    <motion.li
      initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.6 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ delay: reduced ? 0 : 0.9 + index * 0.06, type: "spring", stiffness: 500, damping: 25 }}
      className={cn(
        "px-clip flex items-center gap-1.5 px-3 py-1.5 font-pixel text-sm",
        matched ? "bg-score-high text-coal" : "bg-night-line text-muted-dark",
      )}
    >
      <PixelIcon name={matched ? "check" : "lock"} size={14} />
      {skill}
    </motion.li>
  );
}

export function ResultScreen({
  view,
  advice,
  applications,
  currentId,
  onOpenApplication,
  actions,
}: {
  view: ResultView;
  advice: Advice | { state: "stored"; summary: string | null };
  applications: ApplicationSummary[];
  currentId: string | null;
  onOpenApplication: (application: ApplicationSummary) => void;
  actions: React.ReactNode;
}) {
  const t = useT();
  const locale = useLocale();
  const [showFactors, setShowFactors] = useState(false);
  return (
    <div className="mx-auto grid max-w-7xl grid-cols-1 gap-8 px-4 pb-24 sm:px-6 lg:grid-cols-[16rem_minmax(0,1fr)]">
      <aside aria-label={t("result.applications")} className={cn(applications.length < 2 && "hidden lg:block lg:invisible")}>
        <h2 className="font-pixel text-xl">{t("result.applications")}</h2>
        <ul className="mt-4 space-y-2">
          {applications.map((application) => (
            <li key={application.id}>
              <button
                type="button"
                onClick={() => onOpenApplication(application)}
                aria-current={application.id === currentId ? "true" : undefined}
                className={cn(
                  "flex w-full items-center justify-between gap-2 border-[3px] p-3 text-left text-sm",
                  application.id === currentId
                    ? "border-primary-glow bg-night-2"
                    : "border-night-line hover:border-primary-glow",
                )}
              >
                <span className="min-w-0">
                  <span className="block truncate font-bold">{application.title}</span>
                  <span className="block truncate text-muted-dark">{application.company}</span>
                </span>
                <span className="font-pixel text-lg">{application.score ?? "–"}</span>
              </button>
            </li>
          ))}
        </ul>
      </aside>

      <section aria-labelledby="result-title">
        <div className="flex flex-col items-center gap-6 text-center sm:flex-row sm:text-left">
          <AtsRing score={view.score} size={168} stroke={16} sound label={t("result.ring")} />
          <div>
            <p className="text-muted-dark">{view.company}</p>
            <h1 id="result-title" className="text-4xl font-bold sm:text-5xl">
              {view.title}
            </h1>
            <p className="mt-2 inline-block border-2 border-night-line px-1.5 font-pixel text-xs text-muted-dark">
              {t("result.simulated")}
            </p>
          </div>
        </div>

        <div className="mt-10 grid gap-8 md:grid-cols-2">
          <div>
            <h2 className="text-2xl font-bold">{t("result.matched")}</h2>
            {view.matched.length ? (
              <ul className="mt-3 flex flex-wrap gap-2">
                {view.matched.map((skill, i) => (
                  <Badge key={skill} skill={skill} matched index={i} />
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-muted-dark">{t("result.noMatched")}</p>
            )}
          </div>
          <div>
            <h2 className="text-2xl font-bold">{t("result.missing")}</h2>
            {view.missing.length ? (
              <ul className="mt-3 flex flex-wrap gap-2">
                {view.missing.map((skill, i) => (
                  <Badge key={skill} skill={skill} matched={false} index={view.matched.length + i} />
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-muted-dark">{t("result.noMissing")}</p>
            )}
            {view.missing.length ? (
              <p className="mt-2 text-sm text-muted-dark">
                {t("result.missingNote")}
              </p>
            ) : null}
          </div>
        </div>

        <PixelCard frame="night" className="mt-10" innerClassName="flex items-start gap-4 bg-night-2 p-5">
          <div className="shrink-0 cv-paper rounded-sm bg-snow p-1">
            <Mascot mood={advice.state === "loading" ? "thinking" : view.score >= 50 ? "happy" : "worried"} size={56} />
          </div>
          <div aria-live="polite" className="min-w-0">
            <p className="font-pixel text-sm text-primary-glow">{t("result.advisor")}</p>
            {advice.state === "loading" || advice.state === "idle" ? (
              <p className="mt-1 text-muted-dark">{t("result.writing")}</p>
            ) : advice.state === "failed" ? (
              <p className="mt-1 text-muted-dark">{advice.message}</p>
            ) : (
              <>
                <p className="mt-1">{advice.summary ?? t("result.noComment")}</p>
                {"nextSteps" in advice && advice.nextSteps.length ? (
                  <ul className="mt-3 list-inside list-[square] space-y-1 text-muted-dark">
                    {advice.nextSteps.slice(0, 3).map((step) => (
                      <li key={step}>{step}</li>
                    ))}
                  </ul>
                ) : null}
              </>
            )}
          </div>
        </PixelCard>

        <div className="mt-6">
          <button
            type="button"
            className="font-pixel font-small text-primary-glow underline underline-offset-4"
            aria-expanded={showFactors}
            onClick={() => setShowFactors((v) => !v)}
          >
            {showFactors ? t("result.hideFactors") : t("result.showFactors")}
          </button>
          <AnimatePresence>
            {showFactors ? (
              <motion.ul
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
              >
                {view.factors.map((factor) => (
                  <li key={factor.key} className="border-2 border-night-line p-3">
                    <span className="text-sm text-muted-dark">{factorLabel(factor, locale)}</span>
                    <span className="block font-pixel text-xl">
                      {Math.round(factor.weighted_points)} / {Math.round(factor.weight * 100)}
                    </span>
                  </li>
                ))}
              </motion.ul>
            ) : null}
          </AnimatePresence>
        </div>

        <div className="mt-10 flex flex-wrap gap-4">{actions}</div>
        <p className="mt-6 text-sm text-muted-dark">
          {t("result.footer")}
        </p>
      </section>
    </div>
  );
}
