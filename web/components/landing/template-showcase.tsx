"use client";

/**
 * "Your template, your language": every template streams past, and the
 * resume languages are listed. Both work without AI.
 */

import { MiniCv } from "@/components/cv/mini-cv";
import { PixelButton } from "@/components/pixel/pixel-button";
import { useLocale, useT } from "@/lib/i18n/client";
import { RESUME_LANGUAGES, TEMPLATES } from "@/lib/cv/templates";

export function TemplateShowcase({ titleId }: { titleId: string }) {
  const t = useT();
  const locale = useLocale();
  const row = [...TEMPLATES, ...TEMPLATES];
  return (
    <div>
      <h2 id={titleId} className="mt-2 text-4xl font-bold sm:text-6xl">
        {t("showcase.title")}
      </h2>
      <p className="mt-4 max-w-2xl">{t("showcase.lead")}</p>
      <div className="mt-6 flex flex-wrap gap-3 font-pixel">
        <span className="border-[3px] border-ink bg-primary px-3 py-1 text-lg text-white">
          {t("showcase.templates", { n: TEMPLATES.length })}
        </span>
        <span className="border-[3px] border-ink bg-paper px-3 py-1 text-lg">
          {t("showcase.languages", { n: RESUME_LANGUAGES.length })}
        </span>
      </div>

      <div className="marquee-mask -mx-4 mt-10 overflow-hidden sm:-mx-6" aria-hidden>
        <div className="marquee flex w-max gap-6 px-4 py-2">
          {row.map((template, i) => (
            <figure key={`${template.id}-${i}`} className="shrink-0">
              <MiniCv templateId={template.id} language={locale} scale={0.3} />
              <figcaption className="mt-2 text-center font-pixel text-sm">{template.name}</figcaption>
            </figure>
          ))}
        </div>
      </div>

      <ul className="mt-8 flex flex-wrap gap-2" aria-label={t("tpl.language")}>
        {RESUME_LANGUAGES.map((language) => (
          <li key={language.code} lang={language.code} className="border-2 border-ink px-2 py-0.5 text-sm">
            {language.name}
          </li>
        ))}
      </ul>
      <p className="mt-4 text-sm text-muted">{t("showcase.ats")}</p>
      <PixelButton href="/cv-olustur" className="mt-8" icon="play">
        {t("showcase.cta")}
      </PixelButton>
    </div>
  );
}
