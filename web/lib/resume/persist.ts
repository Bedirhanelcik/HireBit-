/**
 * Persisting a resume analysis.
 *
 * Two clients are used deliberately, and the split IS the security model:
 *
 *   - the USER'S session client writes everything the user owns (resumes,
 *     versions, skills, analyses). RLS therefore applies to every one of those
 *     writes, so a bug here cannot write into somebody else's resume. Using
 *     the service role for convenience would silently disable the protection
 *     the RLS suite proves.
 *   - the SERVICE ROLE writes only `ai_runs` and `agent_steps`, because users
 *     deliberately have no insert privilege on those: a trace a user could
 *     author would not be evidence of anything.
 */

import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { resolveSkills, type ExtractedSkill, type TaxonomySkill } from "@/lib/resume/skills";
import { verifyScore } from "@/lib/resume/score";
import type { AgentStepPayload, ResumeAnalysisPayload } from "@/lib/ai/client";
import type { AiCapability } from "@/lib/db/types";

export interface PersistInput {
  userId: string;
  /** Existing resume to add a version to; omitted, a new resume is created. */
  resumeId?: string;
  title: string;
  sourceFileName: string | null;
  storagePath: string | null;
  analysis: ResumeAnalysisPayload;
}

export interface PersistResult {
  resumeId: string;
  versionId: string;
  analysisId: string;
  aiRunId: string;
  resolvedSkillCount: number;
  unresolvedSkills: string[];
}

export class PersistError extends Error {
  constructor(
    message: string,
    readonly step: string,
    readonly cause?: unknown,
  ) {
    super(message);
  }
}

/** Capabilities this operation actually used. Written to the run row as-is. */
const SELECTED: AiCapability[] = ["resume_analysis"];

/**
 * Every other capability, so the run records what was NOT used as explicitly as
 * what was. A rejection that is merely an absence cannot be shown to a user as
 * a decision.
 */
const REJECTED: AiCapability[] = [
  "job_analysis",
  "skill_matching",
  "rag_search",
  "document_search",
  "job_search",
  "company_analysis",
  "career_recommendation",
  "application_analysis",
  "resume_optimization",
  "competency_interview",
  "resume_creation",
];

