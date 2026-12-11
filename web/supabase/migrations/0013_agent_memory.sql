-- ============================================================================
-- 0013_agent_memory
--
-- A schema for LangGraph's own tables (checkpoints and the memory store). The
-- AI service creates the tables on start. Supabase exposes only `public`
-- through its API, and the grants below keep it that way even if that
-- setting changes: conversations are read by the service and nobody else.
-- ============================================================================

create schema if not exists agent_memory;
revoke all on schema agent_memory from public, anon, authenticated;
grant usage, create on schema agent_memory to service_role;
