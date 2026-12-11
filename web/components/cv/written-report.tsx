"use client";

/**
 * What the Writer changed and what the Critic refused, before and after
 * scores computed by code, and the posting's skills that stay missing.
 */

import { PixelCard } from "@/components/pixel/pixel-card";
import { PixelIcon } from "@/components/pixel/pixel-icon";
import type { WrittenResume } from "@/lib/cv/types";

function Delta({ label, before, after }: { label: string; before: number | null; after: number | null }) {
  if (after === null) return null;
  const gain = before === null ? null : after - before;
  return (
    <div className="border-[3px] border-ink bg-paper p-4">
      <p className="text-sm text-muted">{label}</p>
      <p className="font-pixel text-3xl">
        {before !== null ? <span className="text-muted">{before} → </span> : null}
        {after}
        {gain !== null ? (
          <span className={gain >= 0 ? "ml-2 text-lg text-score-high" : "ml-2 text-lg text-score-low"}>
            {gain >= 0 ? "+" : ""}
            {gain}
          </span>
        ) : null}
      </p>
    </div>
  );
}

export function WrittenReport({ written }: { written: WrittenResume }) {
  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2">
        <Delta label="İlana uyum (ATS)" before={written.match_before} after={written.match_after} />
        <Delta label="CV kalitesi" before={written.quality_before} after={written.quality_after} />
      </div>
      {written.resume.changes.length ? (
        <section>
          <h3 className="text-xl font-bold">Neler değişti?</h3>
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
            <PixelIcon name="shield" size={20} /> Critic bunları çıkardı
          </h3>
          <p className="mt-1 text-sm">Senin verdiğin bilgilerde kaynağı bulunamadığı için CV&apos;ye girmedi:</p>
          <ul className="mt-2 list-inside list-[square] space-y-1">
            {written.removed.map((issue, i) => (
              <li key={i}>
                “{issue.text}” <span className="text-muted">— {issue.reason}</span>
              </li>
            ))}
          </ul>
        </PixelCard>
      ) : (
        <p className="flex items-center gap-2 text-sm text-muted">
          <PixelIcon name="shield" size={16} /> Critic her cümleyi kontrol etti; uydurma bulunmadı
          {written.rounds > 1 ? ` (${written.rounds} tur)` : ""}.
        </p>
      )}
      {written.missing_skills.length ? (
        <section>
          <h3 className="text-xl font-bold">Eksik beceriler</h3>
          <p className="text-sm text-muted">İlanda isteniyor ama sende yok. CV&apos;ye eklenmedi.</p>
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
