import { Hero } from "@/components/landing/hero";
import { HistoryButton } from "@/components/landing/history-button";
import { ScrollStory } from "@/components/landing/scroll-story";
import { getT } from "@/lib/i18n/server";
import { hasHistory } from "@/lib/identity/profile";

export default async function Home() {
  const [showHistory, t] = await Promise.all([hasHistory().catch(() => false), getT()]);
  return (
    <main id="main" className="bg-grid">
      <Hero historyButton={showHistory ? <HistoryButton /> : null} />
      <ScrollStory />
      <footer className="border-t-[3px] border-ink px-6 py-8 text-center text-sm text-muted">
        {t("footer")}
      </footer>
    </main>
  );
}
