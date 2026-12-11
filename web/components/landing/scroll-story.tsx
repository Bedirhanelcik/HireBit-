"use client";

/**
 * The scroll scenes under the hero (skill section 4): smooth scrolling with
 * Lenis, pinned sections with GSAP ScrollTrigger. Every scene tells one thing.
 * With reduced motion nothing is pinned and everything is simply shown.
 */

import { useEffect, useRef } from "react";

import { PixelCard } from "@/components/pixel/pixel-card";
import { PixelIcon, type IconName } from "@/components/pixel/pixel-icon";
import { prefersReducedMotion } from "@/lib/motion";
import { cn } from "@/lib/utils";

const STEPS = [
  { n: 1, title: "CV'ni getir ya da oluştur", text: "Dosyanı bırak ya da ajanlarla sıfırdan yaz. Hiç deneyimin yoksa kısa bir senaryo oyunu yetkinliklerini bulur." },
  { n: 2, title: "İlanlarla eşleştir", text: "CV'n simülasyon ilanlarıyla karşılaştırılır. Her ilan için ATS puanı kodla hesaplanır, tahmin edilmez." },
  { n: 3, title: "Sonucu gör, iyileştir", text: "Eşleşen ve eksik becerileri gör. İstersen CV'ni o ilana göre uyarlat; yalnızca senin verdiğin bilgilerle." },
];

const AGENTS: { name: string; role: string; uses: string[] }[] = [
  { name: "Resume", role: "CV'ni okur, bölümlere ayırır", uses: ["Gemini", "MCP"] },
  { name: "Job", role: "İlanı metinden ya da görselden çözer", uses: ["Gemini", "MCP"] },
  { name: "Matching", role: "ATS puanını kodla hesaplar", uses: ["MCP", "ESCO API"] },
  { name: "Knowledge", role: "Rehberlerden kaynaklı cevap verir", uses: ["RAG", "MCP"] },
  { name: "Interview", role: "Deneyimi olmayana soru sorar", uses: ["Gemini"] },
  { name: "Writer", role: "CV'ni yazar ya da ilana uyarlar", uses: ["Gemini", "Hafıza"] },
  { name: "Critic", role: "Kaynağı olmayan cümleyi siler", uses: ["Kod", "Gemini"] },
  { name: "Advisor", role: "Sonucu yorumlar, yol gösterir", uses: ["Gemini"] },
  { name: "Memory", role: "Tercihlerini ve işe yarayanı hatırlar", uses: ["Postgres", "pgvector"] },
];

const PRIVACY: { icon: IconName; title: string; text: string }[] = [
  { icon: "lock", title: "Giriş yok", text: "Hesap açmazsın. Tarayıcın sana özel, isimsiz bir kimlik tutar." },
  { icon: "check", title: "Önce onay", text: "Adın ve iletişim bilgilerin yalnızca onay kutusunu işaretlersen saklanır." },
  { icon: "trash", title: "Sil, gerçekten silinsin", text: "Sildiğin CV dosyasıyla birlikte gider. Hatırlananları da tek tek silebilirsin." },
  { icon: "shield", title: "Kayıtlarda adın yok", text: "Ajanların çalışma kayıtlarına yalnızca isimsiz özet girer: süre, adım, puan." },
];

const FAQ = [
  { q: "Bu gerçek bir iş başvurusu mu?", a: "Hayır. İlanlar ve şirketler kurgusaldır; her ilanda “Simülasyon ilanı” etiketi vardır. Amaç, CV'nin bir ATS'den nasıl geçeceğini görmen." },
  { q: "ATS puanı nasıl hesaplanıyor?", a: "Kodla: zorunlu beceriler %45, tercih edilenler %15, deneyim yılı %15, eğitim %10, anlamsal benzerlik %10, format %5. Aynı kelimeyi doldurmak puan düşürür. Puanı AI vermez, AI yalnızca yorumlar." },
  { q: "Adım, yaşım ya da fotoğrafım puanı etkiler mi?", a: "Hayır. Ad, yaş, cinsiyet, fotoğraf ve adres puan hesabına hiç girmez; bunu her sürümde testle kontrol ediyoruz." },
  { q: "AI benim yerime deneyim uydurur mu?", a: "Hayır. Writer her cümlenin hangi bilgine dayandığını yazar, Critic kaynağı olmayanı reddeder. Eksik beceriler “eksik” diye gösterilir, CV'ye eklenmez." },
  { q: "Başka bir tarayıcıdan girersem kayıtlarım görünür mü?", a: "Hayır. Giriş olmadığı için kimliğin bu tarayıcıdadır. Tarayıcı verilerini silersen kayıtlarına bir daha ulaşamazsın." },
  { q: "Ücretli mi?", a: "Hayır. CV.AI bir ders projesidir ve yalnızca ücretsiz servisler kullanır." },
];

