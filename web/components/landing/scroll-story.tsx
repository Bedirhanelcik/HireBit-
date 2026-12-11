"use client";

/**
 * The sections under the hero. Smooth scrolling with Lenis; items reveal as
 * they come into view. Nothing is pinned: pinned sections made the page
 * catch and jump at their edges. Items start half visible so the text can
 * be read even before the reveal finishes. With reduced motion everything
 * is simply shown.
 */

import { useEffect, useRef } from "react";

import { LandingFilm } from "@/components/landing/landing-film";
import { TemplateShowcase } from "@/components/landing/template-showcase";
import { PixelCard } from "@/components/pixel/pixel-card";
import { PixelIcon } from "@/components/pixel/pixel-icon";
import { useT } from "@/lib/i18n/client";
import type { MessageKey } from "@/lib/i18n/messages";
import { prefersReducedMotion } from "@/lib/motion";

const STEPS = [1, 2, 3] as const;

const AGENTS: { name: string; role: MessageKey; uses: (string | MessageKey)[] }[] = [
  { name: "Resume", role: "agents.resume", uses: ["Gemini", "MCP"] },
  { name: "Job", role: "agents.job", uses: ["Gemini", "MCP"] },
  { name: "Matching", role: "agents.matching", uses: ["MCP", "ESCO API"] },
  { name: "Knowledge", role: "agents.knowledge", uses: ["RAG", "MCP"] },
  { name: "Interview", role: "agents.interview", uses: ["Gemini"] },
  { name: "Writer", role: "agents.writer", uses: ["Gemini", "agents.uses.memory"] },
  { name: "Critic", role: "agents.critic", uses: ["agents.uses.code", "Gemini"] },
  { name: "Advisor", role: "agents.advisor", uses: ["Gemini"] },
  { name: "Memory", role: "agents.memory", uses: ["Postgres", "pgvector"] },
];

const FAQ = [1, 2, 3, 4, 5, 6] as const;

function Eyebrow({ n, tone = "light" }: { n: string; tone?: "light" | "dark" }) {
  return <p className={tone === "dark" ? "font-pixel text-lg text-primary-glow" : "font-pixel text-lg text-primary"}>{n}</p>;
}

