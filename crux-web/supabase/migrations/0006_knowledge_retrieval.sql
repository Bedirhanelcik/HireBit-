-- ============================================================================
-- 0006_knowledge_retrieval
--
-- documents + document_chunks, with pgvector for the dense side and Postgres
-- full-text search for the lexical side.
--
-- This replaces Chroma + an in-memory rank-bm25 index, and it does so WITHOUT
-- touching the tested fusion step: the two functions below each return a
-- ranked list of (chunk_id, score), which is exactly the shape the existing
-- `reciprocal_rank_fusion` already consumes. RRF stays byte-for-byte unchanged.
--
-- Why move at all:
--   * Chroma on Render Free lives on an ephemeral filesystem -- the corpus was
--     lost on every spin-down and had to be re-ingested before a demo.
--   * The BM25 index lived in process memory, so the service could never run
--     more than one instance.
--   * Neither had tenant isolation: chunk ids were `filename::index`, so two
--     users uploading `resume.pdf` overwrote each other.
-- ============================================================================

create table public.documents (
  id            uuid primary key default extensions.gen_random_uuid(),
  -- Null means a global knowledge document, readable by everyone. Non-null
  -- means it belongs to one user and nobody else may retrieve from it.
  owner_user_id uuid references auth.users (id) on delete cascade,
  guest_token   uuid references public.guest_sessions (token) on delete cascade,
  kind          public.document_kind not null,
  title         text not null,
  source_file   text,
  storage_path  text,
  -- Drives which text search configuration the chunks are indexed with.
  language      text not null default 'en',
  -- Set for kind = 'resume_source' so a resume's own text is retrievable in
  -- the assistant's context without a second copy.
  resume_version_id uuid references public.resume_versions (id) on delete cascade,
  is_demo       boolean not null default false,
  chunk_count   int not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),

  constraint documents_title_len check (char_length(title) between 1 and 300),
  constraint documents_language_known check (language in ('en', 'tr')),
  -- A knowledge document is global and must not carry an owner; everything
  -- else must be owned by exactly one of a user or a guest.
  constraint documents_ownership_matches_kind check (
    (kind = 'knowledge' and owner_user_id is null and guest_token is null)
    or (kind <> 'knowledge' and (
          (owner_user_id is not null and guest_token is null)
       or (owner_user_id is null and guest_token is not null)
    ))
  )
);

create trigger documents_set_updated_at
  before update on public.documents
  for each row execute function public.set_updated_at();

create index documents_owner_idx on public.documents (owner_user_id) where owner_user_id is not null;
create index documents_guest_idx on public.documents (guest_token) where guest_token is not null;
create index documents_kind_idx on public.documents (kind);

create table public.document_chunks (
  id          uuid primary key default extensions.gen_random_uuid(),
  document_id uuid not null references public.documents (id) on delete cascade,
  chunk_index int not null,
  content     text not null,
  page_number int,
  -- 768 dimensions: gemini-embedding-001 with output_dimensionality=768, the
  -- same configuration the existing retrieval layer already uses, so vectors
  -- produced before and after this migration are directly comparable.
  embedding   extensions.vector(768),
  -- Populated by trigger from the parent document's language. Not a generated
  -- column because the text search configuration depends on another table.
  fts         tsvector,
  created_at  timestamptz not null default now(),

  unique (document_id, chunk_index),
  constraint document_chunks_content_not_empty check (char_length(content) > 0)
);

create index document_chunks_document_idx on public.document_chunks (document_id);
create index document_chunks_fts_idx on public.document_chunks using gin (fts);

-- HNSW over cosine distance. The embeddings are L2-normalised upstream, so
-- cosine ordering and inner-product ordering agree; cosine is kept because it
-- is what the previous Chroma collection ranked by and the eval suite was
-- calibrated against.
create index document_chunks_embedding_idx
  on public.document_chunks
  using hnsw (embedding extensions.vector_cosine_ops);

create or replace function public.set_chunk_fts()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $fn$
declare
  v_language text;
  v_config regconfig;
begin
  select d.language into v_language from public.documents d where d.id = new.document_id;

  -- Postgres ships no Turkish configuration. 'simple' is the honest fallback:
  -- it tokenises and lowercases without stemming, which is also exactly what
  -- the previous BM25 tokeniser did. The dense half of the hybrid is what
  -- recovers Turkish inflections, as it did before.
  v_config := case when v_language = 'en' then 'english'::regconfig else 'simple'::regconfig end;

  new.fts := to_tsvector(v_config, coalesce(new.content, ''));
  return new;
end;
$fn$;

create trigger document_chunks_set_fts
  before insert or update of content on public.document_chunks
  for each row execute function public.set_chunk_fts();

-- Keeps documents.chunk_count honest without the ingesting code remembering to.
--
-- Statement-level with transition tables, not row-level: ingestion inserts a
-- document's chunks in one statement, and a row-level trigger would re-count
-- the whole document once per chunk (quadratic on exactly the path that
-- matters). Statement-level triggers have no NEW/OLD record, which is why the
-- affected document ids are read from the transition table instead.
create or replace function public.refresh_document_chunk_count_ins()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
  update public.documents d
     set chunk_count = (select count(*) from public.document_chunks c where c.document_id = d.id)
   where d.id in (select distinct document_id from new_rows);
  return null;
end;
$fn$;

