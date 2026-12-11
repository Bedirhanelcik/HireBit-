-- ============================================================================
-- 0004_resumes
--
-- resumes -> resume_versions -> (resume_skills, resume_analyses)
--
-- A `resume` is a slot the user names ("Backend roles"). Every meaningful
-- change produces a new immutable `resume_version`. That immutability is what
-- makes the before/after comparison real: it compares two stored analyses of
-- two stored versions, not a remembered number.
--
-- Guest ownership: a row is owned either by a user or by a guest session, and
-- claiming converts the second into the first. Guest rows are unreachable
-- under RLS by design (a guest has no JWT), so they are served only through
-- the service-role path behind an httpOnly cookie check.
-- ============================================================================

create type public.resume_version_origin as enum (
  'upload',        -- the extraction of an uploaded file
  'manual_edit',   -- the user edited the structured resume
  'optimization',  -- the Resume Agent improved it, no specific job
  'tailored'       -- the Resume Agent targeted it at a specific job
);

create table public.resumes (
  id          uuid primary key default extensions.gen_random_uuid(),
  user_id     uuid references auth.users (id) on delete cascade,
  guest_token uuid references public.guest_sessions (token) on delete cascade,
  title       text not null default 'My resume',
  -- Points at the version the product treats as current. Nullable because the
  -- row exists for a moment before its first version is written.
  current_version_id uuid,
  source_file_name   text,
  -- Path inside the private `resumes` storage bucket. Never rendered to a
  -- client; files are served through short-lived signed URLs.
  storage_path       text,
  is_archived boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),

  constraint resumes_title_len check (char_length(title) between 1 and 120),
  -- Exactly one owner kind, and never neither.
  constraint resumes_has_owner check (
    (user_id is not null and guest_token is null)
    or (user_id is null and guest_token is not null)
  )
);

create trigger resumes_set_updated_at
  before update on public.resumes
  for each row execute function public.set_updated_at();

create index resumes_user_idx on public.resumes (user_id, created_at desc) where user_id is not null;
create index resumes_guest_idx on public.resumes (guest_token) where guest_token is not null;

create table public.resume_versions (
  id         uuid primary key default extensions.gen_random_uuid(),
  resume_id  uuid not null references public.resumes (id) on delete cascade,
  version_no int not null,
  label      text,
  origin     public.resume_version_origin not null,
  -- The version this one was derived from. Null for the first upload. This is
  -- what lets the UI show a lineage rather than an unordered pile.
  parent_version_id uuid references public.resume_versions (id) on delete set null,
  -- Set when origin = 'tailored': which job this version was written for.
  target_job_id uuid references public.jobs (id) on delete set null,

  -- Plain text as extracted or regenerated. The agents read this.
  extracted_text text not null default '',
  -- The parsed resume: contact, summary, experience[], education[], projects[],
  -- certifications[], achievements[], languages[]. JSONB rather than a dozen
  -- child tables because it is read and written whole, always by version, and
  -- never queried field-by-field. Skills are the exception and ARE relational
  -- (resume_skills) precisely because they are queried and joined.
  structured jsonb not null default '{}'::jsonb,

  page_count  int,
  word_count  int,
  created_at  timestamptz not null default now(),

  constraint resume_versions_version_no_positive check (version_no >= 1),
  constraint resume_versions_structured_is_object check (jsonb_typeof(structured) = 'object'),
  -- A tailored version without a target is a version nobody can interpret.
  constraint resume_versions_tailored_has_target check (
    origin <> 'tailored' or target_job_id is not null
  ),
  unique (resume_id, version_no)
);

create index resume_versions_resume_idx on public.resume_versions (resume_id, version_no desc);
create index resume_versions_target_job_idx on public.resume_versions (target_job_id)
  where target_job_id is not null;

-- Deferred FK: resumes.current_version_id -> resume_versions.id. Declared here
-- because the two tables reference each other.
alter table public.resumes
  add constraint resumes_current_version_fk
  foreign key (current_version_id) references public.resume_versions (id) on delete set null;

create table public.resume_skills (
  resume_version_id uuid not null references public.resume_versions (id) on delete cascade,
  skill_id          uuid not null references public.skills (id) on delete cascade,
  proficiency       public.proficiency,
  years_experience  numeric(4,1),
  -- The sentence in the resume that evidences this skill. Shown in the match
  -- breakdown so "matched: React" is attributable rather than asserted.
  evidence          text,
  created_at        timestamptz not null default now(),

  primary key (resume_version_id, skill_id),
  constraint resume_skills_years_sane check (
    years_experience is null or (years_experience >= 0 and years_experience <= 70)
  )
);

create index resume_skills_skill_idx on public.resume_skills (skill_id);

