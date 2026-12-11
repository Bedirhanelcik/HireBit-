-- ============================================================================
-- 0014_resume_source
--
-- Where a saved resume came from (plan 2.4: Oluşturuldu / Yüklendi / İlana
-- göre), and a version origin for resumes written from scratch.
-- ============================================================================

alter type public.resume_version_origin add value if not exists 'created';

alter table public.resumes
  add column source text not null default 'uploaded',
  add constraint resumes_source_valid check (source in ('created', 'uploaded', 'tailored'));
