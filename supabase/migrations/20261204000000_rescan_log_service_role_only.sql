-- rescan_log is written and read only by the service role (the weekly rescan
-- function and operators). Remove the anonymous read policy; with RLS enabled
-- and no policy, anon/authenticated roles see no rows.

alter table public.rescan_log enable row level security;

drop policy if exists "rescan_log_read_anon" on public.rescan_log;
