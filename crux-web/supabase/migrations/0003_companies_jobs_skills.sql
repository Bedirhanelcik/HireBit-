-- ============================================================================
-- 0003_companies_jobs_skills
--
-- The employer side of the graph, plus the shared skill taxonomy.
--
-- A job belongs to a company. The previous generation of this product stored
-- the company as free text on every listing and again on every application, so
-- "all jobs at this company" was a LIKE query and the logo was chosen by
-- substring-matching the name.
-- ============================================================================

create table public.companies (
  id             uuid primary key default extensions.gen_random_uuid(),
  slug           text not null unique,
  name           text not null,
  logo_url       text,
  description    text,
  website_url    text,
  linkedin_url   text,
  industry       text,
  employee_count text,         -- a band ("51-200"), not a number we cannot verify
  location       text,
  founded_year   int,
  -- Honesty flag. Seeded demo companies carry is_demo = true and the UI labels
  -- them. data_source records where the facts came from, so a reader can tell
  -- a generated profile from one an employer filled in.
  is_demo        boolean not null default false,
  data_source    text not null default 'employer_provided',
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),

  constraint companies_slug_format check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  constraint companies_name_len check (char_length(name) between 1 and 160),
  constraint companies_founded_year_sane check (founded_year is null or founded_year between 1800 and 2100),
  constraint companies_data_source_known check (data_source in ('employer_provided', 'seed_demo'))
);

create trigger companies_set_updated_at
  before update on public.companies
  for each row execute function public.set_updated_at();

create index companies_industry_idx on public.companies (industry);

create table public.employer_members (
  company_id uuid not null references public.companies (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  role       public.company_member_role not null default 'recruiter',
  created_at timestamptz not null default now(),
  primary key (company_id, user_id)
);

create index employer_members_user_idx on public.employer_members (user_id);

-- ----------------------------------------------------------------------------
-- Membership helpers (deferred from 0001 -- a LANGUAGE SQL body is validated
-- at creation time, so these could not be defined before employer_members).
--
-- SECURITY DEFINER with a pinned search_path. The policies on jobs and
-- applications need to read employer_members, which itself has policies, and a
-- policy that queries a policied table recurses. Running as the table owner
-- breaks that cycle; because these take a company id and return only a boolean
-- they cannot be used to read a row the caller could not otherwise reach.
-- ----------------------------------------------------------------------------

create or replace function public.is_company_member(target_company_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select exists (
    select 1 from public.employer_members m
    where m.company_id = target_company_id and m.user_id = (select auth.uid())
  );
$fn$;

create or replace function public.is_company_admin(target_company_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select exists (
    select 1 from public.employer_members m
    where m.company_id = target_company_id
      and m.user_id = (select auth.uid())
      and m.role in ('owner', 'admin')
  );
$fn$;

-- Creating a company and claiming ownership must be one transaction. Doing it
-- as two client calls leaves a window in which a company exists with no
-- members: unreachable by its creator and editable by nobody.
create or replace function public.create_company_with_owner(
  p_slug text,
  p_name text,
  p_description text default null,
  p_website_url text default null,
  p_linkedin_url text default null,
  p_industry text default null,
  p_employee_count text default null,
  p_location text default null,
  p_logo_url text default null
)
returns public.companies
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_user_id uuid := (select auth.uid());
  v_company public.companies;
begin
  if v_user_id is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  insert into public.companies (
    slug, name, description, website_url, linkedin_url,
    industry, employee_count, location, logo_url, data_source
  )
  values (
    p_slug, p_name, p_description, p_website_url, p_linkedin_url,
    p_industry, p_employee_count, p_location, p_logo_url, 'employer_provided'
  )
  returning * into v_company;

  insert into public.employer_members (company_id, user_id, role)
  values (v_company.id, v_user_id, 'owner');

  -- Posting a job is an employer action; reflect that in the profile so the UI
  -- routes this user to the employer dashboard on the next sign-in.
  update public.profiles set role = 'employer' where id = v_user_id;

  return v_company;
end;
$fn$;

-- ----------------------------------------------------------------------------
-- Skills
--
-- A shared, canonical taxonomy. Resume skills and job skills both reference it,
-- which is what makes "which of my saved jobs need Kubernetes?" a join rather
-- than a substring search over a comma-joined string.
-- ----------------------------------------------------------------------------

create table public.skills (
  id         uuid primary key default extensions.gen_random_uuid(),
  slug       text not null unique,
  name       text not null,
  category   text,
  -- Surface forms that resolve to this skill ("js", "node.js"). Normalisation
  -- happens in the application; this is the lookup table it reads.
  aliases    text[] not null default '{}',
  created_at timestamptz not null default now()
);

create index skills_name_trgm_idx on public.skills using gin (name extensions.gin_trgm_ops);
create index skills_aliases_idx on public.skills using gin (aliases);

-- ----------------------------------------------------------------------------
-- Jobs
-- ----------------------------------------------------------------------------

create table public.jobs (
  id               uuid primary key default extensions.gen_random_uuid(),
  company_id       uuid not null references public.companies (id) on delete cascade,
  created_by       uuid references auth.users (id) on delete set null,
  title            text not null,
  description      text not null,
  responsibilities text,
  requirements     text,
  location         text,
  work_mode        public.work_mode,
  employment_type  public.employment_type,
  seniority        public.seniority_level,
  salary_min       int,
  salary_max       int,
  salary_currency  text,
  salary_period    text,
  status           public.job_status not null default 'draft',
  published_at     timestamptz,
  closed_at        timestamptz,
  is_demo          boolean not null default false,
  -- Set once the Job Agent has parsed this posting into job_skills. Null means
  -- "not analysed yet", which the UI states plainly instead of showing zeros.
  analyzed_at      timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),

  constraint jobs_title_len check (char_length(title) between 2 and 200),
  constraint jobs_description_len check (char_length(description) between 20 and 40000),
  constraint jobs_salary_range check (
    salary_min is null or salary_max is null or salary_min <= salary_max
  ),
  constraint jobs_salary_period_known check (
    salary_period is null or salary_period in ('hour', 'month', 'year')
  ),
  -- A published job must record when it was published. Without this, "newest
  -- first" silently falls back to created_at and a re-published draft looks
  -- months old.
  constraint jobs_published_has_timestamp check (
    status <> 'published' or published_at is not null
  )
);

create trigger jobs_set_updated_at
  before update on public.jobs
  for each row execute function public.set_updated_at();

create index jobs_company_idx on public.jobs (company_id);
create index jobs_status_published_idx on public.jobs (status, published_at desc);
create index jobs_seniority_idx on public.jobs (seniority) where status = 'published';
create index jobs_work_mode_idx on public.jobs (work_mode) where status = 'published';

-- Full-text search over the public-facing text of a job. 'english' rather than
-- 'simple' is deliberate: the product corpus is English and stemming is what
-- makes a search for "engineering" match "engineer".
alter table public.jobs
  add column search_vector tsvector
  generated always as (
    setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(location, '')), 'B') ||
    setweight(to_tsvector('english', coalesce(description, '')), 'C') ||
    setweight(to_tsvector('english', coalesce(requirements, '')), 'C')
  ) stored;

