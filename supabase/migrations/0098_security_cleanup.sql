-- Post-audit cleanup (Jan 1 2027). Two things only, neither visible to the app.
-- 1. Remove the two leftover QA auth accounts from Dec 2. They were inserted straight into
--    auth.users (raw_app_meta_data null), so GoTrue could never load them; no profile, no rows.
delete from auth.users where email in ('da-2d38c165@x.invalid','db-2d38c165@x.invalid');
-- 2. friend_id was executable by the anonymous role through the default PUBLIC grant.
--    It is only ever called by signed-in users (RLS policies) and by service-role functions.
revoke execute on function public.friend_id(uuid) from public, anon;
grant execute on function public.friend_id(uuid) to authenticated, service_role;
