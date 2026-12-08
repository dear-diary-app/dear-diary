-- 0096: move the nightly lock/publish/unlock moment from 10:00 PM IST to 11:00 PM IST, with every tied reminder.
-- Writing 6:00 AM - 11:00 PM IST. Pages publish (partner can read) at 11:00 PM. Reminders +1h; /ask reminder 11:30 PM; song helper 10:50 PM.
-- Already-published pages are untouched. No rows are written by this migration.

create or replace function public.writing_open() returns boolean language sql stable
set search_path = public as $$
  select (now() at time zone 'Asia/Kolkata')::time >= time '06:00'
     and (now() at time zone 'Asia/Kolkata')::time <  time '23:00';
$$;

create or replace function public.publish_due_entries() returns integer language plpgsql security definer
set search_path = public as $$
declare n int;
begin
  update public.diary_entries
     set status = 'published', updated_at = now()
   where status = 'draft'
     and (entry_date < public.ist_today()
          or (entry_date = public.ist_today() and public.ist_time() >= time '23:00'));
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.enforce_entry_rules() returns trigger language plpgsql security definer
set search_path = public as $$
begin
  if TG_OP = 'INSERT' then
    if new.user_id is distinct from auth.uid() then raise exception 'entries belong to their author'; end if;
    if new.status <> 'draft' then raise exception 'new entries start as drafts'; end if;
    if new.entry_date <> public.ist_today() then raise exception 'entries can only be written for today'; end if;
    if not public.writing_open() then raise exception 'writing is closed (6 AM - 11 PM IST)'; end if;
    return new;
  elsif TG_OP = 'UPDATE' then
    -- Scheduler publish: draft -> published only when no user JWT is present.
    if new.status = 'published' and old.status = 'draft' then
      if auth.uid() is not null then raise exception 'entries publish automatically at 11 PM IST'; end if;
      return new;
    end if;
    if new.status is distinct from old.status then raise exception 'entry status cannot change'; end if;
    if old.status <> 'draft' then raise exception 'this entry is locked'; end if;
    if new.entry_date is distinct from old.entry_date or new.user_id is distinct from old.user_id then
      raise exception 'entries cannot be moved';
    end if;
    if new.entry_date <> public.ist_today() or not public.writing_open() then
      raise exception 'editing is closed (6 AM - 11 PM IST)';
    end if;
    return new;
  elsif TG_OP = 'DELETE' then
    if old.status <> 'draft' then raise exception 'this entry is locked'; end if;
    if not public.writing_open() then raise exception 'writing is closed (6 AM - 11 PM IST)'; end if;
    return old;
  end if;
  return null;
end $$;

create or replace function public.enforce_photo_rules() returns trigger language plpgsql security definer
set search_path = public as $$
declare e public.diary_entries;
begin
  if TG_OP = 'DELETE' then
    select * into e from public.diary_entries where id = old.entry_id;
  else
    select * into e from public.diary_entries where id = new.entry_id;
  end if;
  if e.id is null then raise exception 'entry not found'; end if;
  if e.status <> 'draft' then raise exception 'this entry is locked'; end if;
  if e.entry_date <> public.ist_today() or not public.writing_open() then
    raise exception 'photos can only change during writing hours (6 AM - 11 PM IST)';
  end if;
  return coalesce(new, old);
end $$;

alter policy photos_storage_select on storage.objects to authenticated
using (
  bucket_id = 'diary-photos' and (
    (storage.foldername(name))[1] = auth.uid()::text
    or exists (
      select 1 from public.entry_photos ph
      join public.diary_entries e on e.id = ph.entry_id
      where ph.storage_path = storage.objects.name
        and e.user_id = public.friend_id(auth.uid())
        and (storage.foldername(storage.objects.name))[1] = e.user_id::text
        and e.status = 'published'
        and (e.entry_date + time '23:00') at time zone 'Asia/Kolkata' <= now()
    )
  )
);

