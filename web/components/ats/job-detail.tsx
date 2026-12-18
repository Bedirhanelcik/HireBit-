"use client";

/** Slides in from the right (350ms) with the company and what is asked. */

import { motion } from "motion/react";

import { PixelDialog } from "@/components/ats/pixel-dialog";
import { PixelButton } from "@/components/pixel/pixel-button";
import { PixelIcon } from "@/components/pixel/pixel-icon";
import { jobLabels } from "@/lib/ats/labels";
import { useLocale, useT } from "@/lib/i18n/client";
import type { RankedJob } from "@/lib/ats/types";
import { useReducedMotion } from "@/lib/motion";

function Facts({ items }: { items: [string, string | number | null | undefined][] }) {
  return (
    <dl className="grid grid-cols-2 gap-3">
      {items
        .filter(([, value]) => value !== null && value !== undefined && value !== "")
        .map(([term, value]) => (
          <div key={term} className="border-2 border-night-line p-3">
            <dt className="text-xs text-muted-dark">{term}</dt>
            <dd className="font-pixel text-lg">{value}</dd>
          </div>
        ))}
    </dl>
  );
}

function Skills({ title, skills, matched }: { title: string; skills: string[]; matched: Set<string> }) {
  if (!skills.length) return null;
  return (
    <section>
      <h3 className="text-lg font-bold">{title}</h3>
      <ul className="mt-2 flex flex-wrap gap-2">
        {skills.map((skill) => (
          <li
            key={skill}
            className={
              matched.has(skill)
                ? "border-2 border-score-high px-2 py-0.5 text-score-high"
                : "border-2 border-night-line px-2 py-0.5 text-muted-dark"
            }
          >
            {matched.has(skill) ? "✓ " : ""}
            {skill}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function JobDetail({
  job,
  onClose,
  onApply,
}: {
  job: RankedJob | null;
  onClose: () => void;
  onApply: (job: RankedJob) => void;
}) {
  const t = useT();
  const labels = jobLabels(useLocale());
  const reduced = useReducedMotion();
  const matched = new Set(job?.match.skills.filter((s) => s.status === "matched").map((s) => s.skill));
  return (
    <PixelDialog open={job !== null} onClose={onClose} placement="right" label={t("job.panel")}>
      {job ? (
        <motion.div
          initial={reduced ? { opacity: 0 } : { x: "100%" }}
          animate={reduced ? { opacity: 1 } : { x: 0 }}
          transition={{ duration: reduced ? 0.15 : 0.35, ease: [0.33, 1, 0.68, 1] }}
          className="scene-dark flex h-full flex-col border-l-[3px] border-primary-glow"
        >
          <div className="flex items-start justify-between gap-4 border-b-[3px] border-night-line p-6">
            <div>
              <p className="text-sm text-muted-dark">{job.company.name}</p>
              <h2 className="mt-1 text-3xl font-bold">{job.structured.title}</h2>
              <p className="mt-2 inline-block border-2 border-night-line px-1.5 font-pixel text-xs text-muted-dark">
                {t("job.fictional")}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={t("job.closePanel")}
              className="grid size-10 shrink-0 place-items-center border-[3px] border-night-line hover:border-primary-glow"
            >
              <PixelIcon name="close" size={20} />
            </button>
          </div>
          <div className="flex-1 space-y-6 overflow-y-auto p-6">
            <p>{job.company.description}</p>
            <Facts
              items={[
                [t("job.employees"), job.company.employee_count],
                [t("job.founded"), job.company.founded_year],
                [t("job.industry"), job.company.industry],
                [t("job.location"), job.structured.location ?? job.company.location],
                [t("job.level"), job.seniority ? (labels.seniority[job.seniority] ?? job.seniority) : null],
                [t("job.mode"), job.work_mode ? (labels.workMode[job.work_mode] ?? job.work_mode) : null],
                [
                  t("job.experience"),
                  job.structured.min_years_experience ? t("job.years", { n: job.structured.min_years_experience }) : null,
                ],
                [
                  t("job.education"),
                  job.structured.education_level
                    ? (labels.education[job.structured.education_level] ?? job.structured.education_level)
                    : null,
                ],
              ]}
            />
            <p>{job.structured.summary}</p>
            <Skills title={t("job.required")} skills={job.structured.required_skills} matched={matched} />
            <Skills title={t("job.preferred")} skills={job.structured.preferred_skills} matched={matched} />
            {job.structured.responsibilities.length ? (
              <section>
                <h3 className="text-lg font-bold">{t("job.duties")}</h3>
                <ul className="mt-2 list-inside list-[square] space-y-1">
                  {job.structured.responsibilities.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </section>
            ) : null}
          </div>
          <div className="border-t-[3px] border-night-line p-6">
            <PixelButton variant="darkPrimary" onClick={() => onApply(job)} className="w-full" faceClassName="w-full">
              {t("job.apply")}
            </PixelButton>
          </div>
        </motion.div>
      ) : null}
    </PixelDialog>
  );
}
