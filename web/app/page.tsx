import { Hero } from "@/components/landing/hero";
import { HistoryButton } from "@/components/landing/history-button";
import { ScrollStory } from "@/components/landing/scroll-story";
import { hasHistory } from "@/lib/identity/profile";

export default async function Home() {
  const showHistory = await hasHistory().catch(() => false);
  return (
    <main id="main" className="bg-grid">
      <Hero historyButton={showHistory ? <HistoryButton /> : null} />
      <ScrollStory />
      <footer className="border-t-[3px] border-ink px-6 py-8 text-center text-sm text-muted">
        CV.AI · SENG360 ders projesi · Simülasyon ilanları ve şirketleri kurgusaldır.
      </footer>
    </main>
  );
}
