-- ============================================================================
-- 0002_identity
--
-- profiles (1:1 with auth.users) and guest_sessions.
--
-- The previous product created the profile row from the browser right after
-- signUp(). That breaks whenever email confirmation is on, and it lets a
-- client decide what its own profile says. Here the row is created by a
-- trigger on auth.users, inside the same transaction as the signup.
-- ============================================================================

create table public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  role          public.user_role not null default 'candidate',
  display_name  text,
  headline      text,
  location      text,
  bio           text,
  avatar_url    text,
  website_url   text,
  linkedin_url  text,
  github_url    text,
  -- Set once the user finishes the candidate or employer onboarding step.
  onboarded_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),

  constraint profiles_display_name_len check (display_name is null or char_length(display_name) <= 120),
  constraint profiles_headline_len     check (headline is null or char_length(headline) <= 200),
  constraint profiles_bio_len          check (bio is null or char_length(bio) <= 2000)
);

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Creates the profile as part of the signup transaction.
--
-- SECURITY DEFINER because it runs in the auth schema's trigger context where
-- the inserting role has no rights on public.profiles. `on conflict do nothing`
-- keeps it idempotent if Supabase ever replays the trigger.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.profiles (id, display_name, avatar_url)
  values (
    new.id,
    -- OAuth gives us a name; email signup does not, so fall back to the local
    -- part of the address rather than leaving the UI with an empty header.
    coalesce(
      nullif(new.raw_user_meta_data ->> 'full_name', ''),
      nullif(new.raw_user_meta_data ->> 'name', ''),
      split_part(coalesce(new.email, ''), '@', 1)
    ),
    nullif(new.raw_user_meta_data ->> 'avatar_url', '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ----------------------------------------------------------------------------
-- Guest sessions
--
-- A guest has no JWT, so RLS has no identity to match and these rows are
-- reached only through the service-role path in Next.js route handlers, which
-- first validate an httpOnly cookie holding the token. Limits are therefore
-- enforced server-side: clearing localStorage does not grant a second run.
-- ----------------------------------------------------------------------------

create table public.guest_sessions (
  token              uuid primary key default extensions.gen_random_uuid(),
  created_at         timestamptz not null default now(),
  last_seen_at       timestamptz not null default now(),
  -- Counter per capability, e.g. {"resume_analysis": 1, "resume_optimization": 0}.
  -- A JSONB map rather than a column per action so adding a limited action
  -- later is a code change, not a migration.
  actions_used       jsonb not null default '{}'::jsonb,
  claimed_by_user_id uuid references auth.users (id) on delete set null,
  claimed_at         timestamptz,
  expires_at         timestamptz not null default (now() + interval '30 days'),

  constraint guest_sessions_actions_is_object check (jsonb_typeof(actions_used) = 'object'),
  -- Claimed and claimed_at move together or not at all.
  constraint guest_sessions_claim_consistent check (
    (claimed_by_user_id is null and claimed_at is null)
    or (claimed_by_user_id is not null and claimed_at is not null)
  )
);

create index guest_sessions_expires_at_idx on public.guest_sessions (expires_at);
create index guest_sessions_claimed_by_idx on public.guest_sessions (claimed_by_user_id)
  where claimed_by_user_id is not null;

-- ----------------------------------------------------------------------------
-- RLS
-- ----------------------------------------------------------------------------

alter table public.profiles       enable row level security;
alter table public.guest_sessions enable row level security;

-- A profile is readable by anyone signed in: the employer pipeline shows
-- candidate names, and candidates see who posted a job. Only non-sensitive
-- presentation fields live on this table -- resumes, applications and analyses
-- are all owner-only in their own tables.
create policy "profiles are readable by authenticated users"
  on public.profiles for select
  to authenticated
  using (true);

create policy "users update their own profile"
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- No insert or delete policy: the trigger creates the row and account deletion
-- cascades it. A client cannot create a profile for someone else because it
-- cannot create one at all.

-- guest_sessions has RLS enabled and NO policies: that is the point. With RLS
-- on and no policy, anon and authenticated reach zero rows, so the table is
-- reachable only through the service role, which is exactly the intent.
