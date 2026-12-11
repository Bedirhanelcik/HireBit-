"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { FileText, Upload } from "lucide-react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ACCEPT_ATTRIBUTE, MAX_UPLOAD_BYTES, validateUpload } from "@/lib/resume/upload";
import { cn } from "@/lib/utils";

/**
 * Resume upload.
 *
 * Deliberately NOT a fake progress sequence. The request is one round trip
 * covering extraction, classification, parsing, scoring and explanation, and
 * the client cannot observe those boundaries — so it says what is happening
 * ("analysing…") and how long that typically takes, rather than animating
 * stage names it has no knowledge of. The real per-step timings are recorded
 * server-side and shown on the result page afterwards.
 */
export function UploadPanel({ className }: { className?: string }) {
  const router = useRouter();
  const inputRef = React.useRef<HTMLInputElement>(null);

  const [file, setFile] = React.useState<File | null>(null);
  const [dragging, setDragging] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [hint, setHint] = React.useState<string | null>(null);

  function choose(selected: File | null) {
    setError(null);
    setHint(null);

    if (!selected) {
      setFile(null);
      return;
    }

    // Validated with the same function the server uses, so the browser and the
    // server cannot disagree about what is acceptable.
    const validation = validateUpload({ name: selected.name, size: selected.size });
    if (!validation.ok) {
      setFile(null);
      setError(validation.message);
      return;
    }

    setFile(selected);
  }

  async function submit() {
    if (!file || busy) return;

    setBusy(true);
    setError(null);
    setHint("Reading the document and analysing it. This usually takes 20 to 40 seconds.");

    try {
      const body = new FormData();
      body.append("file", file);

      const response = await fetch("/api/resume/upload", { method: "POST", body });
      const payload = (await response.json().catch(() => null)) as
        | { ok: true; resumeId: string }
        | { ok: false; message?: string; code?: string; retryAfterSeconds?: number }
        | null;

      if (!payload) {
        setError("The server returned an unexpected response. Try again.");
        return;
      }

      if (!payload.ok) {
        let message = payload.message ?? "The analysis could not be completed.";
        if (payload.code === "quota_exhausted" && payload.retryAfterSeconds) {
          message += ` Try again in about ${payload.retryAfterSeconds} seconds.`;
        }
        setError(message);
        return;
      }

      // refresh() first so the list behind the navigation is current.
      router.refresh();
      router.push(`/studio/${payload.resumeId}`);
    } catch {
      setError("The upload could not be sent. Check your connection and try again.");
    } finally {
      setBusy(false);
      setHint(null);
    }
  }

  return (
    <div className={cn("flex flex-col gap-4", className)}>
      <div
        // A real drop target, plus a real button. The div is presentational:
        // the input below is what keyboard and screen-reader users operate.
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          choose(event.dataTransfer.files?.[0] ?? null);
        }}
        data-active={dragging}
        className={cn(
          "flex flex-col items-center gap-4 border border-dashed p-8 text-center transition-colors sm:p-12",
          dragging ? "border-accent bg-accent-soft" : "border-line-strong bg-surface",
        )}
      >
        <FileText className="h-6 w-6 text-faint" aria-hidden="true" />

        <div>
          <p className="text-sm font-medium text-fg">
            {file ? file.name : "Drop a resume here, or choose a file"}
          </p>
          <p className="mt-1.5 text-xs text-faint">
            PDF or DOCX, up to {MAX_UPLOAD_BYTES / 1_048_576} MB.
          </p>
        </div>

        <label className="sr-only" htmlFor="resume-file">
          Resume file
        </label>
        <input
          ref={inputRef}
          id="resume-file"
          type="file"
          accept={ACCEPT_ATTRIBUTE}
          disabled={busy}
          onChange={(event) => choose(event.target.files?.[0] ?? null)}
          className={cn(
            "block w-full max-w-xs text-xs text-muted",
            "file:mr-3 file:border file:border-line-field file:bg-surface-2 file:px-3 file:py-2",
            "file:text-xs file:text-fg hover:file:border-accent",
          )}
        />
      </div>

      {error ? <Alert tone="critical">{error}</Alert> : null}
      {hint && busy ? <Alert tone="info">{hint}</Alert> : null}

      <div className="flex items-center gap-3">
        <Button onClick={submit} disabled={!file || busy} loading={busy} size="lg">
          <Upload className="h-4 w-4" aria-hidden="true" />
          {busy ? "Analysing" : "Upload and analyse"}
        </Button>

        {file && !busy ? (
          <Button
            variant="ghost"
            onClick={() => {
              choose(null);
              if (inputRef.current) inputRef.current.value = "";
            }}
          >
            Clear
          </Button>
        ) : null}
      </div>

      {/* Announced to assistive technology while the request is in flight. */}
      <p aria-live="polite" className="sr-only">
        {busy ? "Analysing your resume." : ""}
      </p>
    </div>
  );
}
