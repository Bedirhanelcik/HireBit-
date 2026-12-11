"use client";

/**
 * The resume template. Plain, one column, ATS-friendly: real text, standard
 * headings, no tables or images. Printing it gives the PDF.
 */

import { motion } from "motion/react";

import type { Contact, DraftResume } from "@/lib/cv/types";
import { cn } from "@/lib/utils";

const range = (a: string | null, b: string | null) => [a, b].filter(Boolean).join(" – ");

function Heading({ children }: { children: React.ReactNode }) {
  return <h3 className="mt-5 border-b-2 border-ink pb-1 font-mono text-sm font-bold uppercase tracking-widest">{children}</h3>;
}

export function CvPreview({
  draft,
  contact,
  className,
  highlight = false,
}: {
  draft: DraftResume | null;
  contact: Contact;
  className?: string;
  highlight?: boolean;
}) {
  const empty = !draft || (!draft.summary && !draft.experience.length && !draft.education.length && !draft.projects.length && !draft.skills.length);
  return (
    <motion.article
      key={highlight ? JSON.stringify(draft).length : "cv"}
      initial={highlight ? { opacity: 0.4 } : false}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.5 }}
      aria-label="CV önizlemesi"
      className={cn("print-area bg-white p-8 font-mono text-[13px] leading-relaxed text-ink shadow-[6px_6px_0_0_var(--color-ink)] border-[3px] border-ink", className)}
    >
      <header>
        <h2 className="font-mono text-2xl font-bold">{contact.full_name || "Adın Soyadın"}</h2>
        {draft?.headline ? <p className="mt-1 font-bold">{draft.headline.text}</p> : null}
        <p className="mt-1 text-muted">{[contact.email, contact.phone, contact.location].filter(Boolean).join(" · ") || "iletişim bilgilerin"}</p>
      </header>
      {empty ? (
        <p className="mt-8 text-muted">Bilgilerini anlattıkça CV&apos;n burada oluşacak.</p>
      ) : (
        <>
          {draft.summary ? <p className="mt-4">{draft.summary.text}</p> : null}
          {draft.experience.length ? (
            <section>
              <Heading>Deneyim</Heading>
              {draft.experience.map((e, i) => (
                <div key={i} className="mt-3">
                  <p className="flex flex-wrap justify-between gap-2 font-bold">
                    <span>{[e.title, e.company].filter(Boolean).join(" · ")}</span>
                    <span className="font-normal text-muted">{range(e.start_date, e.end_date)}</span>
                  </p>
                  <ul className="mt-1 list-disc pl-5">
                    {e.bullets.map((b, j) => (
                      <li key={j}>{b.text}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </section>
          ) : null}
          {draft.projects.length ? (
            <section>
              <Heading>Projeler</Heading>
              {draft.projects.map((p, i) => (
                <div key={i} className="mt-3">
                  <p className="font-bold">{p.name}</p>
                  <ul className="mt-1 list-disc pl-5">
                    {p.bullets.map((b, j) => (
                      <li key={j}>{b.text}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </section>
          ) : null}
          {draft.education.length ? (
            <section>
              <Heading>Eğitim</Heading>
              {draft.education.map((e, i) => (
                <p key={i} className="mt-2 flex flex-wrap justify-between gap-2">
                  <span>
                    <strong>{e.institution}</strong>
                    {[e.degree, e.field_of_study].filter(Boolean).length ? ` — ${[e.degree, e.field_of_study].filter(Boolean).join(", ")}` : ""}
                  </span>
                  <span className="text-muted">{range(e.start_date, e.end_date)}</span>
                </p>
              ))}
            </section>
          ) : null}
          {draft.skills.length ? (
            <section>
              <Heading>Beceriler</Heading>
              <p className="mt-2">{draft.skills.map((s) => s.name).join(" · ")}</p>
            </section>
          ) : null}
          {draft.certifications.length ? (
            <section>
              <Heading>Sertifikalar</Heading>
              <ul className="mt-2 list-disc pl-5">
                {draft.certifications.map((c, i) => (
                  <li key={i}>{c.text}</li>
                ))}
              </ul>
            </section>
          ) : null}
          {draft.languages.length ? (
            <section>
              <Heading>Diller</Heading>
              <p className="mt-2">{draft.languages.map((l) => l.text).join(" · ")}</p>
            </section>
          ) : null}
        </>
      )}
    </motion.article>
  );
}
