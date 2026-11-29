-- STAGED ONLY. Activity starts at installation, with no historical backfill.
create table public.activity_notices(
 id uuid primary key default gen_random_uuid(),recipient_id uuid not null references public.profiles(id)on delete cascade,
 actor_id uuid references public.profiles(id)on delete cascade,kind text not null check(kind in('online','instant','story','feed','reminder')),
 source_key text not null,target_id uuid,story_expires timestamptz,subtype text not null default '',
 created_at timestamptz not null default clock_timestamp(),read_at timestamptz,push_claimed_at timestamptz,
 unique(recipient_id,kind,source_key));
create index activity_recipient_time on public.activity_notices(recipient_id,created_at desc,id desc);
alter table public.activity_notices enable row level security;
revoke all on public.activity_notices from public,anon,authenticated;
grant all on public.activity_notices to service_role;
create function public.activity_enabled(p_user uuid,p_kind text,p_subtype text default '')returns boolean language sql stable security definer set search_path=public as $$
 select case when p_kind='online'then coalesce((notifications->>'onlineActivity')::boolean,false)
 when p_kind='instant'then coalesce((notifications->>'instantActivity')::boolean,false)
 when p_kind='story'then coalesce((notifications->>'storyActivity')::boolean,false)
 when p_kind='feed'then coalesce((notifications->>'feed')::boolean,true)
 when p_kind='reminder'then coalesce((notifications->>p_subtype)::boolean,p_subtype not in('writing','ask'))else false end
 from (select (select notifications from public.app_settings where user_id=p_user)as notifications)s;
$$;
create function public.activity_add(p_recipient uuid,p_actor uuid,p_kind text,p_key text,p_target uuid default null,p_expires timestamptz default null,p_subtype text default '')returns uuid language plpgsql security definer set search_path=public as $$
declare nid uuid;secret text;
begin
 if p_recipient is null or not public.activity_enabled(p_recipient,p_kind,p_subtype)then return null;end if;
 if p_actor is not null and public.friend_id(p_actor)is distinct from p_recipient then return null;end if;
 perform pg_advisory_xact_lock(hashtextextended(p_recipient::text,86));
 insert into public.activity_notices(recipient_id,actor_id,kind,source_key,target_id,story_expires,subtype)values(p_recipient,p_actor,p_kind,p_key,p_target,p_expires,p_subtype)on conflict do nothing returning id into nid;
 delete from public.activity_notices where recipient_id=p_recipient and(id in(select id from public.activity_notices where recipient_id=p_recipient order by created_at desc,id desc offset 200)or created_at<clock_timestamp()-interval '30 days');
 if nid is not null and p_kind in('online','instant','story')then
 begin select decrypted_secret into secret from vault.decrypted_secrets where name='diary_push_cron'limit 1;
 if secret is not null then perform net.http_post(url:='https://etkjcywiaiiphsrthxqe.supabase.co/functions/v1/send-activity-push',headers:=jsonb_build_object('Content-Type','application/json','x-diary-cron',secret),body:=jsonb_build_object('id',nid),timeout_milliseconds:=10000);end if;
 exception when others then null;end;
 end if;return nid;
end$$;
create function public.activity_source_event()returns trigger language plpgsql security definer set search_path=public as $$
declare item uuid;owner uuid;actor uuid;key text;event text;
begin
 if tg_table_name='instant_archive'then
 if new.reaction is null or new.reaction is not distinct from old.reaction then return new;end if;
 perform public.activity_add(new.sender_id,public.friend_id(new.sender_id),'instant',new.id::text,new.id);return new;
 elsif tg_table_name in('story_reactions','post_story_reactions','story_item_reactions')then
 if tg_op='UPDATE'and new.emoji is not distinct from old.emoji then return new;end if;
 perform public.activity_add(new.owner_id,new.reactor_id,'story',tg_table_name||':'||new.owner_id||':'||new.reactor_id||':'||new.story_expires_at,null,new.story_expires_at,tg_table_name);return new;
 elsif tg_table_name in('feed_reactions','feed_comments')then
 -- Inbox observes every source, independent of the existing push worker's 30s noise limit.
 if tg_table_name='feed_reactions'and tg_op='UPDATE'and to_jsonb(new)->>'emoji' is not distinct from to_jsonb(old)->>'emoji' then return new;end if;
 owner:=public.friend_id(new.user_id);if owner is null or not exists(select from public.feed_posts where id=new.post_id and owner in(owner_id,partner_id))then return new;end if;
 event:=case when tg_table_name='feed_reactions'then 'reaction'else 'comment'end;
 key:=event||':'||new.post_id||':'||case when event='reaction'then new.user_id::text else to_jsonb(new)->>'id'end;
 perform public.activity_add(owner,new.user_id,'feed',key,new.post_id,null,event);return new;
 elsif tg_table_name='push_deliveries'then
 select user_id into owner from public.push_subscriptions where id=new.subscription_id;event:=new.event;
 elsif tg_table_name='android_push_deliveries'then
 select user_id into owner from public.android_push_tokens where token=new.token;event:=new.event;
 end if;
 if owner is not null then perform public.activity_add(owner,null,'reminder',new.day||':'||event,null,null,event);end if;return new;
