/**
 * Server-side reads for Resume Studio.
 *
 * Every query goes through the user's session client, so RLS decides what
 * comes back. There is no `.eq("user_id", me)` filter anywhere below, and that
 * absence is deliberate: authorisation lives in the database, so forgetting a
 * filter cannot leak a row. The RLS suite proves that holds.
 */

import { createClient } from "@/lib/supabase/server";
import type { AtsFactor } from "@/lib/ai/client";

export interface ResumeListItem {
  id: string;
  title: string;
  sourceFileName: string | null;
  createdAt: string;
  updatedAt: string;
  versionCount: number;
  latestScore: number | null;
}

/** The stored factor shape, identical to what the AI service returns. */
export type ResumeFactor = AtsFactor;

export interface ResumeAnalysisView {
  id: string;
  atsScore: number;
  scoringVersion: string;
  factors: ResumeFactor[];
  strengths: string[];
  weaknesses: string[];
  recommendations: string[];
  missingKeywords: string[];
  createdAt: string;
  aiRunId: string | null;
}

export interface ResumeSkillView {
  skillId: string;
  name: string;
  category: string | null;
  evidence: string | null;
}

export interface ResumeVersionView {
  id: string;
  versionNo: number;
  label: string | null;
  origin: string;
  wordCount: number | null;
  pageCount: number | null;
  createdAt: string;
  analysis: ResumeAnalysisView | null;
  skills: ResumeSkillView[];
}

export interface ResumeDetailView {
  id: string;
  title: string;
  sourceFileName: string | null;
  currentVersionId: string | null;
  versions: ResumeVersionView[];
}

export interface TraceStepView {
  seq: number;
  agent: string;
  action: string;
  status: string;
  capability: string | null;
  detail: string | null;
  durationMs: number | null;
}

export interface AiRunView {
  id: string;
  requestType: string;
  intent: string | null;
  selectedCapabilities: string[];
  rejectedCapabilities: string[];
  routingReason: string | null;
  model: string | null;
  status: string;
  durationMs: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
  llmCallCount: number;
  createdAt: string;
  steps: TraceStepView[];
}

/** Narrows an unknown JSONB column to a string array without throwing. */
function stringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is string => typeof v === "string");
}

/** Narrows the stored factor array, dropping anything malformed. */
function factorArray(value: unknown): ResumeFactor[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    if (!entry || typeof entry !== "object") return [];
    const f = entry as Record<string, unknown>;
    if (typeof f.key !== "string" || typeof f.weighted_points !== "number") return [];
    return [
      {
        key: f.key,
        label: typeof f.label === "string" ? f.label : f.key,
        weight: typeof f.weight === "number" ? f.weight : 0,
        raw_score: typeof f.raw_score === "number" ? f.raw_score : 0,
        weighted_points: f.weighted_points,
        detail: typeof f.detail === "string" ? f.detail : "",
      },
    ];
  });
}

export async function listResumes(): Promise<ResumeListItem[]> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("resumes")
    .select(
      // The FK is named explicitly. `resumes` and `resume_versions` are joined
      // by TWO foreign keys -- resume_versions.resume_id and the reverse
      // resumes.current_version_id -- so an unqualified embed is ambiguous and
      // PostgREST refuses it with PGRST201 rather than guessing.
      `id, title, source_file_name, created_at, updated_at,
       resume_versions!resume_versions_resume_id_fkey (
         id, version_no, resume_analyses ( ats_score, created_at )
       )`,
    )
    .eq("is_archived", false)
    .order("updated_at", { ascending: false });

  if (error || !data) return [];

  return data.map((row) => {
    const versions = (row.resume_versions ?? []) as {
      id: string;
      version_no: number;
      resume_analyses: { ats_score: number; created_at: string }[] | null;
    }[];

    const analyses = versions
      .flatMap((v) => v.resume_analyses ?? [])
      .sort((a, b) => b.created_at.localeCompare(a.created_at));

    return {
      id: row.id,
      title: row.title,
      sourceFileName: row.source_file_name,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      versionCount: versions.length,
      latestScore: analyses[0]?.ats_score ?? null,
    };
  });
}

