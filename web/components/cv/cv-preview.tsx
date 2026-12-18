"use client";

/**
 * The resume page. Templates differ in layout (one column, a side column, a
 * colour banner, a timeline), type and headings, but every one keeps real
 * text and standard headings, so an ATS can still read it; in the side-column
 * layouts the main column comes first in the reading order. Printing gives
 * the PDF. Templates and the heading language are applied by code, without AI.
 */

import { motion } from "motion/react";

import { useLocale } from "@/lib/i18n/client";
import type { Contact, DraftResume } from "@/lib/cv/types";
import { DEFAULT_TEMPLATE, localDate, resumeLanguage, type CvTemplate, type SectionKey } from "@/lib/cv/templates";
import { cn } from "@/lib/utils";

const FONTS: Record<CvTemplate["font"], string> = {
  mono: "var(--font-mono)",
  sans: "Arial, Helvetica, sans-serif",
  serif: "Georgia, 'Times New Roman', serif",
};

const PLACEHOLDER = {
  tr: { name: "Adın Soyadın", contact: "iletişim bilgilerin", empty: "Bilgilerini anlattıkça CV'n burada oluşacak.", label: "CV önizlemesi" },
  en: { name: "Your Name", contact: "your contact details", empty: "Your CV takes shape here as you tell us about yourself.", label: "CV preview" },
};