create index jobs_search_vector_idx on public.jobs using gin (search_vector);

create table public.job_skills (
  job_id      uuid not null references public.jobs (id) on delete cascade,
  skill_id    uuid not null references public.skills (id) on delete cascade,
  requirement public.skill_requirement not null default 'required',
  -- Relative importance within the job, 0..1. The Matching Agent weights skill
  -- coverage by this, so a missing "required, weight 1.0" costs more than a
  -- missing "preferred, weight 0.2".
  weight      numeric(3,2) not null default 1.0,
  evidence    text,          -- the phrase in the posting this was drawn from
  created_at  timestamptz not null default now(),

  primary key (job_id, skill_id),
  constraint job_skills_weight_range check (weight >= 0 and weight <= 1)
);

create index job_skills_skill_idx on public.job_skills (skill_id);

-- ----------------------------------------------------------------------------
-- RLS
-- ----------------------------------------------------------------------------

alter table public.companies        enable row level security;
alter table public.employer_members enable row level security;
alter table public.skills           enable row level security;
alter table public.jobs             enable row level security;
alter table public.job_skills       enable row level security;

-- Companies are public: company pages are part of the marketing surface and
-- are reachable without an account.
create policy "companies are publicly readable"
  on public.companies for select
  to anon, authenticated
  using (true);

create policy "company admins update their company"
  on public.companies for update
  to authenticated
  using (public.is_company_admin(id))
  with check (public.is_company_admin(id));

-- No direct insert policy: companies are created through
-- create_company_with_owner(), which also writes the ownership row.

create policy "members read their company roster"
  on public.employer_members for select
  to authenticated
  using (user_id = (select auth.uid()) or public.is_company_member(company_id));

create policy "company admins add members"
  on public.employer_members for insert
  to authenticated
  with check (public.is_company_admin(company_id));

create policy "company admins remove members"
  on public.employer_members for delete
  to authenticated
  using (public.is_company_admin(company_id));

create policy "skills are publicly readable"
  on public.skills for select
  to anon, authenticated
  using (true);
-- Writes to skills go through the service role (seed plus the agent's taxonomy
-- resolver), so no write policy exists.

create policy "published jobs are publicly readable"
  on public.jobs for select
  to anon, authenticated
  using (status = 'published' or public.is_company_member(company_id));

create policy "company members create jobs"
  on public.jobs for insert
  to authenticated
  with check (public.is_company_member(company_id) and created_by = (select auth.uid()));

create policy "company members update their jobs"
  on public.jobs for update
  to authenticated
  using (public.is_company_member(company_id))
  with check (public.is_company_member(company_id));

create policy "company admins delete jobs"
  on public.jobs for delete
  to authenticated
  using (public.is_company_admin(company_id));

-- job_skills follows the visibility of its parent job exactly.
create policy "job skills follow job visibility"
  on public.job_skills for select
  to anon, authenticated
  using (exists (
    select 1 from public.jobs j
    where j.id = job_id and (j.status = 'published' or public.is_company_member(j.company_id))
  ));

create policy "company members write job skills"
  on public.job_skills for all
  to authenticated
  using (exists (
    select 1 from public.jobs j where j.id = job_id and public.is_company_member(j.company_id)
  ))
  with check (exists (
    select 1 from public.jobs j where j.id = job_id and public.is_company_member(j.company_id)
  ));
