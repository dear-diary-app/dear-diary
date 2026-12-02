-- Time capsule: author-only timed messages delivered to the linked friend after a chosen absence.
-- Tables are service-role only; every client read/write goes through the functions below so the
-- secrecy and delivery rules live in the database, never in the UI.

create table public.capsule_state(
 user_id uuid primary key references public.profiles(id) on delete cascade,
 duration_months int not null default 3 check(duration_months in(1,2,3,6,12)),
 armed boolean not null default false,
 last_seen timestamptz not null default now(),
 delivered_at timestamptz,
 alert3_sent boolean not null default false,
 alert1_sent boolean not null default false,
 created_at timestamptz not null default now()
);
alter table public.capsule_state enable row level security;
revoke all on public.capsule_state from public,anon,authenticated;
grant all on public.capsule_state to service_role;

create table public.capsule_messages(
 id uuid primary key,
 user_id uuid not null references public.profiles(id) on delete cascade,
 body text not null default '' check(char_length(body)<=20000),
 images jsonb not null default '[]'::jsonb,
 song jsonb,
 position int not null default 0,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index capsule_messages_author on public.capsule_messages(user_id,position,created_at);
alter table public.capsule_messages enable row level security;
revoke all on public.capsule_messages from public,anon,authenticated;
grant all on public.capsule_messages to service_role;

-- Replies belong to the recipient alone. No function ever reads them for the author.
create table public.capsule_replies(
 id uuid primary key default gen_random_uuid(),
 message_id uuid not null references public.capsule_messages(id) on delete cascade,
 user_id uuid not null references public.profiles(id) on delete cascade,
 body text not null check(char_length(body)between 1 and 4000),
 created_at timestamptz not null default now()
);
create index capsule_replies_message on public.capsule_replies(message_id,created_at);
alter table public.capsule_replies enable row level security;
revoke all on public.capsule_replies from public,anon,authenticated;
grant all on public.capsule_replies to service_role;

create table public.capsule_cleanup(path text primary key);
alter table public.capsule_cleanup enable row level security;
revoke all on public.capsule_cleanup from public,anon,authenticated;
grant all on public.capsule_cleanup to service_role;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)values('capsule-media','capsule-media',false,5242880,array['image/jpeg']) on conflict(id) do update set public=false,file_size_limit=5242880,allowed_mime_types=array['image/jpeg'];

-- Presence anchor for the timer. Opening the app resets the countdown; leaving restarts it.
create function public.capsule_touch()returns void language plpgsql security definer set search_path=public as $$
begin if auth.uid()is null then return;end if;
 update public.capsule_state set last_seen=clock_timestamp(),alert3_sent=false,alert1_sent=false where user_id=auth.uid();
end$$;

create function public.capsule_state_get()returns jsonb language plpgsql security definer set search_path=public as $$
declare uid uuid:=auth.uid();s public.capsule_state;
begin if uid is null then raise insufficient_privilege;end if;
 select * into s from public.capsule_state where user_id=uid;
 if s.user_id is null then return jsonb_build_object('armed',false,'duration_months',3,'last_seen',null,'delivered_at',null,'messages',0);end if;
 return jsonb_build_object('armed',s.armed,'duration_months',s.duration_months,'last_seen',s.last_seen,'delivered_at',s.delivered_at,'messages',(select count(*)from public.capsule_messages where user_id=uid));
end$$;

create function public.capsule_save(p_duration_months int,p_armed boolean)returns void language plpgsql security definer set search_path=public as $$
declare uid uuid:=auth.uid();
begin if uid is null then raise insufficient_privilege;end if;
 if p_duration_months not in(1,2,3,6,12)then raise exception 'Invalid duration';end if;
 insert into public.capsule_state(user_id,duration_months,armed,last_seen)values(uid,p_duration_months,coalesce(p_armed,false),clock_timestamp())
 on conflict(user_id)do update set duration_months=p_duration_months,armed=coalesce(p_armed,false),last_seen=clock_timestamp(),alert3_sent=false,alert1_sent=false;
