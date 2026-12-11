-- ============================================================================
-- 0001_foundation
--
-- Extensions, enums and shared helpers. Nothing in this file owns data; it
-- establishes the vocabulary every later migration depends on.
-- ============================================================================

create extension if not exists "pgcrypto"      with schema extensions;  -- gen_random_uuid
create extension if not exists "vector"        with schema extensions;  -- pgvector
create extension if not exists "pg_trgm"       with schema extensions;  -- fuzzy skill alias lookup
create extension if not exists "unaccent"      with schema extensions;  -- diacritic-insensitive search

-- ----------------------------------------------------------------------------
-- Enums
--
-- Enums rather than text + CHECK: an invalid value becomes impossible to
-- write rather than merely discouraged, and the type shows up in the generated
-- TypeScript as a union instead of `string`.
-- ----------------------------------------------------------------------------

create type public.user_role as enum ('candidate', 'employer');

create type public.employment_type as enum (
  'full_time', 'part_time', 'contract', 'internship', 'temporary'
);

create type public.work_mode as enum ('onsite', 'hybrid', 'remote');

create type public.seniority_level as enum (
  'intern', 'junior', 'mid', 'senior', 'lead', 'principal', 'director'
);

create type public.job_status as enum ('draft', 'published', 'closed');

create type public.skill_requirement as enum ('required', 'preferred');

create type public.proficiency as enum ('exposure', 'working', 'proficient', 'expert');

-- Deliberately richer than the old product's single 'Applied' string: every
-- value here is reachable through a real transition in the employer UI.
create type public.application_status as enum (
  'applied', 'reviewing', 'shortlisted', 'interview', 'offer', 'rejected', 'withdrawn'
);

create type public.document_kind as enum (
  'knowledge',        -- curated career/ATS knowledge, visible to everyone
  'user_upload',      -- a document the user added to their own knowledge space
  'resume_source'     -- the extracted text behind a resume version
);

create type public.company_member_role as enum ('owner', 'admin', 'recruiter');

create type public.ai_run_status as enum ('running', 'succeeded', 'failed', 'rejected');

create type public.agent_step_status as enum ('ok', 'empty', 'failed', 'skipped');

create type public.conversation_scope as enum ('general', 'job', 'resume');

-- ----------------------------------------------------------------------------
-- Shared trigger helpers
-- ----------------------------------------------------------------------------

-- `updated_at` maintained by the database, not by every caller remembering to
-- set it. A client that forgets cannot produce a stale timestamp.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
