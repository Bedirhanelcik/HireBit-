-- ============================================================================
-- 0005_matching_applications
--
-- match_analyses, applications, application_events, saved_jobs, and the one
-- policy that lets an employer see a candidate's resume.
--
-- The match score is stored the same way the ATS score is: as weighted factors
-- that sum to it. The model explains the result; it does not invent the number.
-- ============================================================================

create table public.match_analyses (
  id                uuid primary key default extensions.gen_random_uuid(),
  resume_version_id uuid not null references public.resume_versions (id) on delete cascade,
  job_id            uuid not null references public.jobs (id) on delete cascade,

  overall_score   int not null,
  scoring_version text not null,
  -- Array of {key, label, weight, raw_score, weighted_points, detail}. Summing
  -- weighted_points and rounding reproduces overall_score exactly; a test
  -- asserts this for every row the application writes.
  factors         jsonb not null,

  -- Each entry carries the skill, the requirement level and the evidence that
  -- justified the classification, so the UI can attribute every chip it shows.
  matched_skills  jsonb not null default '[]'::jsonb,
  -- Present but weaker than required (e.g. "exposure" against a "proficient"
  -- requirement). A separate bucket because collapsing these into "missing"
  -- overstates the gap and into "matched" understates it.
  partial_matches jsonb not null default '[]'::jsonb,
  missing_skills  jsonb not null default '[]'::jsonb,

  -- Natural-language explanation OF the factors above, generated after they
  -- were computed. Never the source of the score.
  rationale   text,
  ai_run_id   uuid,
  created_at  timestamptz not null default now(),

  constraint match_analyses_score_range check (overall_score between 0 and 100),
  constraint match_analyses_factors_is_array check (jsonb_typeof(factors) = 'array'),
  constraint match_analyses_factors_not_empty check (jsonb_array_length(factors) > 0),
  constraint match_analyses_matched_is_array check (jsonb_typeof(matched_skills) = 'array'),
  constraint match_analyses_partial_is_array check (jsonb_typeof(partial_matches) = 'array'),
  constraint match_analyses_missing_is_array check (jsonb_typeof(missing_skills) = 'array')
);

create index match_analyses_version_job_idx
  on public.match_analyses (resume_version_id, job_id, created_at desc);
create index match_analyses_job_idx on public.match_analyses (job_id);

-- ----------------------------------------------------------------------------
-- Applications
-- ----------------------------------------------------------------------------

create table public.applications (
  id                uuid primary key default extensions.gen_random_uuid(),
  user_id           uuid not null references auth.users (id) on delete cascade,
  job_id            uuid not null references public.jobs (id) on delete cascade,
  -- The exact version that was sent. Not the resume: the candidate keeps
  -- editing after applying, and the employer must see what was submitted.
  resume_version_id uuid not null references public.resume_versions (id) on delete restrict,
  match_analysis_id uuid references public.match_analyses (id) on delete set null,
  status            public.application_status not null default 'applied',
  cover_note        text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),

  constraint applications_cover_note_len check (cover_note is null or char_length(cover_note) <= 4000),
  -- One application per candidate per job. Withdrawing keeps the row, so the
  -- history survives and a re-application reuses it.
  unique (user_id, job_id)
);

create trigger applications_set_updated_at
  before update on public.applications
  for each row execute function public.set_updated_at();

create index applications_user_idx on public.applications (user_id, created_at desc);
create index applications_job_status_idx on public.applications (job_id, status);

create table public.application_events (
  id             uuid primary key default extensions.gen_random_uuid(),
  application_id uuid not null references public.applications (id) on delete cascade,
  from_status    public.application_status,
  to_status      public.application_status not null,
  actor_id       uuid references auth.users (id) on delete set null,
  note           text,
  created_at     timestamptz not null default now(),

  constraint application_events_note_len check (note is null or char_length(note) <= 2000)
);

create index application_events_application_idx
  on public.application_events (application_id, created_at);

-- Events are written by the database, not by whichever code path happened to
-- change the status. An application's history therefore cannot drift from its
-- status, and no caller can forge a transition that did not occur.
create or replace function public.log_application_event()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
  if tg_op = 'INSERT' then
    insert into public.application_events (application_id, from_status, to_status, actor_id)
    values (new.id, null, new.status, (select auth.uid()));
  elsif new.status is distinct from old.status then
    insert into public.application_events (application_id, from_status, to_status, actor_id)
    values (new.id, old.status, new.status, (select auth.uid()));
  end if;
  return new;
