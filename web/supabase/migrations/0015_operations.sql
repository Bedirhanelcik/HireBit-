-- ============================================================================
-- 0015_operations
--
-- What the log analyser reads and writes.
--
-- run_quality: per run, the numbers a run already produces about its own
--   quality (Critic rounds, removed claims, writing score before and after,
--   router fallback) and which agent failed with which code. Numbers and
--   labels only: no question, resume or output. A separate table so a
--   database without this migration still records the run itself.
--
-- ops_reports: each pass of the log analyser (findings, remedies applied and
--   whether they worked), so problems and fixes can be followed over time.
--
-- Both are written and read by the AI service only.
-- ============================================================================

create table public.run_quality (
  ai_run_id     uuid primary key references public.ai_runs (id) on delete cascade,
  quality       jsonb not null default '{}'::jsonb,
  failed_agents jsonb not null default '{}'::jsonb,
  created_at    timestamptz not null default now()
);

create table public.ops_reports (
  id            uuid primary key default extensions.gen_random_uuid(),
  created_at    timestamptz not null default now(),
  state         text not null,
  window_hours  real not null,
  finding_count int not null default 0,
  report        jsonb not null,

  constraint ops_reports_state_valid check (state in ('healthy', 'degraded', 'down'))
);

create index ops_reports_created_idx on public.ops_reports (created_at desc);

alter table public.run_quality enable row level security;
alter table public.ops_reports enable row level security;

revoke all on public.run_quality from anon, authenticated;
revoke all on public.ops_reports from anon, authenticated;
grant select, insert on public.run_quality to service_role;
grant select, insert on public.ops_reports to service_role;
