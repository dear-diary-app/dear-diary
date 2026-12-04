-- View-once chat photos and APK-only Instants.
-- Photos live in a private bucket with NO client policies. Only service-role edge functions touch the bytes.
-- A photo can be claimed once (atomic UPDATE). The file is deleted by the function right after the claim.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('view-once','view-once',false,5242880,array['image/jpeg']) on conflict(id) do update set public=false,file_size_limit=5242880,allowed_mime_types=array['image/jpeg'];

create table public.view_once_photos(
 id uuid primary key,
 sender_id uuid not null references public.profiles(id) on delete cascade,
 recipient_id uuid not null references public.profiles(id) on delete cascade,
 state text not null default 'staged' check(state in('staged','ready','opened')),
 created_at timestamptz not null default now(),
 opened_at timestamptz,
 check(sender_id<>recipient_id));
alter table public.view_once_photos enable row level security;
revoke all on public.view_once_photos from public,anon,authenticated;
grant all on public.view_once_photos to service_role;
-- Chat clients may read only the state (never any file location; there is none stored).
grant select(id,sender_id,recipient_id,state,opened_at,created_at) on public.view_once_photos to authenticated;
create policy view_once_state_read on public.view_once_photos for select to authenticated using(auth.uid()in(sender_id,recipient_id));
do $$begin if exists(select 1 from pg_publication where pubname='supabase_realtime')then alter publication supabase_realtime add table public.view_once_photos;end if;end$$;

create table public.view_once_cleanup(path text primary key);
alter table public.view_once_cleanup enable row level security;
revoke all on public.view_once_cleanup from public,anon,authenticated;
grant all on public.view_once_cleanup to service_role;
create function public.view_once_removed()returns trigger language plpgsql security definer set search_path=public as $$begin insert into public.view_once_cleanup(path)values(old.sender_id::text||'/'||old.id::text||'.jpg')on conflict do nothing;return old;end$$;
revoke all on function public.view_once_removed()from public,anon,authenticated;
create trigger view_once_removed after delete on public.view_once_photos for each row execute function public.view_once_removed();

-- The chat row carries only a flag. No image column, no path, no preview.
alter table public.chat_messages add column view_once boolean not null default false;
alter table public.chat_messages drop constraint chat_has_content;
alter table public.chat_messages add constraint chat_has_content check(char_length(btrim(body))>0 or sticker is not null or cardinality(images)>0 or gif_id is not null or audio is not null or song is not null or weather is not null or view_once);
create function public.chat_view_once_guard()returns trigger language plpgsql security definer set search_path=public as $$
begin
 if new.view_once then
  if btrim(coalesce(new.body,''))<>'' or new.sticker is not null or new.gif_id is not null or new.audio is not null or new.song is not null or new.weather is not null or cardinality(coalesce(new.images,'{}'))>0 or new.effect is not null or new.reply_to is not null then raise exception 'A view once photo must be its own message';end if;
  update public.view_once_photos set state='ready' where id=new.id and sender_id=new.sender_id and recipient_id=new.recipient_id and state='staged';
  if not found then raise exception 'View once photo is missing';end if;
 end if;
 return new;
end$$;
revoke all on function public.chat_view_once_guard()from public,anon,authenticated;
create trigger chat_zz_view_once before insert on public.chat_messages for each row execute function public.chat_view_once_guard();
-- The flag can never be changed after sending.
create function public.chat_view_once_fixed()returns trigger language plpgsql as $$begin if new.view_once is distinct from old.view_once then raise exception 'Not allowed';end if;return new;end$$;
create trigger chat_zz_view_once_fixed before update on public.chat_messages for each row execute function public.chat_view_once_fixed();
-- Deleting the message removes the photo row (and queues the file for deletion).
create function public.chat_view_once_after_delete()returns trigger language plpgsql security definer set search_path=public as $$begin if old.view_once then delete from public.view_once_photos where id=old.id;end if;return old;end$$;
revoke all on function public.chat_view_once_after_delete()from public,anon,authenticated;
create trigger chat_zz_view_once_delete after delete on public.chat_messages for each row execute function public.chat_view_once_after_delete();

-- Atomic single claim. Two concurrent opens: exactly one row comes back.
create function public.claim_view_once(p_id uuid,p_user uuid)returns setof public.view_once_photos language sql security definer set search_path=public as $$
 with claimed as(update public.view_once_photos set state='opened',opened_at=clock_timestamp() where id=p_id and recipient_id=p_user and state='ready' and public.friend_id(sender_id)=p_user returning *),
 queued as(insert into public.view_once_cleanup(path)select sender_id::text||'/'||id::text||'.jpg' from claimed on conflict do nothing)
 select * from claimed;$$;
revoke all on function public.claim_view_once(uuid,uuid)from public,anon,authenticated;
grant execute on function public.claim_view_once(uuid,uuid)to service_role;

-- Instants: new ones can be marked APK-only. Existing rows stay false (unchanged).
alter table public.instants add column apk_only boolean not null default false;
drop function public.list_instants();
create function public.list_instants()returns table(id uuid,sender_id uuid,recipient_id uuid,created_at timestamptz,opened_at timestamptz,apk_only boolean)language sql stable security definer set search_path=public as $$select i.id,i.sender_id,i.recipient_id,i.created_at,i.opened_at,i.apk_only from public.instants i where auth.uid()in(i.sender_id,i.recipient_id)and public.friend_id(i.sender_id)=i.recipient_id and i.expires_at>now() order by i.created_at desc limit 80$$;
revoke all on function public.list_instants()from public,anon;grant execute on function public.list_instants()to authenticated;

-- APK proof. Keys are accepted only after Android hardware key attestation was verified by the apk-proof function.
create table public.apk_attested_keys(user_id uuid not null references auth.users(id) on delete cascade,id text not null,public_key text not null,security_level int not null,boot_state int,created_at timestamptz not null default now(),primary key(user_id,id));
create table public.apk_proof_challenges(id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users(id) on delete cascade,purpose text not null,challenge text not null,expires_at timestamptz not null default now()+interval '90 seconds');
create table public.apk_tickets(id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users(id) on delete cascade,purpose text not null,expires_at timestamptz not null default now()+interval '60 seconds');
alter table public.apk_attested_keys enable row level security;alter table public.apk_proof_challenges enable row level security;alter table public.apk_tickets enable row level security;
revoke all on public.apk_attested_keys,public.apk_proof_challenges,public.apk_tickets from public,anon,authenticated;
grant all on public.apk_attested_keys,public.apk_proof_challenges,public.apk_tickets to service_role;
-- One ticket, one use, short life.
create function public.consume_apk_ticket(p_user uuid,p_ticket uuid,p_purpose text)returns boolean language sql security definer set search_path=public as $$with t as(delete from public.apk_tickets where id=p_ticket and user_id=p_user and purpose=p_purpose and expires_at>now() returning 1)select exists(select 1 from t)$$;
revoke all on function public.consume_apk_ticket(uuid,uuid,text)from public,anon,authenticated;grant execute on function public.consume_apk_ticket(uuid,uuid,text)to service_role;
