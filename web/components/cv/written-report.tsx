"use client";

/**
 * What the Writer changed and what the Critic refused, before and after
 * scores computed by code, and the posting's skills that stay missing.
 */

import { AtsRing } from "@/components/ats/ats-ring";
import { PixelCard } from "@/components/pixel/pixel-card";
import { PixelIcon } from "@/components/pixel/pixel-icon";
import { criticReason } from "@/lib/cv/critic-reasons";
import type { WrittenResume } from "@/lib/cv/types";
import { useLocale, useT } from "@/lib/i18n/client";

/** A score out of 100 drawn as a ring, with the change and what it measures. */
function Delta({ label, note, before, after }: { label: string; note: string; before: number | null; after: number | null }) {
  const t = useT();
  if (after === null) return null;
  const gain = before === null ? null : after - before;
  return (
    <div className="flex items-center gap-4 border-[3px] border-ink bg-paper p-4">
      <AtsRing score={after} size={64} stroke={6} label={label} />
      <div className="min-w-0">
        <p className="font-bold">{label}</p>
        <p className="text-sm">
          {before !== null ? t("report.fromTo", { before, after }) : t("report.outOf", { after })}
          {gain !== null && gain !== 0 ? (
            <span className={gain > 0 ? "ml-2 font-bold text-score-high" : "ml-2 font-bold text-score-low"}>
              {gain > 0 ? "+" : ""}
              {gain}
            </span>
          ) : null}
        </p>
        <p className="mt-1 text-xs text-muted">{note}</p>
      </div>
    </div>
  );
}

export function WrittenReport({ written }: { written: WrittenResume }) {
  const t = useT();
  const locale = useLocale();
  const firstCv = written.quality_before === null && written.match_after === null;
  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2">
        <Delta
          label={t("report.writing")}
          note={t("report.writingNote")}
          before={written.writing_before ?? null}
          after={written.writing_after ?? null}
        />
        <Delta label={t("report.match")} note={t("report.matchNote")} before={written.match_before} after={written.match_after} />
        <Delta
          label={t("report.quality")}
          note={firstCv ? t("report.qualityFirst") : t("report.qualityNote")}
          before={written.quality_before}
          after={written.quality_after}
        />
      </div>
      {written.resume.changes.length ? (
        <section>
          <h3 className="text-xl font-bold">{t("report.changes")}</h3>
          <ul className="mt-2 space-y-1">
            {written.resume.changes.map((change, i) => (
              <li key={i} className="flex gap-2">
                <PixelIcon name="check" size={16} className="mt-1 text-score-high" />
                {change}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {written.removed.length ? (
        <PixelCard frame="primary" innerClassName="bg-primary-soft p-4">
          <h3 className="flex items-center gap-2 text-xl font-bold">
            <PixelIcon name="shield" size={20} /> {t("report.removedTitle")}
          </h3>
          <p className="mt-1 text-sm">{t("report.removedText")}</p>
          <ul className="mt-2 list-inside list-[square] space-y-1">
            {written.removed.map((issue, i) => (
              <li key={i}>
                “{issue.text}” <span className="text-muted">— {criticReason(issue.reason, locale)}</span>
              </li>
            ))}
          </ul>
        </PixelCard>
      ) : (
        <p className="flex items-center gap-2 text-sm text-muted">
          <PixelIcon name="shield" size={16} /> {t("report.clean")}
          {written.rounds > 1 ? t("report.rounds", { n: written.rounds }) : ""}.
        </p>
      )}
      {written.missing_skills.length ? (
        <section>
          <h3 className="text-xl font-bold">{t("report.missing")}</h3>
          <p className="text-sm text-muted">{t("report.missingText")}</p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {written.missing_skills.map((skill) => (
              <li key={skill} className="flex items-center gap-1 border-2 border-ink/40 px-2 py-0.5 font-pixel text-sm text-muted">
                <PixelIcon name="lock" size={12} /> {skill}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
