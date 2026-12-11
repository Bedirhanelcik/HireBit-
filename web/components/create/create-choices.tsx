"use client";

/** The three ways to a resume (plan 2.2). */

import { SceneEnter } from "@/components/motion/scene-enter";
import { PixelCard } from "@/components/pixel/pixel-card";
import { PixelIcon, type IconName } from "@/components/pixel/pixel-icon";
import { SceneHeader } from "@/components/scene/scene-header";

const CHOICES: { key: string; icon: IconName; title: string; text: string; href: string | null }[] = [
  {
    key: "A",
    icon: "sparkle",
    title: "İlk CV'm",
    text: "Hiç CV yapmadım. Kısa sorular ve senaryolarla yetkinliklerimi bulalım.",
    href: null,
  },
  {
    key: "B",
    icon: "cv",
    title: "AI'ya anlatacağım",
    text: "Bilgilerim var. Yazarak, sesle ya da eski CV'mi yükleyerek anlatırım.",
    href: null,
  },
  {
    key: "C",
    icon: "target",
    title: "İlana göre CV",
    text: "Bir ilan var. CV'mi o ilana göre en iyi hâline getirelim.",
    href: null,
  },
];

export function CreateChoices() {
  return (
    <main id="main" className="bg-grid min-h-dvh">
      <SceneHeader />
      <SceneEnter className="mx-auto max-w-6xl px-4 pb-24 pt-6 sm:px-6">
        <h1 className="text-4xl font-bold sm:text-6xl">CV OLUŞTUR</h1>
        <p className="mt-3 text-lg">Nereden başlamak istersin?</p>
        <ul className="mt-10 grid gap-6 md:grid-cols-3">
          {CHOICES.map((choice) => (
            <PixelCard as="li" key={choice.key} innerClassName="bg-paper p-7">
              <PixelIcon name={choice.icon} size={56} className="text-ink" />
              <h2 className="mt-5 text-3xl font-bold">{choice.title}</h2>
              <p className="mt-3">{choice.text}</p>
              <p className="mt-6 inline-block border-2 border-ink px-2 font-pixel text-sm">Hazırlanıyor</p>
            </PixelCard>
          ))}
        </ul>
      </SceneEnter>
    </main>
  );
}
