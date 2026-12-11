/**
 * Database contract.
 *
 * `Database` and the row/insert helpers come from `generated.ts`, produced by
 * `supabase gen types typescript --db-url …` against the LIVE schema. Regenerate
 * with `npm run db:types` after any migration.
 *
 * This replaced a hand-written version, and the reason is worth recording: the
 * hand-written `Insert` shapes did not satisfy postgrest-js's `GenericTable`
 * constraint, so every `.insert()` silently resolved to `never` and the only
 * symptom was a wall of "property does not exist on type never". Generated
 * types also cannot drift from the schema, which is what the hand-written
 * version needed a bespoke test to approximate.
 *
 * Only convenience aliases live here — nothing that restates the schema.
 */

import type { Database, Tables, TablesInsert } from "@/lib/db/generated";
import { Constants } from "@/lib/db/generated";

export type { Database, Json } from "@/lib/db/generated";
export { Constants } from "@/lib/db/generated";

type Enums = Database["public"]["Enums"];

export type UserRole = Enums["user_role"];
export type EmploymentType = Enums["employment_type"];
export type WorkMode = Enums["work_mode"];
export type SeniorityLevel = Enums["seniority_level"];
export type JobStatus = Enums["job_status"];
export type SkillRequirement = Enums["skill_requirement"];
export type Proficiency = Enums["proficiency"];
export type ApplicationStatus = Enums["application_status"];
export type DocumentKind = Enums["document_kind"];
export type CompanyMemberRole = Enums["company_member_role"];
export type AiRunStatus = Enums["ai_run_status"];
export type AgentStepStatus = Enums["agent_step_status"];
export type ConversationScope = Enums["conversation_scope"];
export type ResumeVersionOrigin = Enums["resume_version_origin"];
export type MessageRole = Enums["message_role"];
export type AiCapability = Enums["ai_capability"];

/**
 * The capability registry, as the database defines it.
 *
 * Read from the generated `Constants` rather than retyped, so this list cannot
 * disagree with the `ai_capability` enum. The Python service asserts the same
 * correspondence from its own side.
 */
export const AI_CAPABILITIES: readonly AiCapability[] =
  Constants.public.Enums.ai_capability;

export const APPLICATION_STATUSES: readonly ApplicationStatus[] =
  Constants.public.Enums.application_status;

// Row and insert aliases for the tables the application touches most.
export type ProfileRow = Tables<"profiles">;
export type CompanyRow = Tables<"companies">;
export type JobRow = Tables<"jobs">;
export type SkillRow = Tables<"skills">;
export type ResumeRow = Tables<"resumes">;
export type ResumeVersionRow = Tables<"resume_versions">;
export type ResumeAnalysisRow = Tables<"resume_analyses">;
export type MatchAnalysisRow = Tables<"match_analyses">;
export type ApplicationRow = Tables<"applications">;
export type AiRunRow = Tables<"ai_runs">;
export type AgentStepRow = Tables<"agent_steps">;
export type ConversationRow = Tables<"conversations">;
export type MessageRow = Tables<"messages">;

export type ResumeInsert = TablesInsert<"resumes">;
export type ResumeVersionInsert = TablesInsert<"resume_versions">;
export type ResumeAnalysisInsert = TablesInsert<"resume_analyses">;
export type AiRunInsert = TablesInsert<"ai_runs">;
export type AgentStepInsert = TablesInsert<"agent_steps">;
