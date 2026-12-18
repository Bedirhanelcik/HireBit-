"use client";

/**
 * "Your template, your language": every template as a real page, each in a
 * different resume language, in a slow strip that pauses on hover. Both
 * switches work without AI.
 */

import { MiniCv } from "@/components/cv/mini-cv";
import { PixelButton } from "@/components/pixel/pixel-button";
import { PixelIcon } from "@/components/pixel/pixel-icon";
import { useLocale, useT } from "@/lib/i18n/client";
import { RESUME_LANGUAGES, TEMPLATES, templateName } from "@/lib/cv/templates";

const CARD = 264;

export function TemplateShowcase({ titleId }: { titleId: string }) {
  const t = useT();
  const locale = useLocale();
  // Each template in a different resume language, starting with the visitor's own.
  const languages = [locale, ...RESUME_LANGUAGES.map((l) => l.code).filter((code) => code !== locale)];
  const cards = TEMPLATES.map((template, i) => ({ template, language: languages[i % languages.length] }));
  const row = [...cards, ...cards];
  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <h2 id={titleId} className="mt-2 text-4xl font-bold sm:text-6xl">
            {t("showcase.title")}
          </h2>
          <p className="mt-4 max-w-2xl">{t("showcase.lead")}</p>
        </div>
        <div className="flex flex-wrap gap-3 font-pixel font-small">
          <span className="border-[3px] border-ink bg-primary px-3 py-1 text-lg text-snow">
            {t("showcase.templates", { n: TEMPLATES.length })}
          </span>
          <span className="border-[3px] border-ink bg-paper px-3 py-1 text-lg">
            {t("showcase.languages", { n: RESUME_LANGUAGES.length })}
          </span>
        </div>
      </div>

      <p className="mt-10 flex items-center gap-2 font-pixel text-lg text-primary">
        <PixelIcon name="arrowRight" size={18} />
        {t("showcase.switch")}
      </p>
      <div className="marquee-mask -mx-4 mt-4 overflow-hidden py-3 sm:-mx-6" aria-hidden>
        <div className="marquee flex w-max items-start gap-7 px-4">
          {row.map(({ template, language }, i) => {
            const name = RESUME_LANGUAGES.find((l) => l.code === language)?.name ?? language;
            return (
              <figure key={`${template.id}-${i}`} className="shrink-0" style={{ width: CARD }}>
                <div className="border-[3px] border-ink bg-white shadow-[5px_5px_0_0_var(--color-ink)] transition-transform duration-200 hover:-translate-y-1.5">
                  <MiniCv templateId={template.id} language={language} scale={(CARD - 6) / 600} />
                </div>
                <figcaption className="mt-3 flex items-center justify-between gap-2">
                  <span className="truncate font-pixel text-base">{templateName(template, locale)}</span>
                  <span className="inline-flex h-6 shrink-0 items-center border-2 border-ink px-1.5 text-[11px] leading-none" lang={language}>
                    {name}
                  </span>
                </figcaption>
              </figure>
            );
          })}
        </div>
      </div>

      <ul className="mt-8 flex flex-wrap gap-2" aria-label={t("tpl.language")}>
        {RESUME_LANGUAGES.map((language) => (
          <li
            key={language.code}
            lang={language.code}
            className="inline-flex h-8 items-center border-2 border-ink bg-paper px-2.5 text-[13px] leading-none [font-size-adjust:0.48]"
          >
            {language.name}
          </li>
        ))}
      </ul>
      <p className="mt-4 max-w-3xl text-sm text-muted">{t("showcase.ats")}</p>
      <PixelButton href="/cv-olustur" className="mt-8" icon="play">
        {t("showcase.cta")}
      </PixelButton>
    </div>
  );
}
