import { Hero } from "@/components/landing/hero";
import { HistoryButton } from "@/components/landing/history-button";
import { ScrollStory } from "@/components/landing/scroll-story";
import Link from "next/link";

import { PRIVACY } from "@/lib/i18n/privacy";
import { getLocale, getT } from "@/lib/i18n/server";
import { hasHistory } from "@/lib/identity/profile";

export default async function Home() {
  const [showHistory, t, locale] = await Promise.all([hasHistory().catch(() => false), getT(), getLocale()]);
  return (
    <main id="main" className="bg-grid">
      <Hero historyButton={showHistory ? <HistoryButton /> : null} />
      <ScrollStory />
      <footer className="border-t-[3px] border-ink px-6 py-8 text-center text-sm text-muted">
        {t("footer")} ·{" "}
        <Link href="/gizlilik" className="underline underline-offset-4 hover:text-primary">
          {PRIVACY[locale].link}
        </Link>
      </footer>
    </main>
  );
}