create or replace function public.apply_diary_auto_song(p_user uuid,p_song jsonb) returns text language plpgsql security definer set search_path=public as $$
declare oldsub text; oldclaims text; n int; outcome text;
begin
 perform pg_advisory_xact_lock(hashtext(p_user::text),hashtext(public.ist_today()::text));
 if public.ist_time()<time '22:50' or public.ist_time()>=time '23:00' then return 'outside_window';end if;
 if not exists(select from public.song_taste where user_id=p_user and enabled) then return 'disabled';end if;
 if exists(select from public.diary_auto_song_runs where user_id=p_user and day=public.ist_today() and result<>'retry')then return 'done';end if;
 if p_song is not null and (jsonb_typeof(p_song)<>'object' or not(p_song ?& array['id','name','artist','art','url']) or octet_length(p_song::text)>2000 or p_song->>'url' !~ '^https://[a-zA-Z0-9.-]+\.(apple|mzstatic)\.com/')then raise exception 'Invalid song';end if;
 oldsub:=current_setting('request.jwt.claim.sub',true);oldclaims:=current_setting('request.jwt.claims',true);
 perform set_config('request.jwt.claim.sub',p_user::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',p_user)::text,true);
 if not exists(select from public.diary_entries where user_id=p_user and entry_date=public.ist_today() and status='draft')then outcome:='no_page';
 elsif exists(select from public.diary_entries where user_id=p_user and entry_date=public.ist_today() and song is not null)then outcome:='already_set';
 elsif p_song is null then outcome:='no_match';
 else
  update public.diary_entries set song=p_song where user_id=p_user and entry_date=public.ist_today() and status='draft' and song is null;
  get diagnostics n=row_count;outcome:=case when n=1 then 'added' else 'already_set' end;
 end if;
 perform set_config('request.jwt.claim.sub',coalesce(oldsub,''),true);perform set_config('request.jwt.claims',coalesce(oldclaims,'{}'),true);
 insert into public.diary_auto_song_runs(user_id,day,result)values(p_user,public.ist_today(),outcome)on conflict(user_id,day)do update set result=excluded.result,updated_at=now();
 return outcome;
end$$;

create or replace function public.dispatch_diary_auto_song()returns void language plpgsql security definer set search_path=public as $$
declare secret text;
begin
 if public.ist_time()<time '22:50' or public.ist_time()>=time '23:00' then return;end if;
 select decrypted_secret into secret from vault.decrypted_secrets where name='diary_push_cron' limit 1;
 if secret is null then return;end if;
 perform net.http_post(url:='https://etkjcywiaiiphsrthxqe.supabase.co/functions/v1/diary-auto-song',headers:=jsonb_build_object('Content-Type','application/json','x-diary-cron',secret),body:='{}'::jsonb,timeout_milliseconds:=15000);
end$$;

create or replace function public.claim_diary_reminders(p_at timestamptz default now(), p_only uuid default null) returns table(subscription_id uuid,endpoint text,p256dh text,auth text,event text,day date)
language sql security definer set search_path=public as $$
 with clock as (select p_at at time zone 'Asia/Kolkata' as t),
 due as (
 select s.id,s.endpoint,s.p256dh,s.auth,e.event,c.t::date as day
 from push_subscriptions s cross join clock c
 cross join (values ('open',time '06:00'),('writing',time '22:00'),('lock',time '22:45'),('published',time '23:00'),('ask',time '23:30')) as e(event,at)
 left join app_settings a on a.user_id=s.user_id
 where (p_only is null or s.id=p_only) and c.t::time >= e.at and c.t::time < e.at + interval '10 minutes'
 and coalesce((a.notifications->>e.event)::boolean,e.event not in ('writing','ask'))
 and (e.event<>'ask' or not exists(select from chat_question_days q where q.sender_id=s.user_id and q.day=c.t::date))
 ), claimed as (
 insert into push_deliveries(subscription_id,event,day)
 select id,event,day from due on conflict do nothing returning subscription_id,event,day
 )
 select d.id,d.endpoint,d.p256dh,d.auth,d.event,d.day from due d join claimed c on c.subscription_id=d.id and c.event=d.event and c.day=d.day;
$$;

create or replace function public.claim_android_reminders(p_at timestamptz default now()) returns table(token text,user_id uuid,event text,day date) language sql security definer set search_path=public as $$
with clock as(select p_at at time zone 'Asia/Kolkata' as t),due as(
 select s.token,s.user_id,e.event,c.t::date as day from android_push_tokens s cross join clock c
 cross join(values('open',time '06:00'),('writing',time '22:00'),('lock',time '22:45'),('published',time '23:00'),('ask',time '23:30'))e(event,at)
 left join app_settings a on a.user_id=s.user_id
 where c.t::time>=e.at and c.t::time<e.at+interval '10 minutes' and coalesce((a.notifications->>e.event)::boolean,e.event not in ('writing','ask'))
 and (e.event<>'ask' or not exists(select from chat_question_days q where q.sender_id=s.user_id and q.day=c.t::date))
),claimed as(insert into android_push_deliveries select token,event,day from due on conflict do nothing returning *)
select d.* from due d join claimed c using(token,event,day);
$$;

create or replace function public.activity_generate_reminders(p_at timestamptz default now())returns integer language plpgsql security definer set search_path=public as $$
declare r record;n integer:=0;local_clock timestamp:=p_at at time zone 'Asia/Kolkata';begin
 delete from public.activity_notices where created_at<clock_timestamp()-interval '30 days';
 delete from public.activity_online_cooldowns where last_at<clock_timestamp()-interval '1 day';
 for r in select p.id,e.event from public.profiles p cross join(values('open',time '06:00'),('writing',time '22:00'),('lock',time '22:45'),('published',time '23:00'),('ask',time '23:30'))e(event,at)
 where local_clock::time>=e.at and local_clock::time<e.at+interval '10 minutes'and public.activity_enabled(p.id,'reminder',e.event)
 and(e.event<>'ask'or not exists(select from public.chat_question_days q where q.sender_id=p.id and q.day=local_clock::date))loop
 if public.activity_add(r.id,null,'reminder',local_clock::date||':'||r.event,null,null,r.event)is not null then n:=n+1;end if;
 end loop;return n;end$$;

-- Cron: publish at 11:00 PM IST (17:30 UTC); song helper 10:50-10:59 PM IST (17:20-17:29 UTC).
select cron.alter_job((select jobid from cron.job where jobname='publish-due-entries'),schedule:='30 17 * * *');
select cron.alter_job((select jobid from cron.job where jobname='diary-auto-song'),schedule:='20-29 17 * * *');