function Heading({ template, onDark = false, children }: { template: CvTemplate; onDark?: boolean; children: React.ReactNode }) {
  const base = "mt-5 text-[0.8em] font-bold uppercase tracking-[0.14em] [section:first-child>&]:mt-0";
  if (onDark)
    return <h3 className={cn(base, "border-b border-white/50 pb-1 text-white")}>{children}</h3>;
  const color = { color: template.accent, borderColor: template.accent };
  switch (template.heading) {
    case "band":
      return (
        <h3 className={cn(base, "px-2 py-1 text-white")} style={{ backgroundColor: template.accent }}>
          {children}
        </h3>
      );
    case "caps":
      return (
        <h3 className={cn(base, "tracking-[0.3em]", template.align === "center" && "text-center")} style={color}>
          {children}
        </h3>
      );
    case "side":
      return (
        <h3 className={cn(base, "border-s-4 ps-2")} style={color}>
          {children}
        </h3>
      );
    case "underline":
      return (
        <h3 className={cn(base, "w-fit border-b-[3px] pb-0.5")} style={color}>
          {children}
        </h3>
      );
    case "box":
      return (
        <h3 className={cn(base, "w-fit border-2 px-2")} style={color}>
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
        <h3 className={cn(base, "text-[0.95em] normal-case tracking-normal")} style={color}>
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
  printable = true,
}: {
  draft: DraftResume | null;
  contact: Contact;
  className?: string;
  highlight?: boolean;
  template?: CvTemplate;
  language?: string;
  /** Off for the small sample pages, so printing gives only the real resume. */
  printable?: boolean;
}) {
  const ui = PLACEHOLDER[useLocale() === "tr" ? "tr" : "en"];
  const lang = resumeLanguage(language);
  const head = (key: SectionKey) => lang.headings[key];
  const range = (a: string | null, b: string | null) =>
    [localDate(a, lang.code), localDate(b, lang.code)].filter(Boolean).join(" – ");
  const empty =
    !draft || (!draft.summary && !draft.experience.length && !draft.education.length && !draft.projects.length && !draft.skills.length);

  const sidebar = template.body === "sidebarLeft" || template.body === "sidebarRight";
  const filled = sidebar && template.side === "filled";
  const timeline = template.body === "timeline";
  const gap = template.dense ? "mt-2" : "mt-3";
  const pad = template.dense ? "px-6" : "px-8";
  const contactItems = [contact.email, contact.phone, contact.location].filter(Boolean) as string[];
  const center = template.align === "center";

  /* ---- header ---------------------------------------------------------- */
  const name = (
    <h2
      className="text-[2em] font-bold leading-tight"
      style={{ color: template.header === "banner" ? "#ffffff" : template.accent, fontFamily: FONTS[template.font] }}
    >
      {contact.full_name || ui.name}
    </h2>
  );
  const headline = draft?.headline ? <p className="mt-1 text-[1.1em] font-bold">{draft.headline.text}</p> : null;
  const contactLine = <p className="mt-1 opacity-75">{contactItems.join(" · ") || ui.contact}</p>;
  const photo = contact.photo ? (
    // eslint-disable-next-line @next/next/no-img-element -- a local data URL or a static sample
    <img
      src={contact.photo}
      alt=""
      className="size-[7.2em] shrink-0 object-cover"
      style={{
        border: `3px solid ${template.header === "banner" ? "#ffffff" : template.accent}`,
        borderRadius: template.font === "serif" ? "9999px" : "4px",
      }}
    />
  ) : null;

  let header: React.ReactNode;
  if (template.header === "banner") {
    header = (
      <header className={cn(pad, "flex items-center gap-6 py-7 text-white")} style={{ backgroundColor: template.accent }}>
        <div className={cn("min-w-0 flex-1", center && "text-center")}>
          {name}
          {headline}
          {sidebar ? null : contactLine}
        </div>
        {photo}
      </header>
    );
  } else if (template.header === "split") {
    header = (
      <header className={cn(pad, "pt-8")}>
        <div className="flex items-end justify-between gap-6 border-b-2 pb-3" style={{ borderColor: template.accent }}>
          <div className="min-w-0">
            {name}
            {headline}
          </div>
          {sidebar ? null : (
            <ul className="shrink-0 text-end text-[0.92em] leading-snug opacity-80">
              {(contactItems.length ? contactItems : [ui.contact]).map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          )}
          {photo ? <div className="mb-1 shrink-0">{photo}</div> : null}
        </div>
      </header>
    );
  } else {
    header = (
      <header
        className={cn(pad, "flex items-center gap-6", template.header === "topbar" ? "pt-7" : "pt-8")}
        style={template.header === "topbar" ? { borderTop: `10px solid ${template.accent}` } : undefined}
      >
        <div className={cn("min-w-0 flex-1", center && "text-center")}>
          {name}
          {headline}
          {sidebar ? null : contactLine}
        </div>
        {photo}
      </header>
    );
  }

  /* ---- sections -------------------------------------------------------- */
  const h = (key: SectionKey, onDark = false) => (
    <Heading template={template} onDark={onDark}>
      {head(key)}
    </Heading>
  );

  const summary = draft?.summary ? (
    <section key="summary">
      {template.heading === "plain" ? null : h("summary")}
      <p className={template.heading === "plain" ? undefined : gap}>{draft.summary.text}</p>
    </section>
  ) : null;

  const experience = draft?.experience.length ? (
    <section key="experience">
      {h("experience")}
      {draft.experience.map((e, i) =>
        timeline ? (
          <div key={i} className={cn(gap, "relative border-s-2 ps-4")} style={{ borderColor: `${template.accent}55` }}>
            <span aria-hidden className="absolute -start-[6px] top-1.5 size-2.5 rounded-full" style={{ backgroundColor: template.accent }} />
            <p className="text-[0.85em] font-bold" style={{ color: template.accent }}>
              {range(e.start_date, e.end_date)}
            </p>
            <p className="font-bold">{[e.title, e.company].filter(Boolean).join(" · ")}</p>
            <ul className="mt-1 list-disc ps-5">
              {e.bullets.map((b, j) => (
                <li key={j}>{b.text}</li>
              ))}
            </ul>
          </div>
        ) : (
          <div key={i} className={gap}>
            <p className="flex flex-wrap justify-between gap-x-3 font-bold">
              <span>{[e.title, e.company].filter(Boolean).join(" · ")}</span>
              <span className="font-normal opacity-70">{range(e.start_date, e.end_date)}</span>
            </p>
            <ul className="mt-1 list-disc ps-5">
              {e.bullets.map((b, j) => (
                <li key={j}>{b.text}</li>
              ))}
            </ul>
          </div>
        ),
      )}
    </section>
  ) : null;

  const projects = draft?.projects.length ? (
    <section key="projects">
      {h("projects")}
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
  ) : null;

  const education = draft?.education.length ? (
    <section key="education">
      {h("education")}
      {draft.education.map((e, i) => (
        <p key={i} className={cn(gap, "flex flex-wrap justify-between gap-x-3")}>
          <span>
            <strong>{e.institution}</strong>
            {[e.degree, e.field_of_study].filter(Boolean).length ? ` — ${[e.degree, e.field_of_study].filter(Boolean).join(", ")}` : ""}
          </span>
          <span className="opacity-70">{range(e.start_date, e.end_date)}</span>
        </p>
      ))}
    </section>
  ) : null;

  const skillList = (onSide: boolean) => {
    if (!draft?.skills.length) return null;
    if (onSide)
      return (
        <ul className={cn(gap, "space-y-1")}>
          {draft.skills.map((s) => (
            <li key={s.name} className="flex items-center gap-2">
              <span aria-hidden className="size-1.5 shrink-0" style={{ backgroundColor: filled ? "#ffffff" : template.accent }} />
              {s.name}
            </li>
          ))}
        </ul>
      );
    if (template.chips)
      return (
        <ul className={cn(gap, "flex flex-wrap gap-1.5", center && "justify-center")}>
          {draft.skills.map((s) => (
            <li key={s.name} className="border px-1.5 py-0.5 text-[0.9em]" style={{ borderColor: template.accent, color: template.accent }}>
              {s.name}
            </li>
          ))}
        </ul>
      );
    return <p className={gap}>{draft.skills.map((s) => s.name).join(" · ")}</p>;
  };

  const skills = (onSide = false) =>
    draft?.skills.length ? (
      <section key="skills">
        {h("skills", onSide && filled)}
        {skillList(onSide)}
      </section>
    ) : null;

  const certifications = (onSide = false) =>
    draft?.certifications.length ? (
      <section key="certifications">
        {h("certifications", onSide && filled)}
        <ul className={cn(gap, onSide ? "space-y-1" : "list-disc ps-5")}>
          {draft.certifications.map((c, i) => (
            <li key={i}>{c.text}</li>
          ))}
        </ul>
      </section>
    ) : null;

  const languages = (onSide = false) =>
    draft?.languages.length ? (
      <section key="languages">
        {h("languages", onSide && filled)}
        {onSide ? (
          <ul className={cn(gap, "space-y-1")}>
            {draft.languages.map((l, i) => (
              <li key={i}>{l.text}</li>
            ))}
          </ul>
        ) : (
          <p className={gap}>{draft.languages.map((l) => l.text).join(" · ")}</p>
        )}
      </section>
    ) : null;

  const contactBlock = (
    <section key="contact">
      {h("contact", filled)}
      <ul className={cn(gap, "space-y-1 break-words")}>
        {(contactItems.length ? contactItems : [ui.contact]).map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </section>
  );

  const story = template.educationFirst ? [summary, education, experience, projects] : [summary, experience, projects, education];

  /* ---- body ------------------------------------------------------------ */
  let body: React.ReactNode;
  if (empty) {
    body = <p className={cn(pad, "mt-8 opacity-60")}>{ui.empty}</p>;
  } else if (sidebar) {
    const aside = (
      <aside
        className={cn("w-[34%] shrink-0 space-y-1 px-5 py-6", filled && "text-white")}
        style={{ backgroundColor: filled ? template.accent : `${template.accent}14` }}
      >
        {contactBlock}
        {skills(true)}
        {languages(true)}
        {certifications(true)}
      </aside>
    );
    body = (
      <div className={cn("mt-6 flex flex-1 items-stretch", template.body === "sidebarLeft" && "flex-row-reverse")}>
        <div className={cn("min-w-0 flex-1 py-6", template.dense ? "px-5" : "px-7")}>{story}</div>
        {aside}
      </div>
    );
  } else {
    body = (
      <div className={cn(pad, "pb-8", template.header === "banner" ? "pt-6" : "pt-2")}>
        {story}
        {skills()}
        {certifications()}
        {languages()}
      </div>
    );
  }

  return (
    <motion.article
      key={highlight ? JSON.stringify(draft).length : "cv"}
      initial={highlight ? { opacity: 0.4 } : false}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.5 }}
      aria-label={ui.label}
      lang={lang.code}
      dir={lang.rtl ? "rtl" : "ltr"}
      style={{ fontFamily: FONTS[template.font] }}
      className={cn(
        printable && "print-area",
        "cv-paper flex flex-col overflow-hidden border-[3px] border-ink bg-white text-ink shadow-[6px_6px_0_0_var(--color-ink)]",
        template.dense ? "text-[12px] leading-snug" : "text-[13px] leading-relaxed",
        className,
      )}
    >
      {header}
      {body}
    </motion.article>
  );
}