export async function persistResumeAnalysis(input: PersistInput): Promise<PersistResult> {
  const { analysis } = input;

  if (!analysis.is_resume || !analysis.ats || !analysis.structured) {
    throw new PersistError("Nothing to persist: the document was not a resume.", "precondition");
  }

  // The invariant the product rests on, checked before anything is written.
  // A stored score that does not reconstruct from its stored factors would
  // make the whole explanation decorative, so this is a hard stop.
  if (!verifyScore(analysis.ats.score, analysis.ats.factors)) {
    throw new PersistError(
      "Refusing to store a score that does not reconstruct from its factors.",
      "score_verification",
    );
  }

  const supabase = await createClient();
  const admin = createAdminClient();

  // --- the AI run, first: the analysis row references it ------------------
  const totalDuration = analysis.steps.reduce((sum, s) => sum + (s.duration_ms ?? 0), 0);

  const { data: run, error: runError } = await admin
    .from("ai_runs")
    .insert({
      user_id: input.userId,
      request_type: "resume_analysis",
      intent: "analyze_resume",
      selected_capabilities: SELECTED,
      rejected_capabilities: REJECTED,
      routing_reason: "Direct resume analysis; no routing decision was required.",
      model: analysis.usage.models?.[0] ?? null,
      status: "succeeded",
      duration_ms: totalDuration,
      retrieval_count: 0,
      input_tokens: analysis.usage.input_tokens,
      output_tokens: analysis.usage.output_tokens,
      llm_call_count: analysis.usage.llm_call_count,
      finished_at: new Date().toISOString(),
    })
    .select("id")
    .single();

  if (runError || !run) {
    throw new PersistError("Could not record the AI run.", "ai_runs", runError);
  }

  await insertSteps(admin, run.id, analysis.steps);

  // --- the resume and its version, as the user --------------------------
  let resumeId = input.resumeId;

  if (!resumeId) {
    const { data: resume, error } = await supabase
      .from("resumes")
      .insert({
        user_id: input.userId,
        title: input.title,
        source_file_name: input.sourceFileName,
        storage_path: input.storagePath,
      })
      .select("id")
      .single();

    if (error || !resume) throw new PersistError("Could not create the resume.", "resumes", error);
    resumeId = resume.id;
  }

  // Versions are numbered per resume and immutable, so the next number is one
  // past the highest that exists rather than a count (a deleted version must
  // not cause a collision).
  const { data: latest } = await supabase
    .from("resume_versions")
    .select("version_no")
    .eq("resume_id", resumeId)
    .order("version_no", { ascending: false })
    .limit(1)
    .maybeSingle();

  const versionNo = (latest?.version_no ?? 0) + 1;

  const { data: version, error: versionError } = await supabase
    .from("resume_versions")
    .insert({
      resume_id: resumeId,
      version_no: versionNo,
      origin: "upload",
      label: versionNo === 1 ? "Original upload" : `Upload ${versionNo}`,
      extracted_text: analysis.extracted_text ?? "",
      structured: analysis.structured as never,
      page_count: analysis.page_count,
      word_count: analysis.word_count,
    })
    .select("id")
    .single();

  if (versionError || !version) {
    throw new PersistError("Could not store the resume version.", "resume_versions", versionError);
  }

  await supabase.from("resumes").update({ current_version_id: version.id }).eq("id", resumeId);

  // --- skills, resolved onto the taxonomy -------------------------------
  const extractedSkills = Array.isArray(
    (analysis.structured as { skills?: unknown }).skills,
  )
    ? ((analysis.structured as { skills: ExtractedSkill[] }).skills ?? [])
    : [];

  const { data: taxonomy } = await supabase.from("skills").select("id, slug, name, aliases");

  const { resolved, unresolved } = resolveSkills(
    extractedSkills,
    (taxonomy ?? []) as TaxonomySkill[],
  );

  if (resolved.length > 0) {
    const { error } = await supabase.from("resume_skills").insert(
      resolved.map((skill) => ({
        resume_version_id: version.id,
        skill_id: skill.skillId,
        evidence: skill.evidence,
      })),
    );
    // A failure here loses the structured skills but not the analysis, so it
    // is reported rather than fatal — the version and its score still stand.
    if (error) console.error("resume_skills insert failed", error);
  }

  // --- the analysis itself ----------------------------------------------
  const narrative = analysis.narrative;

  const { data: stored, error: analysisError } = await supabase
    .from("resume_analyses")
    .insert({
      resume_version_id: version.id,
      ats_score: analysis.ats.score,
      scoring_version: analysis.ats.scoring_version,
      factors: analysis.ats.factors as never,
      strengths: (narrative?.strengths ?? []) as never,
      weaknesses: (narrative?.weaknesses ?? []) as never,
      recommendations: (narrative?.recommendations ?? []) as never,
      // Terms the taxonomy did not recognise are genuinely missing keywords
      // too, so they join the model's list instead of being discarded.
      missing_keywords: [
        ...(narrative?.missing_keywords ?? []),
        ...unresolved,
      ] as never,
      ai_run_id: run.id,
    })
    .select("id")
    .single();

  if (analysisError || !stored) {
    throw new PersistError("Could not store the analysis.", "resume_analyses", analysisError);
  }

  return {
    resumeId,
    versionId: version.id,
    analysisId: stored.id,
    aiRunId: run.id,
    resolvedSkillCount: resolved.length,
    unresolvedSkills: unresolved,
  };
}

/** Known capability values, so a step from a newer service cannot break the insert. */
const CAPABILITY_VALUES = new Set<string>([...SELECTED, ...REJECTED]);

async function insertSteps(
  admin: ReturnType<typeof createAdminClient>,
  aiRunId: string,
  steps: AgentStepPayload[],
): Promise<void> {
  if (steps.length === 0) return;

  const rows = steps.map((step) => ({
    ai_run_id: aiRunId,
    seq: step.seq,
    agent: step.agent,
    action: step.action,
    // The database enum is closed; an unrecognised value would fail the whole
    // insert and lose the trace, so it degrades to null instead.
    capability: step.capability && CAPABILITY_VALUES.has(step.capability)
      ? (step.capability as AiCapability)
      : null,
    tool: step.tool,
    status: normalizeStepStatus(step.status),
    detail: step.detail,
    duration_ms: step.duration_ms,
  }));

  const { error } = await admin.from("agent_steps").insert(rows);
  // The trace is valuable but not worth failing a successful analysis over.
  if (error) console.error("agent_steps insert failed", error);
}

/** Maps a step status onto the `agent_step_status` enum. */
function normalizeStepStatus(status: string): "ok" | "empty" | "failed" | "skipped" {
  if (status === "ok" || status === "empty" || status === "failed" || status === "skipped") {
    return status;
  }
  return "ok";
}