export function ScrollStory() {
  const t = useT();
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

      const lenis = new Lenis({ anchors: true, lerp: 0.12 });
      lenis.on("scroll", ScrollTrigger.update);
      const tick = (time: number) => lenis.raf(time * 1000);
      gsap.ticker.add(tick);

      const context = gsap.context(() => {
        // The progress bar follows the scroll through the steps; no pinning.
        gsap.fromTo(
          "[data-progress]",
          { scaleX: 0 },
          { scaleX: 1, ease: "none", scrollTrigger: { trigger: "#nasil", start: "top 70%", end: "bottom 60%", scrub: true } },
        );
        gsap.fromTo(
          "[data-bus]",
          { scaleX: 0 },
          { scaleX: 1, ease: "none", scrollTrigger: { trigger: "#ajanlar", start: "top 60%", end: "center 50%", scrub: true } },
        );
        gsap.utils.toArray<HTMLElement>("[data-reveal]").forEach((item) => {
          const group = item.parentElement ? Array.from(item.parentElement.children).indexOf(item) : 0;
          gsap.fromTo(
            item,
            { opacity: 0.45, y: 18 },
            {
              opacity: 1,
              y: 0,
              duration: 0.55,
              delay: (group % 5) * 0.07,
              ease: "power2.out",
              scrollTrigger: { trigger: item, start: "top 88%", once: true },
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
      <section id="nasil" aria-labelledby="nasil-title" className="px-4 py-24 sm:px-6">
        <div className="mx-auto w-full max-w-6xl">
          <Eyebrow n="01" />
          <h2 id="nasil-title" className="mt-2 text-4xl font-bold sm:text-6xl">
            {t("how.title")}
          </h2>
          <div aria-hidden className="mt-10 h-2 bg-primary-soft">
            <div data-progress className="h-full origin-left bg-primary" />
          </div>
          <ol className="mt-8 grid gap-6 md:grid-cols-3">
            {STEPS.map((n) => (
              <PixelCard as="li" key={n} data-reveal innerClassName="h-full bg-paper p-6">
                <span className="font-pixel text-5xl text-primary">{n}</span>
                <h3 className="mt-3 text-2xl font-bold">{t(`how.${n}.title`)}</h3>
                <p className="mt-3">{t(`how.${n}.text`)}</p>
              </PixelCard>
            ))}
          </ol>
        </div>
      </section>

      <section id="film" aria-labelledby="film-title" className="px-4 py-24 sm:px-6">
        <div className="mx-auto w-full max-w-6xl">
          <Eyebrow n="02" />
          <h2 id="film-title" className="mt-2 text-4xl font-bold sm:text-6xl">
            {t("film.title")}
          </h2>
          <p className="mt-4 max-w-2xl">{t("film.lead")}</p>
          <div className="mt-10">
            <LandingFilm />
          </div>
        </div>
      </section>

      <section id="ajanlar" aria-labelledby="ajanlar-title" className="scene-dark px-4 py-24 sm:px-6">
        <div className="mx-auto w-full max-w-6xl">
          <Eyebrow n="03" tone="dark" />
          <h2 id="ajanlar-title" className="mt-2 text-4xl font-bold sm:text-6xl">
            {t("agents.title")}
          </h2>
          <p className="mt-4 max-w-2xl text-muted-dark">{t("agents.lead")}</p>
          <div className="mt-10 flex justify-center">
            <PixelCard frame="glow" innerClassName="bg-primary px-6 py-3 text-center">
              <span className="font-pixel text-2xl">Orchestrator</span>
              <span className="block text-sm">{t("agents.orchestrator")}</span>
            </PixelCard>
          </div>
          <div aria-hidden className="mx-auto h-6 w-[3px] bg-primary-glow" />
          <div aria-hidden className="h-[3px] bg-night-line">
            <div data-bus className="h-full origin-center bg-primary-glow" />
          </div>
          <ul className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
            {AGENTS.map((agent) => (
              <li key={agent.name} data-reveal className="relative">
                <PixelCard frame="night" className="relative h-full" innerClassName="h-full bg-night-2 p-4">
                  <h3 className="text-xl font-bold">{agent.name}</h3>
                  <p className="mt-1 text-sm text-muted-dark">{t(agent.role)}</p>
                  <p className="mt-3 flex flex-wrap gap-1.5">
                    {agent.uses.map((use) => (
                      <span key={use} className="border-2 border-primary-glow/60 px-1.5 font-pixel text-xs text-primary-glow">
                        {use.includes(".") ? t(use as MessageKey) : use}
                      </span>
                    ))}
                  </p>
                </PixelCard>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section id="sablonlar" aria-labelledby="sablonlar-title" className="px-4 py-24 sm:px-6">
        <div className="mx-auto w-full max-w-6xl">
          <Eyebrow n="04" />
          <TemplateShowcase titleId="sablonlar-title" />
        </div>
      </section>

      <section id="sss" aria-labelledby="sss-title" className="px-4 pb-32 pt-8 sm:px-6">
        <div className="mx-auto max-w-3xl">
          <Eyebrow n="05" />
          <h2 id="sss-title" className="mt-2 text-4xl font-bold sm:text-6xl">
            {t("faq.title")}
          </h2>
          <div className="mt-10 space-y-4">
            {FAQ.map((n) => (
              <details key={n} data-reveal className="group border-[3px] border-ink bg-paper">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-5 font-pixel text-xl font-semibold [&::-webkit-details-marker]:hidden">
                  {t(`faq.${n}.q`)}
                  <PixelIcon name="play" size={18} className="shrink-0 transition-transform group-open:rotate-90" />
                </summary>
                <p className="border-t-[3px] border-ink p-5">{t(`faq.${n}.a`)}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
