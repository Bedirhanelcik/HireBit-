import type { Metadata } from "next";
import Link from "next/link";

import { PixelCard } from "@/components/pixel/pixel-card";
import { PRIVACY } from "@/lib/i18n/privacy";
import { getLocale } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: PRIVACY[await getLocale()].title };
}

/** The privacy notice (KVKK). A plain reading page: no motion, one column. */
export default async function PrivacyPage() {
  const text = PRIVACY[await getLocale()];
  return (
    <main id="main" className="bg-grid min-h-dvh px-6 py-12">
      <div className="mx-auto flex max-w-3xl flex-col gap-6">
        <Link href="/" className="w-fit font-pixel text-sm text-primary underline underline-offset-4">
          ← {text.back}
        </Link>
        <h1 className="font-pixel text-4xl text-ink">{text.title}</h1>
        <p className="font-mono text-base leading-relaxed text-ink">{text.intro}</p>
        {text.sections.map((section) => (
          <PixelCard key={section.heading} as="section" innerClassName="bg-paper p-6">
            <h2 className="mb-3 font-pixel text-xl text-ink">{section.heading}</h2>
            {section.body.map((line) => (
              <p key={line} className="mb-2 font-mono text-[15px] leading-relaxed text-ink last:mb-0">
                {line}
              </p>
            ))}
          </PixelCard>
        ))}
      </div>
    </main>
  );
}
