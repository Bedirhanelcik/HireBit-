"use client";

/** The two big doors of the landing page, from design/refs/landing.png. */

import { SceneEnter } from "@/components/motion/scene-enter";
import { Mascot } from "@/components/pixel/mascot";
import { PixelButton } from "@/components/pixel/pixel-button";
import { PixelIcon } from "@/components/pixel/pixel-icon";
import { HeroArt } from "@/components/landing/hero-art";
import { HeroBackdrop } from "@/components/landing/hero-backdrop";
import { Logo } from "@/components/landing/logo";
import { LanguageSwitch } from "@/components/pixel/language-switch";
import { useT } from "@/lib/i18n/client";

function Sparks({ className }: { className: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 8 8"
      width={40}
      height={40}
      shapeRendering="crispEdges"
      className={className}
    >
      <g className="fill-primary">
        <rect x={1} y={0} width={1} height={3} />
        <rect x={3} y={3} width={3} height={1} />
        <rect x={4} y={6} width={3} height={1} />
      </g>
    </svg>
  );
}

function Door({
  icon,
  title,
  text,
  href,
  variant,
  id,
  start,
}: {
  icon: "cv" | "target";
  title: string;
  text: React.ReactNode;
  href: string;
  variant: "primary" | "secondary";
  id: string;
  start: string;
}) {
  return (
    <SceneEnter
      className="flex flex-col items-center gap-7 px-6 py-14 text-center sm:py-20"
      itemClassName="flex w-full justify-center"
      delay={0.15}
    >
      <div className="relative">
        {icon === "cv" ? <HeroArt /> : <PixelIcon name={icon} size={128} />}
        <Sparks className="absolute -right-12 -top-6" />
        {icon === "cv" ? (
          <Sparks className="absolute -left-12 top-12 -scale-x-100" />
        ) : null}
      </div>
      <h2 id={id} className="text-4xl font-bold sm:text-5xl">
        {title}
      </h2>
      <p className="max-w-xs text-base sm:text-lg">{text}</p>
      <PixelButton
        href={href}
        variant={variant}
        size="lg"
        icon="play"
        aria-describedby={id}
        className="w-full max-w-md"
        faceClassName="w-full"
      >
        {start}
      </PixelButton>
    </SceneEnter>
  );
}

export function Hero({ historyButton }: { historyButton: React.ReactNode }) {
  const t = useT();
  return (
    <div className="relative overflow-hidden">
      <HeroBackdrop />
      <section
        aria-label={t("hero.label")}
        className="relative mx-auto flex max-w-7xl flex-col justify-center px-4 pt-4 pb-6 sm:px-6 md:min-h-dvh md:py-8"
      >
        <div className="relative z-10 grid border-[3px] border-ink bg-paper md:grid-cols-2">
          <span
            aria-hidden
            className="absolute -left-[9px] -top-[9px] size-3 bg-ink"
          />
          <span
            aria-hidden
            className="absolute -right-[9px] -top-[9px] size-3 bg-ink"
          />
          <span
            aria-hidden
            className="absolute -bottom-[9px] -left-[9px] size-3 bg-ink"
          />
          <span
            aria-hidden
            className="absolute -bottom-[9px] -right-[9px] size-3 bg-ink"
          />

          <div className="relative border-b-[3px] border-ink md:border-b-0 md:border-r-[3px]">
            <header className="flex items-center justify-between px-6 pt-6 md:px-10">
              <Logo />
              <div className="flex items-center gap-2 md:hidden">
                <LanguageSwitch />
                {historyButton}
              </div>
            </header>
            <Door
              id="door-create"
              icon="cv"
              title={t("hero.create.title")}
              text={t("hero.create.text")}
              start={t("hero.start")}
              href="/cv-olustur"
              variant="primary"
            />
          </div>

          <div className="relative">
            <nav
              aria-label={t("nav.menu")}
              className="hidden items-center justify-end gap-2 px-6 pt-6 md:flex md:px-10"
            >
              <a
                href="#"
                aria-current="page"
                className="rounded-full border-[3px] border-primary px-4 py-1 font-pixel text-lg"
              >
                {t("nav.home")}
              </a>
              <a
                href="#nasil"
                className="px-4 py-1 font-pixel text-lg hover:text-primary"
              >
                {t("nav.features")}
              </a>
              <a
                href="#sss"
                className="px-4 py-1 font-pixel text-lg hover:text-primary"
              >
                {t("nav.about")}
              </a>
              <LanguageSwitch />
              {historyButton}
            </nav>
            <Door
              id="door-ats"
              icon="target"
              title={t("hero.ats.title")}
              text={t("hero.ats.text")}
              start={t("hero.start")}
              href="/ats-simulasyonu"
              variant="secondary"
            />
          </div>

          <div
            aria-hidden
            className="pointer-events-none absolute left-1/2 top-1/2 hidden -translate-x-1/2 -translate-y-1/2 bg-paper py-2 md:block"
          >
            <Mascot size={104} sparks />
          </div>
        </div>
        <p className="relative z-10 mx-auto mt-6 bg-paper px-3 text-center text-sm text-muted">
          {t("hero.hint")}
        </p>
      </section>
    </div>
  );
}
