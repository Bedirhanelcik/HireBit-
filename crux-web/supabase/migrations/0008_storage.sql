-- ============================================================================
-- 0008_storage
--
-- Three buckets with deliberately different exposure.
--
--   resumes        PRIVATE. Resume files are the most sensitive data in the
--                  product. No public URL exists; the server mints short-lived
--                  signed URLs after checking authorisation in SQL.
--   company-logos  public. Branding, rendered on public company pages.
--   avatars        public. Rendered next to a user's name wherever they appear.
--
-- Path convention for every bucket: the first path segment is the owning id,
-- which is what the policies below match on. `storage.foldername(name)` splits
-- the object key, so `[1]` is that first segment.
-- ============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  (
    'resumes', 'resumes', false,
    10485760,  -- 10 MB. Larger "resumes" are nearly always a portfolio export.
    array[
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ]
  ),
  (
    'company-logos', 'company-logos', true,
    2097152,
    array['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']
  ),
  (
    'avatars', 'avatars', true,
    2097152,
    array['image/png', 'image/jpeg', 'image/webp']
  )
on conflict (id) do nothing;

-- ----------------------------------------------------------------------------
-- resumes (private)
--
-- A user reaches only objects under their own `{user_id}/` prefix.
--
-- Employers are granted NO storage policy at all. An employer who is entitled
-- to a resume receives a signed URL minted server-side, after
-- `employer_may_read_resume_version()` has returned true for the exact version
-- attached to an application for their own job. Keeping that decision in one
-- SQL function rather than duplicating it as a storage policy means there is a
-- single place where "may this employer see this resume" is answered.
--
-- Guest uploads live under `guest/{guest_token}/` and have no policy either:
-- a guest has no JWT to match, so those objects are reachable only through the
-- service role, behind the httpOnly guest cookie.
-- ----------------------------------------------------------------------------

create policy "users read their own resume files"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'resumes'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "users upload their own resume files"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'resumes'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "users replace their own resume files"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'resumes'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "users delete their own resume files"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'resumes'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- ----------------------------------------------------------------------------
-- company-logos (public read, member write)
-- ----------------------------------------------------------------------------

create policy "company logos are publicly readable"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'company-logos');

create policy "company admins upload their logo"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'company-logos'
    and public.is_company_admin(((storage.foldername(name))[1])::uuid)
  );

create policy "company admins replace their logo"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'company-logos'
    and public.is_company_admin(((storage.foldername(name))[1])::uuid)
  );

create policy "company admins delete their logo"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'company-logos'
    and public.is_company_admin(((storage.foldername(name))[1])::uuid)
  );

-- ----------------------------------------------------------------------------
-- avatars (public read, owner write)
-- ----------------------------------------------------------------------------

create policy "avatars are publicly readable"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'avatars');

create policy "users manage their own avatar"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "users replace their own avatar"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "users delete their own avatar"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
