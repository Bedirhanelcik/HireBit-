import type { Metadata } from "next";
import Link from "next/link";
import { FileText } from "lucide-react";

import { UploadPanel } from "@/components/resume/upload-panel";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { listResumes } from "@/lib/resume/queries";
import { scoreBand } from "@/lib/resume/score";

export const metadata: Metadata = {
  title: "Resume Studio",
  description: "Upload a resume and get a structured, factor-by-factor reading of it.",
};

export default async function StudioPage() {
  const resumes = await listResumes();

  return (
    <div className="mx-auto max-w-5xl px-5 py-12 sm:px-8 sm:py-16">
      <header className="flex flex-col gap-3">
        <p className="eyebrow">Resume Studio</p>
        <h1 className="display text-4xl text-fg sm:text-5xl">
          Upload a resume. See exactly how it reads.
        </h1>
        <p className="prose-measure text-sm leading-relaxed text-muted">
          The document is read server-side, parsed into structure, and scored from named factors.
          Every number on the result page comes with the measurement behind it.
        </p>
      </header>

      <div className="mt-12">
        <UploadPanel />
      </div>

      <section className="mt-16" aria-labelledby="resume-list-heading">
        <h2 id="resume-list-heading" className="eyebrow">
          Your resumes
        </h2>

        <div className="mt-6">
          {resumes.length === 0 ? (
            <EmptyState
              icon={<FileText className="h-6 w-6" />}
              title="No resumes yet"
              description="Upload a PDF or DOCX above. Each upload becomes a version you can compare against later ones."
            />
          ) : (
            <ul className="flex flex-col gap-px border border-line bg-line">
              {resumes.map((resume) => {
                const band = resume.latestScore !== null ? scoreBand(resume.latestScore) : null;

                return (
                  <li key={resume.id} className="bg-surface transition-colors hover:bg-surface-2">
                    <Link
                      href={`/studio/${resume.id}`}
                      className="flex flex-wrap items-center justify-between gap-4 p-5"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-fg">{resume.title}</p>
                        <p className="mt-1 text-xs text-faint">
                          {resume.versionCount} version{resume.versionCount === 1 ? "" : "s"}
                          {resume.sourceFileName ? ` · ${resume.sourceFileName}` : ""}
                        </p>
                      </div>

                      {resume.latestScore !== null && band ? (
                        <span className="flex items-baseline gap-2">
                          <span className="tnum text-2xl text-fg">{resume.latestScore}</span>
                          <Badge
                            tone={
                              band.tone === "positive"
                                ? "positive"
                                : band.tone === "caution"
                                  ? "caution"
                                  : "critical"
                            }
                          >
                            {band.label}
                          </Badge>
                        </span>
                      ) : (
                        // Never a zero or a placeholder number: "not analysed"
                        // is a different thing from "scored badly".
                        <Badge tone="neutral">Not analysed</Badge>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