end;
$fn$;

create trigger applications_log_event
  after insert or update of status on public.applications
  for each row execute function public.log_application_event();

create table public.saved_jobs (
  user_id    uuid not null references auth.users (id) on delete cascade,
  job_id     uuid not null references public.jobs (id) on delete cascade,
  note       text,
  created_at timestamptz not null default now(),
  primary key (user_id, job_id)
);

create index saved_jobs_job_idx on public.saved_jobs (job_id);

-- ----------------------------------------------------------------------------
-- Employer access to a candidate resume
--
-- This is the single most sensitive rule in the schema, so it is stated once
-- and narrowly: an employer may read a resume_version only when a candidate
-- attached THAT version to an application for a job at THEIR company. There is
-- no path from "I am an employer" to "I can browse resumes".
--
-- SECURITY DEFINER for the usual reason -- the policy on resume_versions must
-- consult applications, which has its own policies that consult jobs.
-- ----------------------------------------------------------------------------

create or replace function public.employer_may_read_resume_version(target_version_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select exists (
    select 1
    from public.applications a
    join public.jobs j on j.id = a.job_id
    where a.resume_version_id = target_version_id
      and public.is_company_member(j.company_id)
  );
$fn$;

create policy "employers read resume versions attached to their applications"
  on public.resume_versions for select
  to authenticated
  using (public.employer_may_read_resume_version(id));

-- The structured skills behind that version travel with it, so the pipeline
-- can show a real skill breakdown rather than a wall of text.
create policy "employers read skills of resumes attached to their applications"
  on public.resume_skills for select
  to authenticated
  using (public.employer_may_read_resume_version(resume_version_id));

-- Deliberately NOT extended to resume_analyses: a candidate's general resume
-- health score is their own business. What the employer sees is the match
-- analysis for their own job, below.

-- ----------------------------------------------------------------------------
-- RLS
-- ----------------------------------------------------------------------------

alter table public.match_analyses     enable row level security;
alter table public.applications       enable row level security;
alter table public.application_events enable row level security;
alter table public.saved_jobs         enable row level security;

create policy "users read their own match analyses"
  on public.match_analyses for select
  to authenticated
  using (public.owns_resume_version(resume_version_id));

create policy "users create match analyses for their own resumes"
  on public.match_analyses for insert
  to authenticated
  with check (public.owns_resume_version(resume_version_id));

-- An employer sees the match analysis that a candidate actually submitted with
-- an application to their job -- not every analysis the candidate ever ran.
create policy "employers read submitted match analyses"
  on public.match_analyses for select
  to authenticated
  using (exists (
    select 1
    from public.applications a
    join public.jobs j on j.id = a.job_id
    where a.match_analysis_id = match_analyses.id
      and public.is_company_member(j.company_id)
  ));

create policy "candidates read their own applications"
  on public.applications for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "employers read applications to their jobs"
  on public.applications for select
  to authenticated
  using (exists (
    select 1 from public.jobs j
    where j.id = job_id and public.is_company_member(j.company_id)
  ));

create policy "candidates apply with their own resume to a published job"
  on public.applications for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and public.owns_resume_version(resume_version_id)
    and exists (select 1 from public.jobs j where j.id = job_id and j.status = 'published')
  );

-- Both sides may update, and each is constrained by what the UI offers:
-- the candidate withdraws, the employer moves the application through the
-- pipeline. The allowed target statuses are enforced in the service layer; the
-- database guarantees only that a stranger cannot touch the row at all.
create policy "candidates update their own applications"
  on public.applications for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "employers update applications to their jobs"
  on public.applications for update
  to authenticated
  using (exists (
    select 1 from public.jobs j where j.id = job_id and public.is_company_member(j.company_id)
  ))
  with check (exists (
    select 1 from public.jobs j where j.id = job_id and public.is_company_member(j.company_id)
  ));

create policy "application events follow application visibility"
  on public.application_events for select
  to authenticated
  using (exists (
    select 1
    from public.applications a
    left join public.jobs j on j.id = a.job_id
    where a.id = application_id
      and (a.user_id = (select auth.uid()) or public.is_company_member(j.company_id))
  ));

-- No insert policy on application_events: the trigger writes them.

create policy "users manage their own saved jobs"
  on public.saved_jobs for all
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
