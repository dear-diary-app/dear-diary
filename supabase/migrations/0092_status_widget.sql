-- Home screen status widget. A narrow device capability: it can only read the two status names and set the owner's own status
-- to Free, Busy or Working. Never a diary, chat or session token.
create table public.status_widget_devices(
 token_hash text primary key check(token_hash~'^[a-f0-9]{64}$'),
 user_id uuid not null references public.profiles(id)on delete cascade,
 expires_at timestamptz not null default now()+interval '90 days',
 last_set_at timestamptz
);
alter table public.status_widget_devices enable row level security;
revoke all on public.status_widget_devices from public,anon,authenticated;

create function public.status_widget_enable(p_token text)returns jsonb language plpgsql security definer set search_path=public as $$declare who uuid:=auth.uid();begin
 if who is null or p_token is null or p_token!~'^[a-f0-9]{64}$' then raise insufficient_privilege;end if;
 if public.friend_id(who)is null then raise insufficient_privilege;end if;
 delete from public.status_widget_devices where user_id=who and expires_at<now();
 if(select count(*)from public.status_widget_devices where user_id=who)>=10 then raise exception 'Too many widget devices. Turn the widget off first.';end if;
 insert into public.status_widget_devices(token_hash,user_id)values(encode(sha256(convert_to(p_token,'UTF8')),'hex'),who);
 return jsonb_build_object('ok',true);end$$;
create function public.status_widget_disable()returns void language sql security definer set search_path=public as $$delete from public.status_widget_devices where user_id=auth.uid();$$;
revoke all on function public.status_widget_enable(text),public.status_widget_disable()from public,anon;
grant execute on function public.status_widget_enable(text),public.status_widget_disable()to authenticated;

-- Only the app's own preset names ever leave this function. Anything else (a custom note) comes back as 'Custom status'.
create function public.status_widget_label(p text)returns text language sql immutable set search_path=public as $$
 select case when btrim(coalesce(p,''))='' then '' else coalesce((select c from unnest(array['Free','Studying','Busy','Working','Can''t talk right now','Prefer not to say'])c where lower(c)=lower(btrim(p))),'Custom status')end$$;
revoke all on function public.status_widget_label(text)from public,anon,authenticated;

-- One call for both actions. p_status null = read only. Returns the owner's and the linked friend's status names.
create function public.status_widget_call(p_token text,p_status text)returns jsonb language plpgsql security definer set search_path=public as $$
declare device public.status_widget_devices;friend uuid;mine text;theirs text;fname text;value text;
begin
 if p_token is null or p_token!~'^[a-f0-9]{64}$' then raise insufficient_privilege;end if;
 select * into device from public.status_widget_devices where token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex')for update;
 if not found or device.expires_at<=now()then raise insufficient_privilege;end if;
 friend:=public.friend_id(device.user_id);if friend is null then raise insufficient_privilege;end if;
 if p_status is not null then
  value:=(select c from unnest(array['Free','Busy','Working'])c where c=p_status);
  if value is null then raise exception 'Invalid status';end if;
  if device.last_set_at is not null and device.last_set_at>now()-interval '2 seconds' then raise exception 'Too fast';end if;
  insert into public.chat_status(user_id,status)values(device.user_id,value)on conflict(user_id)do update set status=excluded.status;
  update public.status_widget_devices set last_set_at=now()where token_hash=device.token_hash;
 end if;
 update public.status_widget_devices set expires_at=now()+interval '90 days'where token_hash=device.token_hash;
 select public.status_widget_label(status)into mine from public.chat_status where user_id=device.user_id;
 select public.status_widget_label(status)into theirs from public.chat_status where user_id=friend;
 select display_name into fname from public.profiles where id=friend;
 return jsonb_build_object('ok',true,'me',coalesce(mine,''),'friend',coalesce(theirs,''),'friendName',left(coalesce(fname,''),24));
end$$;
revoke all on function public.status_widget_call(text,text)from public,anon,authenticated;
grant execute on function public.status_widget_call(text,text)to service_role;
