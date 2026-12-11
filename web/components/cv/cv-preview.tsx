"use client";

/**
 * The resume page. Every template is one column with real text and standard
 * headings, so it stays ATS-friendly; printing it gives the PDF. Templates
 * and the heading language are applied by code, without AI.
 */

import { motion } from "motion/react";

import type { Contact, DraftResume } from "@/lib/cv/types";
import { DEFAULT_TEMPLATE, localDate, resumeLanguage, type CvTemplate, type SectionKey } from "@/lib/cv/templates";
import { cn } from "@/lib/utils";

const FONTS: Record<CvTemplate["font"], string> = {
  mono: "var(--font-mono)",
  sans: "Arial, Helvetica, sans-serif",
  serif: "Georgia, 'Times New Roman', serif",
};

function Heading({ template, children }: { template: CvTemplate; children: React.ReactNode }) {
  const color = { color: template.accent, borderColor: template.accent };
  const base = "mt-5 text-sm font-bold uppercase tracking-widest";
  switch (template.heading) {
    case "band":
      return (
        <h3 className={cn(base, "px-2 py-1 text-white")} style={{ backgroundColor: template.accent }}>
          {children}
        </h3>
      );
    case "caps":
      return (
        <h3 className={cn(base, "text-center tracking-[0.3em]")} style={color}>
          {children}
        </h3>
      );
    case "side":
      return (
        <h3 className={cn(base, "border-l-4 pl-2")} style={color}>
          {children}
        </h3>
      );
    case "underline":
      return (
        <h3 className={cn(base, "inline-block border-b-[3px] pb-0.5")} style={color}>
          {children}
        </h3>
      );
    case "box":
      return (
        <h3 className={cn(base, "inline-block border-2 px-2")} style={color}>
          {children}
        </h3>
      );
    case "dots":
      return (
        <h3 className={cn(base, "border-b border-dotted pb-1 text-center")} style={color}>
          {children}
        </h3>
      );
    case "plain":
      return (
        <h3 className={cn(base, "normal-case tracking-normal")} style={color}>
          {children}
        </h3>
      );
    default:
      return (
        <h3 className={cn(base, "border-b-2 pb-1")} style={color}>
          {children}
        </h3>
      );
  }
}

export function CvPreview({
  draft,
  contact,
  className,
  highlight = false,
  template = DEFAULT_TEMPLATE,
  language = "tr",
}: {
  draft: DraftResume | null;
  contact: Contact;
  className?: string;
  highlight?: boolean;
  template?: CvTemplate;
  language?: string;
}) {
  const lang = resumeLanguage(language);
  const head = (key: SectionKey) => lang.headings[key];
  const range = (a: string | null, b: string | null) =>
    [localDate(a, lang.code), localDate(b, lang.code)].filter(Boolean).join(" – ");
  const empty =
    !draft || (!draft.summary && !draft.experience.length && !draft.education.length && !draft.projects.length && !draft.skills.length);
  const gap = template.dense ? "mt-2" : "mt-3";
  return (
    <motion.article
      key={highlight ? JSON.stringify(draft).length : "cv"}
      initial={highlight ? { opacity: 0.4 } : false}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.5 }}
      aria-label="CV önizlemesi"
      lang={lang.code}
      dir={lang.rtl ? "rtl" : "ltr"}
      style={{ fontFamily: FONTS[template.font] }}
      className={cn(
        "print-area cv-paper border-[3px] border-ink bg-white text-ink shadow-[6px_6px_0_0_var(--color-ink)]",
        template.dense ? "p-6 text-[12px] leading-snug" : "p-8 text-[13px] leading-relaxed",
        className,
      )}
    >
      <header className={template.align === "center" ? "text-center" : undefined}>
        <h2 className="text-2xl font-bold" style={{ color: template.accent, fontFamily: FONTS[template.font] }}>
          {contact.full_name || "Adın Soyadın"}
        </h2>
        {draft?.headline ? <p className="mt-1 font-bold">{draft.headline.text}</p> : null}
        <p className="mt-1 text-muted">
          {[contact.email, contact.phone, contact.location].filter(Boolean).join(" · ") || "iletişim bilgilerin"}
        </p>
      </header>
      {empty ? (
        <p className="mt-8 text-muted">Bilgilerini anlattıkça CV&apos;n burada oluşacak.</p>
      ) : (
        <>
          {draft.summary ? (
            <section>
              {template.heading === "plain" ? null : <Heading template={template}>{head("summary")}</Heading>}
              <p className={gap}>{draft.summary.text}</p>
            </section>
          ) : null}
          {draft.experience.length ? (
            <section>
              <Heading template={template}>{head("experience")}</Heading>
              {draft.experience.map((e, i) => (
                <div key={i} className={gap}>
                  <p className="flex flex-wrap justify-between gap-2 font-bold">
                    <span>{[e.title, e.company].filter(Boolean).join(" · ")}</span>
                    <span className="font-normal text-muted">{range(e.start_date, e.end_date)}</span>
                  </p>
                  <ul className="mt-1 list-disc ps-5">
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
              <Heading template={template}>{head("projects")}</Heading>
              {draft.projects.map((p, i) => (
                <div key={i} className={gap}>
                  <p className="font-bold">{p.name}</p>
                  <ul className="mt-1 list-disc ps-5">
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
              <Heading template={template}>{head("education")}</Heading>
              {draft.education.map((e, i) => (
                <p key={i} className={cn(gap, "flex flex-wrap justify-between gap-2")}>
                  <span>
                    <strong>{e.institution}</strong>
                    {[e.degree, e.field_of_study].filter(Boolean).length
                      ? ` — ${[e.degree, e.field_of_study].filter(Boolean).join(", ")}`
                      : ""}
                  </span>
                  <span className="text-muted">{range(e.start_date, e.end_date)}</span>
                </p>
              ))}
            </section>
          ) : null}
          {draft.skills.length ? (
            <section>
              <Heading template={template}>{head("skills")}</Heading>
              <p className={gap}>{draft.skills.map((s) => s.name).join(" · ")}</p>
            </section>
          ) : null}
          {draft.certifications.length ? (
            <section>
              <Heading template={template}>{head("certifications")}</Heading>
              <ul className={cn(gap, "list-disc ps-5")}>
                {draft.certifications.map((c, i) => (
                  <li key={i}>{c.text}</li>
                ))}
              </ul>
            </section>
          ) : null}
          {draft.languages.length ? (
            <section>
              <Heading template={template}>{head("languages")}</Heading>
              <p className={gap}>{draft.languages.map((l) => l.text).join(" · ")}</p>
            </section>
          ) : null}
        </>
      )}
    </motion.article>
  );
}