export function ScrollStory() {
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (prefersReducedMotion() || !root.current) return;
    let cleanup = () => {};
    let cancelled = false;

    void (async () => {
      const [{ gsap }, { ScrollTrigger }, { default: Lenis }] = await Promise.all([
        import("gsap"),
        import("gsap/ScrollTrigger"),
        import("lenis"),
      ]);
      if (cancelled || !root.current) return;
      gsap.registerPlugin(ScrollTrigger);

      const lenis = new Lenis({ anchors: true });
      lenis.on("scroll", ScrollTrigger.update);
      const tick = (time: number) => lenis.raf(time * 1000);
      gsap.ticker.add(tick);
      gsap.ticker.lagSmoothing(0);

      const context = gsap.context(() => {
        const steps = gsap.utils.toArray<HTMLElement>("[data-step]");
        const how = gsap.timeline({
          scrollTrigger: { trigger: "#nasil", start: "top top", end: "+=140%", pin: true, scrub: 0.6 },
        });
        how.fromTo("[data-progress]", { scaleX: 0 }, { scaleX: 1, ease: "none", duration: steps.length }, 0);
        steps.forEach((step, i) => {
          how.fromTo(step, { opacity: 0.2, y: 24 }, { opacity: 1, y: 0, duration: 0.6 }, i);
        });

        const agents = gsap.utils.toArray<HTMLElement>("[data-agent]");
        const team = gsap.timeline({
          scrollTrigger: { trigger: "#ajanlar", start: "top top", end: "+=180%", pin: true, scrub: 0.6 },
        });
        team.fromTo("[data-bus]", { scaleX: 0 }, { scaleX: 1, ease: "none", duration: 1 }, 0);
        agents.forEach((agent, i) => {
          const at = 0.6 + i * 0.4;
          team.fromTo(agent, { opacity: 0.25, y: 12 }, { opacity: 1, y: 0, duration: 0.4 }, at);
          team.fromTo(agent.querySelector("[data-glow]"), { opacity: 0 }, { opacity: 1, duration: 0.2 }, at + 0.2);
        });

        gsap.utils.toArray<HTMLElement>("[data-reveal]").forEach((item, i) => {
          gsap.fromTo(
            item,
            { opacity: 0, y: 24 },
            {
              opacity: 1,
              y: 0,
              duration: 0.5,
              delay: (i % 4) * 0.08,
              ease: "power3.out",
              scrollTrigger: { trigger: item, start: "top 85%", once: true },
            },
          );
        });
      }, root);

      cleanup = () => {
        context.revert();
        gsap.ticker.remove(tick);
        lenis.destroy();
      };
    })();

    return () => {
      cancelled = true;
      cleanup();
    };
  }, []);

  return (
    <div ref={root}>
      <section id="nasil" aria-labelledby="nasil-title" className="flex min-h-dvh flex-col justify-center px-4 py-20 sm:px-6">
        <div className="mx-auto w-full max-w-6xl">
          <p className="font-pixel text-lg text-primary">01</p>
          <h2 id="nasil-title" className="mt-2 text-4xl font-bold sm:text-6xl">Nasıl çalışır?</h2>
          <div aria-hidden className="mt-10 h-2 bg-primary-soft">
            <div data-progress className="h-full origin-left bg-primary" />
          </div>
          <ol className="mt-8 grid gap-6 md:grid-cols-3">
            {STEPS.map((step) => (
              <PixelCard as="li" key={step.n} data-step innerClassName="bg-paper p-6">
                <span className="font-pixel text-5xl text-primary">{step.n}</span>
                <h3 className="mt-3 text-2xl font-bold">{step.title}</h3>
                <p className="mt-3">{step.text}</p>
              </PixelCard>
            ))}
          </ol>
        </div>
      </section>

      <section id="ajanlar" aria-labelledby="ajanlar-title" className="scene-dark flex min-h-dvh flex-col justify-center px-4 py-20 sm:px-6">
        <div className="mx-auto w-full max-w-6xl">
          <p className="font-pixel text-lg text-primary-glow">02</p>
          <h2 id="ajanlar-title" className="mt-2 text-4xl font-bold sm:text-6xl">Ajanlarımız</h2>
          <p className="mt-4 max-w-2xl text-muted-dark">
            Tek bir sohbet botu değil, bir ekip. Orchestrator isteğini anlar, hangi ajanların hangi sırayla
            çalışacağını planlar; birbirine bağlı olmayanlar aynı anda çalışır.
          </p>
          <div className="mt-10 flex justify-center">
            <PixelCard frame="glow" innerClassName="bg-primary px-6 py-3 text-center">
              <span className="font-pixel text-2xl">Orchestrator</span>
              <span className="block text-sm">planlar, dağıtır, toplar</span>
            </PixelCard>
          </div>
          <div aria-hidden className="mx-auto h-6 w-[3px] bg-primary-glow" />
          <div aria-hidden className="h-[3px] bg-night-line">
            <div data-bus className="h-full origin-center bg-primary-glow" />
          </div>
          <ul className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
            {AGENTS.map((agent) => (
              <li key={agent.name} data-agent className="relative">
                <div data-glow aria-hidden className="px-clip absolute -inset-[3px] bg-primary-glow" />
                <PixelCard frame="night" className="relative h-full" innerClassName="bg-night-2 p-4">
                  <h3 className="text-xl font-bold">{agent.name}</h3>
                  <p className="mt-1 text-sm text-muted-dark">{agent.role}</p>
                  <p className="mt-3 flex flex-wrap gap-1.5">
                    {agent.uses.map((use) => (
                      <span key={use} className="border-2 border-primary-glow/60 px-1.5 font-pixel text-xs text-primary-glow">
                        {use}
                      </span>
                    ))}
                  </p>
                </PixelCard>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section id="gizlilik" aria-labelledby="gizlilik-title" className="px-4 py-24 sm:px-6">
        <div className="mx-auto max-w-6xl">
          <p className="font-pixel text-lg text-primary">03</p>
          <h2 id="gizlilik-title" className="mt-2 text-4xl font-bold sm:text-6xl">Verin sende</h2>
          <ul className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {PRIVACY.map((item) => (
              <PixelCard as="li" key={item.title} data-reveal innerClassName="bg-paper p-6">
                <PixelIcon name={item.icon} size={40} className="text-primary" />
                <h3 className="mt-4 text-2xl font-bold">{item.title}</h3>
                <p className="mt-2">{item.text}</p>
              </PixelCard>
            ))}
          </ul>
        </div>
      </section>

      <section id="sss" aria-labelledby="sss-title" className="px-4 pb-32 pt-8 sm:px-6">
        <div className="mx-auto max-w-3xl">
          <p className="font-pixel text-lg text-primary">04</p>
          <h2 id="sss-title" className="mt-2 text-4xl font-bold sm:text-6xl">Sık sorulanlar</h2>
          <div className="mt-10 space-y-4">
            {FAQ.map((item) => (
              <details key={item.q} data-reveal className={cn("group border-[3px] border-ink bg-paper")}>
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-5 font-pixel text-xl font-semibold [&::-webkit-details-marker]:hidden">
                  {item.q}
                  <PixelIcon name="play" size={18} className="shrink-0 transition-transform group-open:rotate-90" />
                </summary>
                <p className="border-t-[3px] border-ink p-5">{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