end$$;

create function public.capsule_list()returns jsonb language plpgsql security definer set search_path=public as $$
declare uid uuid:=auth.uid();
begin if uid is null then raise insufficient_privilege;end if;
 return coalesce((select jsonb_agg(to_jsonb(x)order by x.position,x.created_at)from(select id,body,images,song,position,created_at,updated_at from public.capsule_messages where user_id=uid)x),'[]'::jsonb);
end$$;

create function public.capsule_message_save(p_id uuid,p_body text,p_images jsonb,p_song jsonb,p_position int)returns uuid language plpgsql security definer set search_path=public as $$
declare uid uuid:=auth.uid();
begin if uid is null then raise insufficient_privilege;end if;
 if p_id is null then raise exception 'Invalid message';end if;
 if exists(select from public.capsule_messages where id=p_id and user_id<>uid)then raise exception 'Invalid message';end if;
 if char_length(coalesce(p_body,''))>20000 then raise exception 'Message is too long';end if;
 if coalesce(p_position,0)<0 or p_position>200 then raise exception 'Invalid position';end if;
 if p_images is not null and(jsonb_typeof(p_images)is distinct from 'array'or jsonb_array_length(p_images)>3 or exists(select from jsonb_array_elements_text(p_images)e where e not like uid::text||'/%' or e !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$'))then raise exception 'Invalid images';end if;
 if p_song is not null and(jsonb_typeof(p_song)is distinct from 'object'or char_length(p_song::text)>2000)then raise exception 'Invalid song';end if;
 insert into public.capsule_messages(id,user_id,body,images,song,position)values(p_id,uid,coalesce(p_body,''),coalesce(p_images,'[]'::jsonb),p_song,coalesce(p_position,0))
 on conflict(id)do update set body=excluded.body,images=excluded.images,song=excluded.song,position=excluded.position,updated_at=clock_timestamp();
 return p_id;
end$$;

create function public.capsule_message_delete(p_id uuid)returns void language plpgsql security definer set search_path=public as $$
declare uid uuid:=auth.uid();imgs jsonb;
begin if uid is null then raise insufficient_privilege;end if;
 delete from public.capsule_messages where id=p_id and user_id=uid returning images into imgs;
 if imgs is not null then insert into public.capsule_cleanup(path)select e from jsonb_array_elements_text(imgs)e on conflict do nothing;end if;
end$$;

-- Recipient side: nothing exists for them until delivered_at is set.
create function public.capsule_delivered()returns timestamptz language sql stable security definer set search_path=public as $$
 select delivered_at from public.capsule_state where user_id=public.friend_id(auth.uid())and delivered_at is not null;
$$;

create function public.capsule_read()returns jsonb language plpgsql security definer set search_path=public as $$
declare uid uuid:=auth.uid();author uuid;
begin if uid is null then raise insufficient_privilege;end if;
 author:=public.friend_id(uid);
 if author is null or not exists(select from public.capsule_state where user_id=author and delivered_at is not null)then return '[]'::jsonb;end if;
 return coalesce((select jsonb_agg(to_jsonb(x)order by x.position,x.created_at)from(select id,body,images,song,position,created_at,updated_at from public.capsule_messages where user_id=author)x),'[]'::jsonb);
end$$;

create function public.capsule_reply(p_message_id uuid,p_body text)returns uuid language plpgsql security definer set search_path=public as $$
declare uid uuid:=auth.uid();m public.capsule_messages;rid uuid;
begin if uid is null then raise insufficient_privilege;end if;
 select * into m from public.capsule_messages where id=p_message_id;
 if m.id is null or public.friend_id(m.user_id)<>uid or not exists(select from public.capsule_state where user_id=m.user_id and delivered_at is not null)then raise exception 'Message unavailable';end if;
 if char_length(coalesce(p_body,''))not between 1 and 4000 then raise exception 'Reply is too long';end if;
 insert into public.capsule_replies(message_id,user_id,body)values(p_message_id,uid,p_body)returning id into rid;
 return rid;
end$$;

create function public.capsule_replies()returns jsonb language plpgsql security definer set search_path=public as $$
declare uid uuid:=auth.uid();
begin if uid is null then raise insufficient_privilege;end if;
 return coalesce((select jsonb_agg(to_jsonb(x)order by x.created_at)from(select message_id,body,created_at from public.capsule_replies where user_id=uid)x),'[]'::jsonb);
end$$;

-- One global timer per author: absence past the chosen duration delivers everything together.
-- Reminders to the author 3 days and 1 day before sending; delivery is idempotent and push loss
-- never loses the message, because delivered_at flips first and the reader works without the push.
create function public.capsule_tick()returns void language plpgsql security definer set search_path=public as $$
declare secret text;r record;
begin
 select decrypted_secret into secret from vault.decrypted_secrets where name='diary_push_cron'limit 1;
 for r in select s.user_id,s.duration_months,s.last_seen,s.alert3_sent,s.alert1_sent from public.capsule_state s where s.armed and s.delivered_at is null and exists(select from public.capsule_messages m where m.user_id=s.user_id)loop
  if clock_timestamp()-r.last_seen>=make_interval(months=>r.duration_months)then
   update public.capsule_state set delivered_at=clock_timestamp() where user_id=r.user_id and delivered_at is null;
   if secret is not null then perform net.http_post(url:='https://etkjcywiaiiphsrthxqe.supabase.co/functions/v1/send-capsule-push',headers:=jsonb_build_object('Content-Type','application/json','x-diary-cron',secret),body:=jsonb_build_object('kind','delivered','uid',r.user_id),timeout_milliseconds:=10000);end if;
  elsif not r.alert3_sent and clock_timestamp()-r.last_seen>=make_interval(months=>r.duration_months)-interval '3 days'then
   update public.capsule_state set alert3_sent=true where user_id=r.user_id;
   if secret is not null then perform net.http_post(url:='https://etkjcywiaiiphsrthxqe.supabase.co/functions/v1/send-capsule-push',headers:=jsonb_build_object('Content-Type','application/json','x-diary-cron',secret),body:=jsonb_build_object('kind','reminder','uid',r.user_id,'days',3),timeout_milliseconds:=10000);end if;
  elsif not r.alert1_sent and clock_timestamp()-r.last_seen>=make_interval(months=>r.duration_months)-interval '1 day'then
   update public.capsule_state set alert1_sent=true where user_id=r.user_id;
   if secret is not null then perform net.http_post(url:='https://etkjcywiaiiphsrthxqe.supabase.co/functions/v1/send-capsule-push',headers:=jsonb_build_object('Content-Type','application/json','x-diary-cron',secret),body:=jsonb_build_object('kind','reminder','uid',r.user_id,'days',1),timeout_milliseconds:=10000);end if;
  end if;
 end loop;
 if secret is not null and exists(select from public.capsule_cleanup)then perform net.http_post(url:='https://etkjcywiaiiphsrthxqe.supabase.co/functions/v1/capsule-media',headers:=jsonb_build_object('Content-Type','application/json','x-diary-cron',secret),body:='{}'::jsonb,timeout_milliseconds:=10000);end if;
end$$;

revoke all on function public.capsule_touch(),public.capsule_state_get(),public.capsule_save(int,boolean),public.capsule_list(),public.capsule_message_save(uuid,text,jsonb,jsonb,int),public.capsule_message_delete(uuid),public.capsule_delivered(),public.capsule_read(),public.capsule_reply(uuid,text),public.capsule_replies(),public.capsule_tick()from public,anon,authenticated;
grant execute on function public.capsule_touch(),public.capsule_state_get(),public.capsule_save(int,boolean),public.capsule_list(),public.capsule_message_save(uuid,text,jsonb,jsonb,int),public.capsule_message_delete(uuid),public.capsule_delivered(),public.capsule_read(),public.capsule_reply(uuid,text),public.capsule_replies()to authenticated;

select cron.schedule('capsule-tick','*/15 * * * *','select public.capsule_tick()');
