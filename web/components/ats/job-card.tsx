"use client";

/**
 * A posting in the dark list (skill section 6): company small and faint,
 * position large, the ATS ring on the right. Hover or keyboard focus lights
 * the neon frame and shows Başvur / Detaylı gör.
 */

import { motion } from "motion/react";

import { AtsRing } from "@/components/ats/ats-ring";
import { PixelButton } from "@/components/pixel/pixel-button";
import type { RankedJob } from "@/lib/ats/types";
import { useT } from "@/lib/i18n/client";
import { useReducedMotion } from "@/lib/motion";

export function JobCard({
  job,
  index,
  onApply,
  onDetail,
}: {
  job: RankedJob;
  index: number;
  onApply: () => void;
  onDetail: () => void;
}) {
  const t = useT();
  const reduced = useReducedMotion();
  const delay = reduced ? 0 : index * 0.12;
  return (
    <motion.li
      initial={reduced ? { opacity: 0 } : { opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduced ? 0.15 : 0.35, delay, ease: [0.33, 1, 0.68, 1] }}
      className="group relative"
      data-testid="job-card"
    >
      <div className="px-clip bg-night-line p-[3px] transition-colors duration-150 group-focus-within:bg-primary-glow group-hover:bg-primary-glow">
        <article className="px-clip flex items-center gap-4 bg-night-2 p-5">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm text-muted-dark">{job.company.name}</p>
            <h3 className="mt-1 text-2xl font-bold text-paper">{job.structured.title}</h3>
            <p className="mt-2 inline-block border-2 border-night-line px-1.5 font-pixel text-xs text-muted-dark">
              {t("job.simulated")}
            </p>
          </div>
          <AtsRing score={job.match.score} delay={delay * 1000 + 150} label={t("job.ring", { title: job.structured.title })} />
        </article>
      </div>
      <div className="absolute inset-0 flex items-center justify-center gap-3 bg-night/75 opacity-0 transition-opacity duration-150 group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:static [@media(hover:none)]:mt-3 [@media(hover:none)]:bg-transparent [@media(hover:none)]:opacity-100">
        <PixelButton variant="darkPrimary" onClick={onApply} aria-label={t("job.applyTo", { title: job.structured.title })}>
          {t("job.apply")}
        </PixelButton>
        <PixelButton variant="dark" onClick={onDetail} aria-label={t("job.detailOf", { title: job.structured.title })}>
          {t("job.detail")}
        </PixelButton>
      </div>
    </motion.li>
  );
}