export async function getResumeDetail(resumeId: string): Promise<ResumeDetailView | null> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("resumes")
    .select(
      // See listResumes: the FK must be named, or the two relationships
      // between these tables make the embed ambiguous.
      `id, title, source_file_name, current_version_id,
       resume_versions!resume_versions_resume_id_fkey (
         id, version_no, label, origin, word_count, page_count, created_at,
         resume_analyses (
           id, ats_score, scoring_version, factors, strengths, weaknesses,
           recommendations, missing_keywords, created_at, ai_run_id
         ),
         resume_skills ( skill_id, evidence, skills ( name, category ) )
       )`,
    )
    .eq("id", resumeId)
    .maybeSingle();

  // A missing row and a row RLS refused are indistinguishable here, which is
  // the correct behaviour: the caller shows "not found" either way rather than
  // confirming that somebody else's resume exists.
  if (error || !data) return null;

  const versions = ((data.resume_versions ?? []) as Record<string, unknown>[])
    .map((raw): ResumeVersionView => {
      const analyses = (raw.resume_analyses ?? []) as Record<string, unknown>[];
      // Most recent analysis for this version; a version can be analysed more
      // than once (generally, then against a specific job).
      const latest = [...analyses].sort((a, b) =>
        String(b.created_at).localeCompare(String(a.created_at)),
      )[0];

      const skills = ((raw.resume_skills ?? []) as Record<string, unknown>[]).map((s) => {
        const skill = (s.skills ?? {}) as { name?: string; category?: string | null };
        return {
          skillId: String(s.skill_id),
          name: skill.name ?? "Unknown skill",
          category: skill.category ?? null,
          evidence: (s.evidence as string | null) ?? null,
        };
      });

      return {
        id: String(raw.id),
        versionNo: Number(raw.version_no),
        label: (raw.label as string | null) ?? null,
        origin: String(raw.origin),
        wordCount: (raw.word_count as number | null) ?? null,
        pageCount: (raw.page_count as number | null) ?? null,
        createdAt: String(raw.created_at),
        analysis: latest
          ? {
              id: String(latest.id),
              atsScore: Number(latest.ats_score),
              scoringVersion: String(latest.scoring_version),
              factors: factorArray(latest.factors),
              strengths: stringArray(latest.strengths),
              weaknesses: stringArray(latest.weaknesses),
              recommendations: stringArray(latest.recommendations),
              missingKeywords: stringArray(latest.missing_keywords),
              createdAt: String(latest.created_at),
              aiRunId: (latest.ai_run_id as string | null) ?? null,
            }
          : null,
        skills: skills.sort((a, b) => a.name.localeCompare(b.name)),
      };
    })
    .sort((a, b) => b.versionNo - a.versionNo);

  return {
    id: data.id,
    title: data.title,
    sourceFileName: data.source_file_name,
    currentVersionId: data.current_version_id,
    versions,
  };
}

/**
 * The run behind an analysis, with its steps.
 *
 * This is what the trace panel renders. It is a read of recorded rows, so the
 * panel cannot show a step that did not execute — and when a run failed, the
 * failure is what gets rendered.
 */
export async function getAiRun(aiRunId: string): Promise<AiRunView | null> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("ai_runs")
    .select(
      `id, request_type, intent, selected_capabilities, rejected_capabilities,
       routing_reason, model, status, duration_ms, input_tokens, output_tokens,
       llm_call_count, created_at,
       agent_steps ( seq, agent, action, status, capability, detail, duration_ms )`,
    )
    .eq("id", aiRunId)
    .maybeSingle();

  if (error || !data) return null;

  const steps = ((data.agent_steps ?? []) as Record<string, unknown>[])
    .map((s) => ({
      seq: Number(s.seq),
      agent: String(s.agent),
      action: String(s.action),
      status: String(s.status),
      capability: (s.capability as string | null) ?? null,
      detail: (s.detail as string | null) ?? null,
      durationMs: (s.duration_ms as number | null) ?? null,
    }))
    .sort((a, b) => a.seq - b.seq);

  return {
    id: data.id,
    requestType: data.request_type,
    intent: data.intent,
    selectedCapabilities: data.selected_capabilities ?? [],
    rejectedCapabilities: data.rejected_capabilities ?? [],
    routingReason: data.routing_reason,
    model: data.model,
    status: data.status,
    durationMs: data.duration_ms,
    inputTokens: data.input_tokens,
    outputTokens: data.output_tokens,
    llmCallCount: data.llm_call_count,
    createdAt: data.created_at,
    steps,
  };
}
