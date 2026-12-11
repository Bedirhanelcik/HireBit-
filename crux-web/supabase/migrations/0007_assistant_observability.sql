-- ============================================================================
-- 0007_assistant_observability
--
-- conversations/messages, and the observability pair ai_runs/agent_steps.
--
-- ai_runs is the backbone of the honesty rule: the trace the UI renders is a
-- read of these rows, so it cannot show a step that did not execute. If the
-- orchestrator rejected a capability, that is recorded; if an agent failed,
-- that is recorded too, and the interface says so.
-- ============================================================================

-- The closed set of capabilities the orchestrator may select from. An enum
-- rather than text so an invented capability name fails to insert, and so the
-- evaluation suite's expect_selected / expect_not_selected assertions compare
-- against a type the database also enforces.
create type public.ai_capability as enum (
  'resume_analysis',
  'job_analysis',
  'skill_matching',
  'rag_search',
  'document_search',
  'job_search',
  'company_analysis',
  'career_recommendation',
  'application_analysis',
  'resume_optimization'
);

create type public.message_role as enum ('user', 'assistant');

create table public.ai_runs (
  id           uuid primary key default extensions.gen_random_uuid(),
  user_id      uuid references auth.users (id) on delete cascade,
  guest_token  uuid references public.guest_sessions (token) on delete set null,

  -- What the product asked for ("resume_analysis", "should_i_apply",
  -- "assistant_message"). Coarser than intent, and set by the caller.
  request_type text not null,
  -- What the orchestrator decided the user meant. Null when the run did not go
  -- through routing (a direct, single-capability call).
  intent       text,

  selected_capabilities public.ai_capability[] not null default '{}',
  rejected_capabilities public.ai_capability[] not null default '{}',
  routing_reason        text,

  model        text,
  status       public.ai_run_status not null default 'running',
  error_code   text,

  duration_ms     int,
  retrieval_count int not null default 0,
  input_tokens    int,
  output_tokens   int,
  llm_call_count  int not null default 0,

  created_at  timestamptz not null default now(),
  finished_at timestamptz,

  -- A capability cannot be both chosen and refused in the same run.
  constraint ai_runs_capabilities_disjoint check (
    not (selected_capabilities && rejected_capabilities)
  ),
  constraint ai_runs_routing_reason_len check (
    routing_reason is null or char_length(routing_reason) <= 1000
  ),
  constraint ai_runs_finished_has_status check (
    status = 'running' or finished_at is not null
  )
);

create index ai_runs_user_idx on public.ai_runs (user_id, created_at desc) where user_id is not null;
create index ai_runs_guest_idx on public.ai_runs (guest_token) where guest_token is not null;
create index ai_runs_request_type_idx on public.ai_runs (request_type, created_at desc);

-- Deferred FKs from 0004/0005: an analysis points at the run that produced it.
alter table public.resume_analyses
  add constraint resume_analyses_ai_run_fk
  foreign key (ai_run_id) references public.ai_runs (id) on delete set null;

alter table public.match_analyses
  add constraint match_analyses_ai_run_fk
  foreign key (ai_run_id) references public.ai_runs (id) on delete set null;

create table public.agent_steps (
  id         uuid primary key default extensions.gen_random_uuid(),
  ai_run_id  uuid not null references public.ai_runs (id) on delete cascade,
  seq        int not null,
  -- Which specialised agent ran ("orchestrator", "resume", "job", "matching",
  -- "career", "knowledge").
  agent      text not null,
  capability public.ai_capability,
  tool       text,
  action     text not null,
  status     public.agent_step_status not null,
  -- A short, user-safe summary. Never the model's chain of thought, never raw
  -- resume text: this column is rendered in the UI and kept deliberately thin.
  detail     text,
  duration_ms int,
  created_at timestamptz not null default now(),

  unique (ai_run_id, seq),
  constraint agent_steps_detail_len check (detail is null or char_length(detail) <= 500)
);

create index agent_steps_run_idx on public.agent_steps (ai_run_id, seq);

-- ----------------------------------------------------------------------------
-- Assistant
-- ----------------------------------------------------------------------------

create table public.conversations (
  id         uuid primary key default extensions.gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  title      text,
  scope      public.conversation_scope not null default 'general',
  -- Scope anchors. A conversation opened from a job detail page carries that
  -- job, which is how the assistant answers "should I apply?" without the user
  -- restating which role they mean.
  job_id     uuid references public.jobs (id) on delete set null,
  resume_id  uuid references public.resumes (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint conversations_title_len check (title is null or char_length(title) <= 200),
  constraint conversations_scope_has_anchor check (
    (scope = 'general')
    or (scope = 'job' and job_id is not null)
    or (scope = 'resume' and resume_id is not null)
  )
);

create trigger conversations_set_updated_at
  before update on public.conversations
  for each row execute function public.set_updated_at();

create index conversations_user_idx on public.conversations (user_id, updated_at desc);

create table public.messages (
  id              uuid primary key default extensions.gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  role            public.message_role not null,
  content         text not null,
  -- Assistant messages link to the run behind them, so the trace panel opens
  -- from the message that actually caused it.
  ai_run_id       uuid references public.ai_runs (id) on delete set null,
  -- Citations as [{document_id, chunk_id, source_file, page_number, snippet}].
  -- Stored with the message because a citation must stay valid in the
  -- transcript even after the underlying corpus changes.
  citations       jsonb not null default '[]'::jsonb,
  created_at      timestamptz not null default now(),

  constraint messages_content_len check (char_length(content) between 1 and 20000),
  constraint messages_citations_is_array check (jsonb_typeof(citations) = 'array'),
  -- Only the assistant cites and only the assistant has a run.
  constraint messages_user_has_no_run check (role = 'assistant' or ai_run_id is null)
);

create index messages_conversation_idx on public.messages (conversation_id, created_at);

-- ----------------------------------------------------------------------------
-- RLS
--
-- Reads are the user's own. Writes to ai_runs and agent_steps are service-role
-- only: a user may inspect their trace but must not be able to author one, or
-- the trace would stop being evidence of anything.
-- ----------------------------------------------------------------------------

alter table public.ai_runs       enable row level security;
alter table public.agent_steps   enable row level security;
alter table public.conversations enable row level security;
alter table public.messages      enable row level security;

create policy "users read their own ai runs"
  on public.ai_runs for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "users read steps of their own ai runs"
  on public.agent_steps for select
  to authenticated
  using (exists (
    select 1 from public.ai_runs r
    where r.id = ai_run_id and r.user_id = (select auth.uid())
  ));

create policy "users manage their own conversations"
  on public.conversations for all
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "users read messages in their own conversations"
  on public.messages for select
  to authenticated
  using (exists (
    select 1 from public.conversations c
    where c.id = conversation_id and c.user_id = (select auth.uid())
  ));

create policy "users write messages in their own conversations"
  on public.messages for insert
  to authenticated
  with check (exists (
    select 1 from public.conversations c
    where c.id = conversation_id and c.user_id = (select auth.uid())
  ));
