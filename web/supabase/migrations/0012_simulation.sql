-- ============================================================================
-- 0012_simulation
--
-- What the simulation adds to the schema: profiles filled in from a resume
-- under an anonymous session, simulated postings, repeatable applications,
-- feedback, and prompt versions.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- profiles: contact details, and therefore no longer readable by everyone
-- ---------------------------------------------------------------------------

alter table public.profiles
  add column first_name   text,
  add column last_name    text,
  add column email        text,
  add column phone        text,
  add column city         text,
  -- When the person agreed to have these details kept. No consent, no details.
  add column consent_at   timestamptz,
  add column last_seen_at timestamptz not null default now(),
  add constraint profiles_contact_needs_consent check (
    consent_at is not null
    or (first_name is null and last_name is null and email is null
        and phone is null and city is null)
  ),
  add constraint profiles_contact_len check (
    coalesce(char_length(first_name), 0) <= 80
    and coalesce(char_length(last_name), 0) <= 80
    and coalesce(char_length(email), 0) <= 254
    and coalesce(char_length(phone), 0) <= 40
    and coalesce(char_length(city), 0) <= 80
  );

-- Every visitor has an (anonymous) session now, so "any authenticated user"
-- would have meant anybody at all.
drop policy "profiles are readable by authenticated users" on public.profiles;
create policy "users read their own profile"
  on public.profiles for select
  to authenticated
  using ((select auth.uid()) = id);

-- ---------------------------------------------------------------------------
-- jobs: the structured posting, in the shape the agents exchange
-- ---------------------------------------------------------------------------

alter table public.jobs
  add column structured jsonb not null default '{}'::jsonb,
  add constraint jobs_structured_is_object check (jsonb_typeof(structured) = 'object');

-- ---------------------------------------------------------------------------
-- resumes: tailoring to a pasted posting has no row in jobs to point at
-- ---------------------------------------------------------------------------

alter table public.resume_versions drop constraint resume_versions_tailored_has_target;

-- ---------------------------------------------------------------------------
-- applications: a simulation can be repeated with another resume, and its
-- result outlives the resume it was made with
-- ---------------------------------------------------------------------------

alter table public.applications drop constraint applications_user_id_job_id_key;
alter table public.applications drop constraint applications_resume_version_id_fkey;
alter table public.applications alter column resume_version_id drop not null;
alter table public.applications
  add constraint applications_resume_version_id_fkey
    foreign key (resume_version_id) references public.resume_versions (id) on delete set null,
  add column ats_score int,
  -- Skills and factors only, never resume text.
  add column breakdown jsonb not null default '{}'::jsonb,
  add column advisor_comment text,
  add constraint applications_ats_score_range check (ats_score is null or ats_score between 0 and 100),
  add constraint applications_breakdown_is_object check (jsonb_typeof(breakdown) = 'object'),
  add constraint applications_advisor_comment_len check (
    advisor_comment is null or char_length(advisor_comment) <= 4000
  );

create index applications_user_created_idx on public.applications (user_id, created_at desc);

create policy "users delete their own applications"
  on public.applications for delete
  to authenticated
  using (user_id = (select auth.uid()));
grant delete on public.applications to authenticated;

-- ---------------------------------------------------------------------------
-- feedback
-- ---------------------------------------------------------------------------

create table public.feedback (
  id          uuid primary key default extensions.gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  target_type text not null,
  -- The run the output came from.
  target_id   uuid not null,
  rating      smallint not null,
  comment     text,
  created_at  timestamptz not null default now(),

  constraint feedback_target_known check (target_type in ('resume', 'advice', 'answer')),
  constraint feedback_rating_known check (rating in (-1, 1)),
  constraint feedback_comment_len check (comment is null or char_length(comment) <= 1000),
  unique (user_id, target_type, target_id)
);

alter table public.feedback enable row level security;
create policy "users manage their own feedback"
  on public.feedback for all
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.feedback to authenticated;
grant all on public.feedback to service_role;

-- ---------------------------------------------------------------------------
-- prompt_versions: server side only, so no policy and no grant to users
-- ---------------------------------------------------------------------------

create table public.prompt_versions (
  agent        text not null,
  version      text not null,
  content      text not null,
  eval_metrics jsonb not null default '{}'::jsonb,
  is_active    boolean not null default false,
  created_at   timestamptz not null default now(),

  primary key (agent, version),
  constraint prompt_versions_version_format check (version ~ '^v[0-9]+$'),
  constraint prompt_versions_metrics_is_object check (jsonb_typeof(eval_metrics) = 'object')
);

create unique index prompt_versions_one_active on public.prompt_versions (agent) where is_active;
alter table public.prompt_versions enable row level security;
grant all on public.prompt_versions to service_role;
