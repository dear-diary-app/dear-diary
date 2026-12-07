-- A "friend is free" alert now requires an explicit notify intent carried by the write itself, so only a deliberate set of one's own status to Free can notify the friend.
-- Deliberate paths: the in-app status dialog (set_own_status) and a confirmed widget tap (status_widget_call with p_notify=true).
-- App opens, widget syncs/refreshes, and every other chat_status write stay silent. Same-value re-saves were already silent.

-- 1. The alert trigger asks for the write's notify intent (transaction-local setting) before it does anything else.
create or replace function public.chat_status_free_notify() returns trigger language plpgsql security definer set search_path=public as $$
declare recipient uuid; secret text; event_id uuid;
begin
 if lower(btrim(old.status))='free' or lower(btrim(new.status))<>'free' then return new;end if;
 if current_setting('app.notify_free',true) is distinct from 'on' then return new;end if;
 recipient:=public.friend_id(new.user_id);
 if recipient is null or not exists(select 1 from public.app_settings a where a.user_id=recipient and a.notifications->'friendFree'='true'::jsonb and a.notifications->'chat' is distinct from 'false'::jsonb)then return new;end if;
 -- An outbox ID gives overlapping/replayed HTTP calls only one dispatch attempt.
 insert into public.chat_status_alerts(sender_id,recipient_id)values(new.user_id,recipient)returning id into event_id;
 begin
  select decrypted_secret into secret from vault.decrypted_secrets where name='diary_push_cron' limit 1;
  if secret is not null then perform net.http_post(url:='https://etkjcywiaiiphsrthxqe.supabase.co/functions/v1/send-status-push',headers:=jsonb_build_object('Content-Type','application/json','x-diary-cron',secret),body:=jsonb_build_object('id',event_id),timeout_milliseconds:=10000);end if;
 exception when others then null;end;
 delete from public.chat_status_alerts where created_at<now()-interval '7 days';
 return new;
end$$;
revoke all on function public.chat_status_free_notify() from public,anon,authenticated;

-- 2. In-app status save: always the person's own deliberate choice in the dialog, so it carries notify intent.
create function public.set_own_status(p_status text) returns jsonb language plpgsql security definer set search_path=public as $$
declare who uuid:=auth.uid();value text;
begin
 if who is null then raise insufficient_privilege;end if;
 value:=btrim(regexp_replace(coalesce(p_status,''),'[[:cntrl:]]',' ','g'));
 perform set_config('app.notify_free','on',true);
 insert into public.chat_status(user_id,status)values(who,value)on conflict(user_id)do update set status=excluded.status;
 return jsonb_build_object('ok',true,'status',value);
end$$;
revoke all on function public.set_own_status(text) from public,anon;
grant execute on function public.set_own_status(text) to authenticated;

-- 3. Widget taps carry notify intent only when the native widget confirms a Free tap and asks for it. Plain syncs and older apps stay silent.
drop function public.status_widget_call(text,text);
create function public.status_widget_call(p_token text,p_status text,p_notify boolean default false)returns jsonb language plpgsql security definer set search_path=public as $$
declare device public.status_widget_devices;friend uuid;mine text;theirs text;value text;lbl text[];
begin
 if p_token is null or p_token!~'^[a-f0-9]{64}$' then raise insufficient_privilege;end if;
 select * into device from public.status_widget_devices where token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex')for update;
 if not found or device.expires_at<=now()then raise insufficient_privilege;end if;
 friend:=public.friend_id(device.user_id);if friend is null then raise insufficient_privilege;end if;
 lbl:=coalesce((select labels from public.status_widget_buttons where user_id=device.user_id),array['Free','Busy','Working']);
 if p_status is not null then
  value:=(select c from unnest(lbl)c where c=p_status);
  if value is null then raise exception 'Invalid status';end if;
  if device.last_set_at is not null and device.last_set_at>now()-interval '2 seconds' then raise exception 'Too fast';end if;
  if p_notify then perform set_config('app.notify_free','on',true);end if;
  insert into public.chat_status(user_id,status)values(device.user_id,value)on conflict(user_id)do update set status=excluded.status;
  update public.status_widget_devices set last_set_at=now()where token_hash=device.token_hash;
 end if;
 update public.status_widget_devices set expires_at=now()+interval '90 days'where token_hash=device.token_hash;
 select public.status_widget_label(status)into mine from public.chat_status where user_id=device.user_id;
 select public.status_widget_label(status)into theirs from public.chat_status where user_id=friend;
 return jsonb_build_object('ok',true,'me',coalesce(mine,''),'friend',coalesce(theirs,''),'buttons',to_jsonb(lbl));
end$$;
revoke all on function public.status_widget_call(text,text,boolean) from public,anon,authenticated;
grant execute on function public.status_widget_call(text,text,boolean) to service_role;
