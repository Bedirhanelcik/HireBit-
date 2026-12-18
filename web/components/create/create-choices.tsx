"use client";

/** The three ways to a resume (plan 2.2). */

import { SceneEnter } from "@/components/motion/scene-enter";
import { PixelButton } from "@/components/pixel/pixel-button";
import { PixelCard } from "@/components/pixel/pixel-card";
import { PixelIcon, type IconName } from "@/components/pixel/pixel-icon";
import { SceneHeader } from "@/components/scene/scene-header";
import { useT } from "@/lib/i18n/client";

const CHOICES: { key: "A" | "B" | "C"; icon: IconName; href: string }[] = [
  { key: "A", icon: "sparkle", href: "/cv-olustur/ilk-cv" },
  { key: "B", icon: "cv", href: "/cv-olustur/anlat" },
  { key: "C", icon: "target", href: "/cv-olustur/ilana-gore" },
];

export function CreateChoices() {
  const t = useT();
  return (
    <main id="main" className="bg-grid min-h-dvh">
      <SceneHeader />
      <SceneEnter className="mx-auto max-w-6xl px-4 pb-24 pt-6 sm:px-6">
        <h1 className="text-4xl font-bold sm:text-6xl">{t("create.title")}</h1>
        <p className="mt-3 text-lg">{t("create.lead")}</p>
        <ul className="mt-10 grid gap-6 md:grid-cols-3">
          {CHOICES.map((choice) => (
            <PixelCard as="li" key={choice.key} innerClassName="flex h-full flex-col bg-paper p-7">
              <PixelIcon name={choice.icon} size={56} className="text-ink" />
              <h2 className="mt-5 text-3xl font-bold">{t(`create.${choice.key}.title`)}</h2>
              <p className="mt-3 flex-1">{t(`create.${choice.key}.text`)}</p>
              <PixelButton href={choice.href} className="mt-6 self-start" icon="play">
                {t("create.pick")}
              </PixelButton>
            </PixelCard>
          ))}
        </ul>
      </SceneEnter>
    </main>
  );
}
