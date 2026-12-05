-- Customizable widget buttons. Each person defines their own short labels (up to 12 slots, 1 to 8 characters each, at least 10 filled; defaults Free, Busy, Working).
-- A widget tap can only set a status that is one of that person's own labels. Names and other content never involved.
create table public.status_widget_buttons(user_id uuid primary key references public.profiles(id)on delete cascade,labels text[]not null check(cardinality(labels)between 3 and 12));
alter table public.status_widget_buttons enable row level security;
revoke all on public.status_widget_buttons from public,anon,authenticated;

create function public.status_widget_get_buttons()returns text[] language sql stable security definer set search_path=public as $$
 select coalesce((select labels from public.status_widget_buttons where user_id=auth.uid()),array['Free','Busy','Working'])$$;
create function public.status_widget_set_buttons(p text[])returns text[] language plpgsql security definer set search_path=public as $$declare who uuid:=auth.uid();clean text[]:=array[]::text[];x text;begin
 if who is null then raise insufficient_privilege;end if;
 if p is null or cardinality(p)<1 or cardinality(p)>12 then raise exception 'Up to 12 labels';end if;
 foreach x in array p loop
  if x is null then continue;end if;
  if x~'[[:cntrl:]]' then raise exception 'Invalid label';end if;
  x:=btrim(x);if x='' then continue;end if;
  if char_length(x)>8 then raise exception 'Labels are 1 to 8 characters';end if;
  clean:=clean||x;
 end loop;
 if(select count(distinct lower(c))from unnest(clean)c)<>cardinality(clean)then raise exception 'Labels must be different';end if;
 if clean<>array['Free','Busy','Working']and cardinality(clean)<10 then raise exception 'Fill at least 10 labels';end if;
 insert into public.status_widget_buttons(user_id,labels)values(who,clean)on conflict(user_id)do update set labels=excluded.labels;
 return clean;end$$;
revoke all on function public.status_widget_get_buttons(),public.status_widget_set_buttons(text[])from public,anon;
grant execute on function public.status_widget_get_buttons(),public.status_widget_set_buttons(text[])to authenticated;

-- Same call as before, now checking taps against the owner's own labels and returning them.
create or replace function public.status_widget_call(p_token text,p_status text)returns jsonb language plpgsql security definer set search_path=public as $$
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
  insert into public.chat_status(user_id,status)values(device.user_id,value)on conflict(user_id)do update set status=excluded.status;
  update public.status_widget_devices set last_set_at=now()where token_hash=device.token_hash;
 end if;
 update public.status_widget_devices set expires_at=now()+interval '90 days'where token_hash=device.token_hash;
 select public.status_widget_label(status)into mine from public.chat_status where user_id=device.user_id;
 select public.status_widget_label(status)into theirs from public.chat_status where user_id=friend;
 return jsonb_build_object('ok',true,'me',coalesce(mine,''),'friend',coalesce(theirs,''),'buttons',to_jsonb(lbl));
end$$;