create or replace function public.refresh_document_chunk_count_del()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
  update public.documents d
     set chunk_count = (select count(*) from public.document_chunks c where c.document_id = d.id)
   where d.id in (select distinct document_id from old_rows);
  return null;
end;
$fn$;

create trigger document_chunks_count_inserted
  after insert on public.document_chunks
  referencing new table as new_rows
  for each statement execute function public.refresh_document_chunk_count_ins();

create trigger document_chunks_count_deleted
  after delete on public.document_chunks
  referencing old table as old_rows
  for each statement execute function public.refresh_document_chunk_count_del();

-- ----------------------------------------------------------------------------
-- Retrieval functions
--
-- Two deliberately separate functions, one per retrieval modality, each
-- returning a ranked list. Fusing them is NOT this layer's job: the existing
-- `reciprocal_rank_fusion` does that, unchanged, and keeping the split means
-- the vector and keyword halves stay independently testable.
--
-- Scoping is explicit, never implicit. `p_owner_user_id` is supplied by the
-- Next.js server after it has verified the session; it is never accepted from
-- a browser. Both functions are revoked from anon and authenticated below --
-- only the service role may call them.
-- ----------------------------------------------------------------------------

create or replace function public.search_chunks_vector(
  p_query_embedding extensions.vector(768),
  p_match_count int default 10,
  p_owner_user_id uuid default null,
  p_guest_token uuid default null,
  p_kinds public.document_kind[] default null,
  p_document_ids uuid[] default null
)
returns table (chunk_id uuid, score double precision)
language sql
stable
set search_path = public, extensions, pg_temp
as $fn$
  select c.id,
         -- Cosine distance in [0,2]; invert so larger is better. RRF uses only
         -- the ordering, but a comparable score keeps the API debuggable.
         (1.0 - (c.embedding <=> p_query_embedding))::double precision
  from public.document_chunks c
  join public.documents d on d.id = c.document_id
  where c.embedding is not null
    and (p_kinds is null or d.kind = any (p_kinds))
    and (p_document_ids is null or d.id = any (p_document_ids))
    and (
      d.owner_user_id is null and d.guest_token is null   -- global knowledge
      or (p_owner_user_id is not null and d.owner_user_id = p_owner_user_id)
      or (p_guest_token is not null and d.guest_token = p_guest_token)
    )
  order by c.embedding <=> p_query_embedding
  limit greatest(p_match_count, 1);
$fn$;

create or replace function public.search_chunks_keyword(
  p_query text,
  p_match_count int default 10,
  p_owner_user_id uuid default null,
  p_guest_token uuid default null,
  p_kinds public.document_kind[] default null,
  p_document_ids uuid[] default null
)
returns table (chunk_id uuid, score double precision)
language sql
stable
set search_path = public, extensions, pg_temp
as $fn$
  with query as (
    -- websearch_to_tsquery accepts what a user actually types (bare words,
    -- quoted phrases, "or", "-") without throwing on punctuation the way
    -- to_tsquery does.
    select websearch_to_tsquery('english', p_query) as en,
           websearch_to_tsquery('simple',  p_query) as simple
  )
  select c.id,
         ts_rank_cd(c.fts, case when d.language = 'en' then q.en else q.simple end)::double precision
  from public.document_chunks c
  join public.documents d on d.id = c.document_id
  cross join query q
  where c.fts @@ (case when d.language = 'en' then q.en else q.simple end)
    and (p_kinds is null or d.kind = any (p_kinds))
    and (p_document_ids is null or d.id = any (p_document_ids))
    and (
      d.owner_user_id is null and d.guest_token is null
      or (p_owner_user_id is not null and d.owner_user_id = p_owner_user_id)
      or (p_guest_token is not null and d.guest_token = p_guest_token)
    )
  order by 2 desc
  limit greatest(p_match_count, 1);
$fn$;

revoke all on function public.search_chunks_vector(extensions.vector(768), int, uuid, uuid, public.document_kind[], uuid[]) from public, anon, authenticated;
revoke all on function public.search_chunks_keyword(text, int, uuid, uuid, public.document_kind[], uuid[]) from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- RLS
-- ----------------------------------------------------------------------------

alter table public.documents       enable row level security;
alter table public.document_chunks enable row level security;

create policy "global knowledge and own documents are readable"
  on public.documents for select
  to authenticated
  using (
    (owner_user_id is null and guest_token is null and kind = 'knowledge')
    or owner_user_id = (select auth.uid())
  );

create policy "global knowledge is readable without an account"
  on public.documents for select
  to anon
  using (owner_user_id is null and guest_token is null and kind = 'knowledge');

create policy "users create their own documents"
  on public.documents for insert
  to authenticated
  with check (owner_user_id = (select auth.uid()) and kind <> 'knowledge');

create policy "users delete their own documents"
  on public.documents for delete
  to authenticated
  using (owner_user_id = (select auth.uid()));

create policy "chunks follow document visibility"
  on public.document_chunks for select
  to anon, authenticated
  using (exists (
    select 1 from public.documents d
    where d.id = document_id
      and (
        (d.owner_user_id is null and d.guest_token is null and d.kind = 'knowledge')
        or d.owner_user_id = (select auth.uid())
      )
  ));

-- Chunk writes happen during ingestion, which runs server-side through the
-- service role, so no write policy is granted to end users.