end$$;
create trigger activity_instant after update of reaction on public.instant_archive for each row execute function public.activity_source_event();
create trigger activity_story after insert or update on public.story_reactions for each row execute function public.activity_source_event();
create trigger activity_post_story after insert or update on public.post_story_reactions for each row execute function public.activity_source_event();
create trigger activity_story_item after insert or update on public.story_item_reactions for each row execute function public.activity_source_event();
create trigger activity_feed_reaction after insert or update on public.feed_reactions for each row execute function public.activity_source_event();
create trigger activity_feed_comment after insert on public.feed_comments for each row execute function public.activity_source_event();
create trigger activity_web_reminder after insert on public.push_deliveries for each row execute function public.activity_source_event();
create trigger activity_native_reminder after insert on public.android_push_deliveries for each row execute function public.activity_source_event();
-- Cooldown survives inbox trimming and mark-as-read.
create table public.activity_online_cooldowns(recipient_id uuid not null references public.profiles(id)on delete cascade,actor_id uuid not null references public.profiles(id)on delete cascade,last_at timestamptz not null,primary key(recipient_id,actor_id));
alter table public.activity_online_cooldowns enable row level security;revoke all on public.activity_online_cooldowns from public,anon,authenticated;grant all on public.activity_online_cooldowns to service_role;
-- Trigger sees an offline-to-online lease insertion, not every heartbeat or second device.
create function public.activity_presence()returns trigger language plpgsql security definer set search_path=public as $$
declare recipient uuid;eligible boolean:=false;
begin
 if new.expires_at<=clock_timestamp()or exists(select from public.chat_presence_sessions where user_id=new.user_id and session_id<>new.session_id and expires_at>clock_timestamp())then return new;end if;
 recipient:=public.friend_id(new.user_id);if recipient is null or not public.activity_enabled(recipient,'online')then return new;end if;
 perform pg_advisory_xact_lock(hashtextextended(recipient::text,86));
 insert into public.activity_online_cooldowns values(recipient,new.user_id,clock_timestamp())on conflict(recipient_id,actor_id)do update set last_at=excluded.last_at where activity_online_cooldowns.last_at<=clock_timestamp()-interval '30 minutes' returning true into eligible;
 if eligible then perform public.activity_add(recipient,new.user_id,'online',gen_random_uuid()::text);end if;return new;
end$$;
create trigger activity_online after insert on public.chat_presence_sessions for each row execute function public.activity_presence();
create function public.activity_list()returns jsonb language plpgsql security definer set search_path=public as $$
declare uid uuid:=auth.uid();begin if uid is null then raise insufficient_privilege;end if;
 return coalesce((select jsonb_agg(to_jsonb(x)order by created_at desc,id desc)from(select id,kind,subtype,created_at,read_at from public.activity_notices where recipient_id=uid and created_at>clock_timestamp()-interval '30 days'and(actor_id is null or public.friend_id(uid)=actor_id)order by created_at desc,id desc limit 200)x),'[]');end$$;
