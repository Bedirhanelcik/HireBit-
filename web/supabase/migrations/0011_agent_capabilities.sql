-- ============================================================================
-- 0011_agent_capabilities
--
-- Two capabilities for people who do not have a resume yet: the interview that
-- gathers what they have done, and the first resume written from it.
--
-- `add value` may run inside a transaction, but the new value cannot be used
-- until that transaction commits, so nothing else belongs in this file.
-- ============================================================================

alter type public.ai_capability add value if not exists 'competency_interview';
alter type public.ai_capability add value if not exists 'resume_creation';
