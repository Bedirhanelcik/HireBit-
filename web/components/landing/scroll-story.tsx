"use client";

/**
 * The sections under the hero. Smooth scrolling with Lenis. "How it works"
 * is a tall section with a sticky stage: as you scroll, the progress bar
 * fills and the three cards come out of the blur one by one, tied to the
 * scroll position. Sticky (not a GSAP pin) keeps the page from catching at
 * the edges. Other items reveal as they come into view. With reduced motion
 * everything is simply shown.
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

/** The team in the order a request travels through it. `ai` says whether a
 * language model runs inside the agent; the scores never come from one. */
const STAGES: { title: MessageKey; agents: { name: string; role: MessageKey; ai: boolean }[] }[] = [
  {
    title: "agents.stage.read",
    agents: [
      { name: "Resume", role: "agents.resume", ai: true },
      { name: "Job", role: "agents.job", ai: true },
    ],
  },
  {
    title: "agents.stage.measure",
    agents: [
      { name: "Matching", role: "agents.matching", ai: false },
      { name: "Knowledge", role: "agents.knowledge", ai: true },
    ],
  },
  {
    title: "agents.stage.write",
    agents: [
      { name: "Interview", role: "agents.interview", ai: true },
      { name: "Writer", role: "agents.writer", ai: true },
      { name: "Critic", role: "agents.critic", ai: true },
    ],
  },
  {
    title: "agents.stage.advise",
    agents: [{ name: "Advisor", role: "agents.advisor", ai: true }],
  },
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
    let media: { revert: () => void } | null = null;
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
        const mm = gsap.matchMedia();
        media = mm;
        mm.add("(min-width: 768px)", () => {
          const steps = gsap.utils.toArray<HTMLElement>("[data-step]");
          const how = gsap.timeline({
            scrollTrigger: { trigger: "#nasil", start: "top top", end: "bottom bottom", scrub: 0.6 },
          });
          how.fromTo("[data-progress]", { scaleX: 0 }, { scaleX: 1, ease: "none", duration: steps.length + 0.4 }, 0);
          steps.forEach((step, i) => {
            how.fromTo(
              step,
              { opacity: 0.15, filter: "blur(14px)", y: 48, scale: 0.94 },
              { opacity: 1, filter: "blur(0px)", y: 0, scale: 1, duration: 0.9, ease: "power2.out" },
              0.15 + i,
            );
          });
        });
        mm.add("(max-width: 767px)", () => {
          gsap.utils.toArray<HTMLElement>("[data-step]").forEach((step) => {
            gsap.fromTo(
              step,
              { opacity: 0.15, filter: "blur(10px)", y: 30 },
              {
                opacity: 1,
                filter: "blur(0px)",
                y: 0,
                ease: "power2.out",
                scrollTrigger: { trigger: step, start: "top 92%", end: "top 55%", scrub: 0.5 },
              },
            );
          });
        });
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

      // The film and the template rail change height after load; trigger
      // positions measured before that would never fire.
      const resize = new ResizeObserver(() => ScrollTrigger.refresh());
      resize.observe(root.current);

      cleanup = () => {
        resize.disconnect();
        media?.revert();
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
      <section id="nasil" aria-labelledby="nasil-title" className="relative px-4 py-24 sm:px-6 md:h-[280vh] md:py-0">
        <div className="md:sticky md:top-0 md:flex md:h-dvh md:items-center">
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
                <PixelCard as="li" key={n} data-step className="will-change-[filter,transform]" innerClassName="h-full bg-paper p-6">
                  <span className="font-pixel text-5xl text-primary">{n}</span>
                  <h3 className="mt-3 text-2xl font-bold">{t(`how.${n}.title`)}</h3>
                  <p className="mt-3">{t(`how.${n}.text`)}</p>
                </PixelCard>
              ))}
            </ol>
          </div>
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
          <ol className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {STAGES.map((stage, i) => (
              <li key={stage.title} data-reveal className="flex flex-col gap-3">
                <p className="flex items-center gap-2 font-pixel text-lg text-primary-glow">
                  <span className="grid size-7 place-items-center bg-primary text-paper">{i + 1}</span>
                  {t(stage.title)}
                </p>
                <ul className="flex flex-1 flex-col gap-3">
                  {stage.agents.map((agent) => (
                    <li key={agent.name}>
                      <PixelCard frame="night" innerClassName="bg-night-2 p-4">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-xl">{agent.name}</h3>
                          <span
                            className={
                              agent.ai
                                ? "border-2 border-primary-glow/60 px-1.5 font-pixel text-xs text-primary-glow"
                                : "border-2 border-score-high/70 px-1.5 font-pixel text-xs text-score-high"
                            }
                          >
                            {agent.ai ? "AI" : t("agents.uses.code")}
                          </span>
                        </div>
                        <p className="mt-1 text-sm text-muted-dark">{t(agent.role)}</p>
                      </PixelCard>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
          <div data-reveal className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-1 border-[3px] border-dashed border-night-line px-4 py-3 text-sm text-muted-dark">
            <span className="font-pixel text-lg text-primary-glow">Memory</span>
            <span>{t("agents.memory")}</span>
          </div>
          <p className="mt-4 text-sm text-muted-dark">{t("agents.note")}</p>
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
              <details key={n} className="group border-[3px] border-ink bg-paper">
                <summary className="flex list-none items-center justify-between gap-4 p-5 font-pixel text-xl font-semibold [&::-webkit-details-marker]:hidden">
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
