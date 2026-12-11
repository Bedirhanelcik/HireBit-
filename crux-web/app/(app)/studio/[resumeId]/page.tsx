import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { AgentTrace } from "@/components/resume/agent-trace";
import { ScoreBreakdown } from "@/components/resume/score-breakdown";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";
import { getAiRun, getResumeDetail } from "@/lib/resume/queries";

export const metadata: Metadata = { title: "Resume analysis", robots: { index: false } };

export default async function ResumeDetailPage({
  params,
}: {
  params: Promise<{ resumeId: string }>;
}) {
  const { resumeId } = await params;
  const resume = await getResumeDetail(resumeId);

  // A resume that does not exist and one RLS refused are the same 404 here, on
  // purpose: distinguishing them would confirm that someone else's resume
  // exists at that id.
  if (!resume) notFound();

  const current =
    resume.versions.find((v) => v.id === resume.currentVersionId) ?? resume.versions[0] ?? null;

  const run = current?.analysis?.aiRunId ? await getAiRun(current.analysis.aiRunId) : null;

  return (
    <div className="mx-auto max-w-5xl px-5 py-12 sm:px-8 sm:py-16">
      <Link
        href="/studio"
        className="mono-label inline-flex items-center gap-2 text-muted transition-colors hover:text-fg"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        Resume Studio
      </Link>

      <header className="mt-6 flex flex-col gap-3">
        <h1 className="display text-4xl text-fg sm:text-5xl">{resume.title}</h1>
        <p className="text-xs text-faint">
          {resume.sourceFileName ? `${resume.sourceFileName} · ` : ""}
          {resume.versions.length} version{resume.versions.length === 1 ? "" : "s"}
          {current?.wordCount ? ` · ${current.wordCount.toLocaleString()} words` : ""}
          {current?.pageCount ? ` · ${current.pageCount} page${current.pageCount === 1 ? "" : "s"}` : ""}
        </p>
      </header>

      {!current ? (
        <Alert tone="caution" className="mt-10">
          This resume has no versions yet.
        </Alert>
      ) : !current.analysis ? (
        <Alert tone="caution" className="mt-10" title="Not analysed yet">
          The document was stored but no analysis is recorded against it. Upload it again to
          analyse it.
        </Alert>
      ) : (
        <div className="mt-12 flex flex-col gap-16">
          <ScoreBreakdown
            score={current.analysis.atsScore}
            scoringVersion={current.analysis.scoringVersion}
            factors={current.analysis.factors}
          />

          <div className="grid gap-12 lg:grid-cols-2">
            <FindingList
              heading="Strengths"
              items={current.analysis.strengths}
              empty="No strengths were recorded for this version."
            />
            <FindingList
              heading="Weaknesses"
              items={current.analysis.weaknesses}
              empty="No weaknesses were recorded for this version."
            />
          </div>

          <FindingList
            heading="Recommendations"
            items={current.analysis.recommendations}
            empty="No recommendations were recorded for this version."
          />

          <section aria-labelledby="skills-heading">
            <h2 id="skills-heading" className="eyebrow">
              Skills found, with their evidence
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-faint">
              Each skill is matched to the shared taxonomy, so it can be compared against a role&apos;s
              requirements. Evidence is the phrase in your resume it was drawn from.
            </p>

            {current.skills.length === 0 ? (
              <p className="mt-6 text-sm text-muted">
                No skills were resolved to the taxonomy for this version.
              </p>
            ) : (
              <ul className="mt-6 flex flex-col gap-px border border-line bg-line">
                {current.skills.map((skill) => (
                  <li key={skill.skillId} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 bg-surface p-4">
                    <span className="text-sm font-medium text-fg">{skill.name}</span>
                    {skill.category ? (
                      <Badge tone="neutral">{skill.category}</Badge>
                    ) : null}
                    {skill.evidence ? (
                      <span className="w-full text-xs leading-relaxed text-muted">
                        &ldquo;{skill.evidence}&rdquo;
                      </span>
                    ) : (
                      // The distinction matters: a listed-but-unevidenced skill
                      // is measured differently, and saying so is more useful
                      // than leaving the row looking identical.
                      <span className="w-full text-xs text-faint">
                        Listed, but no supporting phrase was found in the body.
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {current.analysis.missingKeywords.length > 0 ? (
            <section aria-labelledby="missing-heading">
              <h2 id="missing-heading" className="eyebrow">
                Terms a reader might expect
              </h2>
              <ul className="mt-5 flex flex-wrap gap-2">
                {current.analysis.missingKeywords.map((keyword) => (
                  <li key={keyword}>
                    <Badge tone="caution">{keyword}</Badge>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {run ? <AgentTrace run={run} /> : null}

          {resume.versions.length > 1 ? (
            <section aria-labelledby="versions-heading">
              <h2 id="versions-heading" className="eyebrow">
                Versions
              </h2>
              <ul className="mt-5 flex flex-col gap-px border border-line bg-line">
                {resume.versions.map((version) => (
                  <li
                    key={version.id}
                    className="flex flex-wrap items-baseline justify-between gap-3 bg-surface p-4"
                  >
                    <span className="text-sm text-fg">
                      v{version.versionNo}
                      {version.label ? ` · ${version.label}` : ""}
                    </span>
                    <span className="tnum text-xs text-faint">
                      {version.analysis ? `${version.analysis.atsScore}/100` : "not analysed"}
                      {version.id === current.id ? " · current" : ""}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      )}
    </div>
  );
}

function FindingList({
  heading,
  items,
  empty,
}: {
  heading: string;
  items: string[];
  empty: string;
}) {
  return (
    <section>
      <h2 className="eyebrow">{heading}</h2>
      {items.length === 0 ? (
        <p className="mt-4 text-sm text-muted">{empty}</p>
      ) : (
        <ul className="mt-4 flex flex-col gap-3">
          {items.map((item, index) => (
            <li key={index} className="flex gap-3 text-sm leading-relaxed text-muted">
              <span aria-hidden="true" className="mt-2 h-1 w-1 shrink-0 rounded-full bg-accent" />
              {item}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