create function public.activity_read(p_id uuid default null)returns void language plpgsql security definer set search_path=public as $$begin if auth.uid()is null then raise insufficient_privilege;end if;update public.activity_notices set read_at=coalesce(read_at,clock_timestamp())where recipient_id=auth.uid()and(p_id is null or id=p_id);end$$;
create function public.activity_open(p_id uuid)returns text language plpgsql security definer set search_path=public as $$
declare n public.activity_notices;uid uuid:=auth.uid();route text;
begin
 if uid is null then raise insufficient_privilege;end if;select * into n from public.activity_notices where id=p_id and recipient_id=uid and created_at>clock_timestamp()-interval '30 days';
 if n.id is null or(n.actor_id is not null and public.friend_id(uid)is distinct from n.actor_id)then return null;end if;
 if n.kind='instant'and exists(select from public.instant_archive where id=n.target_id and sender_id=uid)then route:='/chat?instants=gallery';
 elsif n.kind='feed'and exists(select from public.feed_posts where id=n.target_id and uid in(owner_id,partner_id))then route:='/?post='||n.target_id;
 elsif n.kind='story'and(exists(select from public.story_items where user_id=uid and expires_at=n.story_expires and expires_at>clock_timestamp())or exists(select from public.stories where user_id=uid and expires_at=n.story_expires and expires_at>clock_timestamp())or exists(select from public.post_stories where user_id=uid and expires_at=n.story_expires and expires_at>clock_timestamp()))then route:='/?story='||uid||'&expires='||replace(n.story_expires::text,'+','%2B');
 elsif n.kind='online'then route:='/chat';elsif n.kind='reminder'then route:=case when n.subtype='ask'then '/chat'else '/'end;end if;
 update public.activity_notices set read_at=coalesce(read_at,clock_timestamp())where id=n.id;return route;
end$$;
revoke all on function public.activity_enabled(uuid,text,text),public.activity_add(uuid,uuid,text,text,uuid,timestamptz,text),public.activity_source_event(),public.activity_presence(),public.activity_list(),public.activity_read(uuid),public.activity_open(uuid)from public,anon,authenticated;
grant execute on function public.activity_list(),public.activity_read(uuid),public.activity_open(uuid)to authenticated;
grant execute on function public.activity_enabled(uuid,text,text)to service_role;
-- Called by the existing reminder cron even for an account without a push token.
create function public.activity_generate_reminders(p_at timestamptz default now())returns integer language plpgsql security definer set search_path=public as $$
declare r record;n integer:=0;local_clock timestamp:=p_at at time zone 'Asia/Kolkata';begin
 delete from public.activity_notices where created_at<clock_timestamp()-interval '30 days';
 delete from public.activity_online_cooldowns where last_at<clock_timestamp()-interval '1 day';
 for r in select p.id,e.event from public.profiles p cross join(values('open',time '06:00'),('writing',time '21:00'),('lock',time '21:45'),('published',time '22:00'),('ask',time '23:00'))e(event,at)
 where local_clock::time>=e.at and local_clock::time<e.at+interval '10 minutes'and public.activity_enabled(p.id,'reminder',e.event)
 and(e.event<>'ask'or not exists(select from public.chat_question_days q where q.sender_id=p.id and q.day=local_clock::date))loop
 if public.activity_add(r.id,null,'reminder',local_clock::date||':'||r.event,null,null,r.event)is not null then n:=n+1;end if;
 end loop;return n;end$$;
revoke all on function public.activity_generate_reminders(timestamptz)from public,anon,authenticated;grant execute on function public.activity_generate_reminders(timestamptz)to service_role;
-- Re-check current preference, pair and source before each provider dispatch.
create function public.activity_push_allowed(p_id uuid)returns boolean language sql stable security definer set search_path=public as $$
 select exists(select from public.activity_notices n where n.id=p_id and n.created_at>clock_timestamp()-interval '2 minutes'and public.activity_enabled(n.recipient_id,n.kind,n.subtype)and public.friend_id(n.recipient_id)=n.actor_id and(
 n.kind='online'or(n.kind='instant'and exists(select from public.instant_archive a where a.id=n.target_id and a.sender_id=n.recipient_id))or(n.kind='story'and n.story_expires>clock_timestamp()and(exists(select from public.story_items where user_id=n.recipient_id and expires_at=n.story_expires)or exists(select from public.stories where user_id=n.recipient_id and expires_at=n.story_expires)or exists(select from public.post_stories where user_id=n.recipient_id and expires_at=n.story_expires)))));
$$;
revoke all on function public.activity_push_allowed(uuid)from public,anon,authenticated;grant execute on function public.activity_push_allowed(uuid)to service_role;
-- Atomic claim to avoid duplicate push jobs. No private content is returned.
create function public.activity_claim_push(p_id uuid)returns setof public.activity_notices language sql security definer set search_path=public as $$
 update public.activity_notices n set push_claimed_at=clock_timestamp()where id=p_id and push_claimed_at is null and created_at>clock_timestamp()-interval '2 minutes'and kind in('online','instant','story')and public.activity_push_allowed(n.id) returning n.*;
$$;
revoke all on function public.activity_claim_push(uuid)from public,anon,authenticated;grant execute on function public.activity_claim_push(uuid)to service_role;
