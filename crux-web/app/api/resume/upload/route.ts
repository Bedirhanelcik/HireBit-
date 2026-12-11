import { NextResponse, type NextRequest } from "next/server";

import { analyzeResume } from "@/lib/ai/client";
import { persistResumeAnalysis, PersistError } from "@/lib/resume/persist";
import { buildStoragePath, validateUpload } from "@/lib/resume/upload";
import { createClient, getCurrentUser } from "@/lib/supabase/server";

/**
 * Resume upload: the real chain, end to end.
 *
 *   validate -> store the file -> extract -> classify -> parse -> score
 *            -> explain -> persist (version, skills, analysis, run, steps)
 *
 * Every step is a real operation whose result is returned or stored. There is
 * no stage that exists only to be displayed.
 *
 * Order matters in one specific way: the file is stored BEFORE analysis. If
 * analysis fails (quota, timeout), the upload is still on disk and the user can
 * retry the analysis without re-uploading. The reverse order would discard a
 * perfectly good file because a model was briefly unavailable.
 */
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    // The proxy already gates /studio, but this endpoint is callable directly.
    return NextResponse.json(
      { ok: false, code: "unauthorized", message: "Sign in to upload a resume." },
      { status: 401 },
    );
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json(
      { ok: false, code: "invalid_request", message: "That upload could not be read." },
      { status: 400 },
    );
  }

  const file = form.get("file");
  const candidate = file instanceof File ? file : null;

  const validation = validateUpload(candidate ? { name: candidate.name, size: candidate.size } : null);
  if (!validation.ok) {
    return NextResponse.json(
      { ok: false, code: validation.code, message: validation.message },
      { status: validation.code === "file_too_large" ? 413 : 400 },
    );
  }

  const uploaded = candidate as File;
  const bytes = new Uint8Array(await uploaded.arrayBuffer());

  // Guard against a size that only becomes apparent after reading: a browser
  // can report one thing in the form and send another.
  const revalidated = validateUpload({ name: uploaded.name, size: bytes.byteLength });
  if (!revalidated.ok) {
    return NextResponse.json(
      { ok: false, code: revalidated.code, message: revalidated.message },
      { status: 413 },
    );
  }

  const supabase = await createClient();
  const storagePath = buildStoragePath(user.id, uploaded.name);

  // Stored as the user, so the storage policy (first path segment must be the
  // caller's uid) is what authorises this rather than a trusted server claim.
  const { error: uploadError } = await supabase.storage
    .from("resumes")
    .upload(storagePath, bytes, {
      contentType: uploaded.type || undefined,
      upsert: false,
    });

  if (uploadError) {
    console.error("resume storage upload failed", uploadError);
    return NextResponse.json(
      {
        ok: false,
        code: "storage_failed",
        message: "The file could not be stored. Try again in a moment.",
      },
      { status: 502 },
    );
  }

  const analysis = await analyzeResume({
    filename: uploaded.name,
    contentBase64: Buffer.from(bytes).toString("base64"),
  });

  if (!analysis.ok) {
    // The file stays stored: the user can retry analysis without re-uploading.
    return NextResponse.json(
      {
        ok: false,
        code: analysis.code,
        message: analysis.message,
        documentCode: analysis.documentCode,
        retryAfterSeconds: analysis.retryAfterSeconds,
        storagePath,
      },
      { status: analysis.code === "quota_exhausted" ? 429 : 502 },
    );
  }

  if (!analysis.is_resume) {
    // Not an error. The document was read and judged, and the reason is shown.
    return NextResponse.json(
      {
        ok: false,
        code: "not_a_resume",
        message:
          analysis.reason ||
          "That document does not look like a resume, so it was not analysed.",
        detectedKind: analysis.detected_kind,
      },
      { status: 422 },
    );
  }

  try {
    const result = await persistResumeAnalysis({
      userId: user.id,
      title: deriveTitle(uploaded.name),
      sourceFileName: uploaded.name,
      storagePath,
      analysis,
    });

    return NextResponse.json({
      ok: true,
      resumeId: result.resumeId,
      versionId: result.versionId,
      analysisId: result.analysisId,
      score: analysis.ats?.score ?? null,
      resolvedSkillCount: result.resolvedSkillCount,
      unresolvedSkills: result.unresolvedSkills,
    });
  } catch (error) {
    const step = error instanceof PersistError ? error.step : "unknown";
    console.error("resume persistence failed", { step, error });

    // `score_verification` is deliberately distinguished: it means the analysis
    // came back internally inconsistent, which is a defect rather than a
    // transient failure, and storing it anyway would corrupt the one invariant
    // the product's credibility rests on.
    return NextResponse.json(
      {
        ok: false,
        code: step === "score_verification" ? "inconsistent_analysis" : "persistence_failed",
        message:
          step === "score_verification"
            ? "The analysis came back internally inconsistent and was not saved."
            : "The analysis ran but could not be saved. Try again.",
      },
      { status: 500 },
    );
  }
}

/** "deniz-kaya-cv-2024.pdf" -> "Deniz kaya cv 2024" */
function deriveTitle(fileName: string): string {
  const base = fileName.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();
  if (!base) return "My resume";
  const titled = base.charAt(0).toUpperCase() + base.slice(1);
  return titled.slice(0, 120);
}
