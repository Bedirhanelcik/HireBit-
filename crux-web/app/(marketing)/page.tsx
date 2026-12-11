import Link from "next/link";
import { ArrowRight, FileText, Search } from "lucide-react";

import { buttonClasses } from "@/components/ui/button";

/**
 * The landing page.
 *
 * Structural foundation: hero, the two pillars, and the honesty framing. The
 * heavy interactive sections — the before/after resume comparison, the live
 * capability-routing visual and the evidence section — are added in P7, once
 * the systems they depict actually exist. Nothing here animates a pipeline
 * that is not running.
 */
export default function HomePage() {
  return (
    <>
      <section className="relative overflow-hidden border-b border-line">
        <div aria-hidden="true" className="grid-texture" />

        <div className="relative mx-auto max-w-6xl px-5 pt-20 pb-20 sm:px-8 sm:pt-28 sm:pb-28">
          <p className="eyebrow rise">AI career intelligence</p>

          <h1
            className="display rise mt-6 max-w-4xl text-[2.9rem] text-fg sm:text-7xl lg:text-[5.25rem]"
            style={{ animationDelay: "70ms" }}
          >
            Know exactly where you stand against the role.
          </h1>

          <p
            className="rise mt-7 max-w-xl text-base leading-relaxed text-muted sm:text-lg"
            style={{ animationDelay: "150ms" }}
          >
            IntenCareer reads your resume and the job the way a reviewer does — requirement by
            requirement — then shows the factors behind every score instead of asking you to trust
            a number.
          </p>

          <div className="rise mt-10 flex flex-wrap gap-3" style={{ animationDelay: "230ms" }}>
            <Link href="/jobs" className={buttonClasses("primary", "lg")}>
              Find my next role
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link href="/studio" className={buttonClasses("secondary", "lg")}>
              Improve my resume
            </Link>
          </div>
        </div>
      </section>

      <section className="border-b border-line">
        <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 sm:py-24">
          <p className="eyebrow">Two pillars, one system</p>
          <h2 className="display mt-4 max-w-2xl text-3xl text-fg sm:text-5xl">
            One profile. Both directions.
          </h2>

          <div className="mt-14 grid gap-px border border-line bg-line lg:grid-cols-2">
            <article className="bg-surface p-7 sm:p-9">
              <Search className="h-5 w-5 text-accent" aria-hidden="true" />
              <h3 className="mt-5 text-lg font-medium text-fg">Job Intelligence</h3>
              <p className="mt-3 text-sm leading-relaxed text-muted">
                Browse roles, then compare your resume against one in detail: matched skills,
                partial matches, genuine gaps, and the weighting behind each. Save what fits, apply
                when it does, and track what happens next.
              </p>
              <Link
                href="/jobs"
                className="mono-label mt-7 inline-flex items-center gap-2 text-accent transition-opacity hover:opacity-80"
              >
                Browse roles
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </article>

            <article className="bg-surface p-7 sm:p-9">
              <FileText className="h-5 w-5 text-accent" aria-hidden="true" />
              <h3 className="mt-5 text-lg font-medium text-fg">Resume Studio</h3>
              <p className="mt-3 text-sm leading-relaxed text-muted">
                Upload a PDF or DOCX and get a structured read of it: skills with the evidence
                behind them, an ATS-oriented score broken into named factors, and an optimised
                version you can compare side by side with the original.
              </p>
              <Link
                href="/studio"
                className="mono-label mt-7 inline-flex items-center gap-2 text-accent transition-opacity hover:opacity-80"
              >
                Open the studio
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </article>
          </div>
        </div>
      </section>

      <section>
        <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 sm:py-24">
          <div className="grid gap-12 lg:grid-cols-[1fr_1.1fr] lg:gap-20">
            <div>
              <p className="eyebrow">Why not just ask a chatbot</p>
              <h2 className="display mt-4 text-3xl text-fg sm:text-4xl">
                A language model can write a resume. The system around it is what makes the advice
                checkable.
              </h2>
            </div>

            <div className="flex flex-col gap-6">
              <p className="text-sm leading-relaxed text-muted">
                Ask a general chatbot about a job and it produces fluent text from one prompt. It
                has no record of your resume, no structured reading of the posting, and no way to
                show why it said what it said.
              </p>
              <p className="text-sm leading-relaxed text-muted">
                IntenCareer routes each request to the capabilities it actually needs, runs them as
                separate agents with typed inputs and outputs, computes scores from stored factors,
                and cites the documents behind any knowledge answer. Every claim on screen is a
                read of something the system recorded.
              </p>
              <Link
                href="/how-it-works"
                className="mono-label inline-flex items-center gap-2 text-accent transition-opacity hover:opacity-80"
              >
                See how it works
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
