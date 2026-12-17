-- STINGER intentionally has no application-level per-user command quotas.
-- Remove the temporary limiter introduced in 202612050004.
drop function if exists public.ksi_consume_command_limit(uuid, text, integer, integer);
drop table if exists public.ksi_command_rate_limits;
