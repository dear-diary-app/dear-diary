-- Same visible window and audience filter as activity_list; service role only.
create function public.activity_badge_snapshot(p_uid uuid) returns jsonb language sql security definer set search_path=public as $$
 select jsonb_build_object('count',(select count(*) from (select read_at from public.activity_notices where recipient_id=p_uid and created_at>clock_timestamp()-interval '30 days' and(actor_id is null or public.friend_id(p_uid)=actor_id) order by created_at desc,id desc limit 200)n where read_at is null),'at',floor(extract(epoch from clock_timestamp())*1000)::bigint);
$$;
revoke all on function public.activity_badge_snapshot(uuid) from public,anon,authenticated;
grant execute on function public.activity_badge_snapshot(uuid) to service_role;
create function public.activity_badge_self() returns jsonb language plpgsql security definer set search_path=public as $$begin if auth.uid() is null then raise insufficient_privilege;end if;return public.activity_badge_snapshot(auth.uid());end$$;
revoke all on function public.activity_badge_self() from public,anon;
grant execute on function public.activity_badge_self() to authenticated;
