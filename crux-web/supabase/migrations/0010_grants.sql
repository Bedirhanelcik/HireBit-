-- ============================================================================
-- 0010_grants
--
-- Table privileges for the PostgREST roles.
--
-- WHY THIS IS SEPARATE FROM RLS, AND WHY BOTH ARE REQUIRED
--
-- RLS decides WHICH ROWS a role may see. GRANT decides whether the role may
-- touch the table AT ALL. They are independent, and the first live run of the
-- security suite proved it: every table had RLS enabled and a correct policy
-- set, and all 22 identity tests still failed with `permission denied for
-- table ...` because `anon` and `authenticated` had no privileges on anything.
-- The schema checks passed throughout -- they asserted RLS was on and never
-- asked whether the API roles could reach the tables. A deployment in that
-- state is not "mostly working": it is completely broken for every real user
-- while looking correct in the catalog.
--
-- Supabase's default privileges did not cover these tables because the
-- migrations were applied over a direct connection as `postgres`, rather than
-- through the SQL editor, so the grants are made explicit here. Explicit is
-- better regardless: it is reviewable.
--
-- The grants below follow the policies in 0002-0007 rather than handing out
-- ALL uniformly. Granting a privilege no policy admits is harmless (RLS still
-- refuses) but it makes the intended surface unreadable, and it means a future
-- policy added by mistake is immediately reachable.
-- ============================================================================

grant usage on schema public to anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- Identity
-- ----------------------------------------------------------------------------

-- Readable by any signed-in user (employer pipelines show candidate names);
-- writable only by the owner, which the policy enforces. No INSERT: the
-- handle_new_user() trigger creates the row.
grant select, update on public.profiles to authenticated;

-- guest_sessions: NO grants, deliberately. RLS is enabled with no policies and
-- the API roles have no privileges, so the table is reachable only through the
-- service role. A guest holds no JWT for a policy to match, so server-side is
-- the only correct place to touch these rows.

-- ----------------------------------------------------------------------------
-- Employer side
-- ----------------------------------------------------------------------------

-- Company pages are part of the public marketing surface.
grant select on public.companies to anon, authenticated;
grant update on public.companies to authenticated;
-- No INSERT: companies are created through create_company_with_owner(), which
-- also writes the ownership row in the same transaction.

grant select, insert, delete on public.employer_members to authenticated;

grant select on public.skills to anon, authenticated;
-- No writes: the taxonomy is seeded and extended by the service role.

grant select on public.jobs to anon, authenticated;
grant insert, update, delete on public.jobs to authenticated;

grant select on public.job_skills to anon, authenticated;
grant insert, update, delete on public.job_skills to authenticated;

-- ----------------------------------------------------------------------------
-- Candidate documents
--
-- No anon grants anywhere in this block. A signed-out visitor has no identity,
-- so there is no row they could legitimately reach, and withholding the
-- privilege means the refusal happens before any policy is evaluated.
-- ----------------------------------------------------------------------------

grant select, insert, update, delete on public.resumes to authenticated;

-- No UPDATE: versions are immutable. Editing produces a new version, which is
-- what gives the history and the before/after comparison their meaning. The
-- absence of both a policy and a grant says it twice.
grant select, insert, delete on public.resume_versions to authenticated;

grant select, insert, update, delete on public.resume_skills to authenticated;

-- Analyses are append-only: a past assessment is evidence of what the resume
-- looked like then, so it is never edited in place.
grant select, insert on public.resume_analyses to authenticated;
grant select, insert on public.match_analyses to authenticated;

-- ----------------------------------------------------------------------------
-- Applications
-- ----------------------------------------------------------------------------

-- UPDATE is needed by both sides: the candidate withdraws, the employer moves
-- the application through the pipeline. No DELETE: withdrawing keeps the row
-- so the history survives, and an employer must not be able to erase an
-- application they received.
grant select, insert, update on public.applications to authenticated;

-- Read-only: the log_application_event() trigger writes these, so no caller
-- can forge a transition that did not happen.
grant select on public.application_events to authenticated;

grant select, insert, update, delete on public.saved_jobs to authenticated;

-- ----------------------------------------------------------------------------
-- Knowledge
-- ----------------------------------------------------------------------------

-- anon gets SELECT because the curated knowledge base is public; the policy
-- restricts it to kind = 'knowledge' with no owner.
grant select on public.documents to anon, authenticated;
grant insert, delete on public.documents to authenticated;

grant select on public.document_chunks to anon, authenticated;
-- No writes: ingestion runs server-side through the service role.

-- ----------------------------------------------------------------------------
-- Observability
--
-- Read-only for users. If a user could write an ai_run or an agent_step, the
-- trace shown in the UI would stop being evidence of anything the system
-- actually did -- which is the entire reason those tables exist.
-- ----------------------------------------------------------------------------

grant select on public.ai_runs to authenticated;
grant select on public.agent_steps to authenticated;

-- ----------------------------------------------------------------------------
-- Assistant
-- ----------------------------------------------------------------------------

grant select, insert, update, delete on public.conversations to authenticated;

-- No UPDATE or DELETE: a transcript that can be rewritten after the fact is
-- not a transcript. Citations are stored on the message for the same reason.
grant select, insert on public.messages to authenticated;

-- ----------------------------------------------------------------------------
-- service_role
--
-- Full access, by definition: it is the server-side identity that handles
-- guest sessions, writes observability rows and runs ingestion. It bypasses
-- RLS, so every call site that uses it carries its own authorisation check.
-- ----------------------------------------------------------------------------

grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant all on all functions in schema public to service_role;

-- Future tables created by this role inherit the same service_role access, so
-- a later migration cannot accidentally lock the server out of its own data.
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant all on functions to service_role;