-- ----------------------------------------------------------------------------
-- resume_analyses
--
-- The ATS-oriented analysis of one version.
--
-- `ats_score` is NOT a number the model was asked to produce. It is the
-- rounded sum of the weighted factors stored in `factors`, and
-- `scoring_version` records which formula produced it so older rows stay
-- interpretable after the weights change. A test recomputes the score from
-- the factors for every row it writes.
--
-- Vendor note: this is an ATS-ORIENTED analysis. No commercial applicant
-- tracking system has been tested against, and no column here claims otherwise.
-- ----------------------------------------------------------------------------

create table public.resume_analyses (
  id                uuid primary key default extensions.gen_random_uuid(),
  resume_version_id uuid not null references public.resume_versions (id) on delete cascade,
  -- Set when the analysis was run against a specific job; null for a general
  -- resume health check. The same version can therefore hold one general
  -- analysis and one per job.
  job_id            uuid references public.jobs (id) on delete cascade,

  ats_score       int not null,
  scoring_version text not null,
  -- Array of {key, label, weight, raw_score, weighted_points, detail}.
  factors         jsonb not null,

  strengths        jsonb not null default '[]'::jsonb,
  weaknesses       jsonb not null default '[]'::jsonb,
  recommendations  jsonb not null default '[]'::jsonb,
  missing_keywords jsonb not null default '[]'::jsonb,

  -- Links the analysis to the AI run that produced it, so the UI can show the
  -- real trace behind a score instead of a generic spinner story.
  ai_run_id  uuid,
  created_at timestamptz not null default now(),

  constraint resume_analyses_score_range check (ats_score between 0 and 100),
  constraint resume_analyses_factors_is_array check (jsonb_typeof(factors) = 'array'),
  constraint resume_analyses_factors_not_empty check (jsonb_array_length(factors) > 0),
  constraint resume_analyses_strengths_is_array check (jsonb_typeof(strengths) = 'array'),
  constraint resume_analyses_weaknesses_is_array check (jsonb_typeof(weaknesses) = 'array'),
  constraint resume_analyses_recommendations_is_array check (jsonb_typeof(recommendations) = 'array'),
  constraint resume_analyses_missing_keywords_is_array check (jsonb_typeof(missing_keywords) = 'array')
);

create index resume_analyses_version_idx on public.resume_analyses (resume_version_id, created_at desc);
create index resume_analyses_job_idx on public.resume_analyses (job_id) where job_id is not null;

-- ----------------------------------------------------------------------------
-- Ownership helper
--
-- Every resume_* policy needs "does the current user own the resume behind
-- this row". Writing that join inline four times invites one of them to drift.
-- SECURITY DEFINER avoids re-entering the resumes policies from inside a
-- policy; it returns a boolean about a row the caller named, so it leaks
-- nothing it could not already ask about directly.
-- ----------------------------------------------------------------------------

create or replace function public.owns_resume_version(target_version_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select exists (
    select 1
    from public.resume_versions v
    join public.resumes r on r.id = v.resume_id
    where v.id = target_version_id
      and r.user_id = (select auth.uid())
  );
$fn$;

-- ----------------------------------------------------------------------------
-- RLS
--
-- Owner-only across the board. Employer access to a specific resume_version
-- arrives in 0005, gated on an application that actually attached it.
-- ----------------------------------------------------------------------------

alter table public.resumes         enable row level security;
alter table public.resume_versions enable row level security;
alter table public.resume_skills   enable row level security;
alter table public.resume_analyses enable row level security;

create policy "users read their own resumes"
  on public.resumes for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "users create their own resumes"
  on public.resumes for insert
  to authenticated
  with check (user_id = (select auth.uid()) and guest_token is null);

create policy "users update their own resumes"
  on public.resumes for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "users delete their own resumes"
  on public.resumes for delete
  to authenticated
  using (user_id = (select auth.uid()));

create policy "users read their own resume versions"
  on public.resume_versions for select
  to authenticated
  using (exists (
    select 1 from public.resumes r
    where r.id = resume_id and r.user_id = (select auth.uid())
  ));

create policy "users create versions of their own resumes"
  on public.resume_versions for insert
  to authenticated
  with check (exists (
    select 1 from public.resumes r
    where r.id = resume_id and r.user_id = (select auth.uid())
  ));

-- No update policy: versions are immutable. Editing produces a new version,
-- which is what gives the history any meaning.

create policy "users delete their own resume versions"
  on public.resume_versions for delete
  to authenticated
  using (exists (
    select 1 from public.resumes r
    where r.id = resume_id and r.user_id = (select auth.uid())
  ));

create policy "users read their own resume skills"
  on public.resume_skills for select
  to authenticated
  using (public.owns_resume_version(resume_version_id));

create policy "users write their own resume skills"
  on public.resume_skills for all
  to authenticated
  using (public.owns_resume_version(resume_version_id))
  with check (public.owns_resume_version(resume_version_id));

create policy "users read their own resume analyses"
  on public.resume_analyses for select
  to authenticated
  using (public.owns_resume_version(resume_version_id));

create policy "users create analyses of their own resumes"
  on public.resume_analyses for insert
  to authenticated
  with check (public.owns_resume_version(resume_version_id));
