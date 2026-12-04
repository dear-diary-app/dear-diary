-- Runs the view-once file sweep every minute, so queued photo files are removed without anyone opening the app.
create function public.view_once_cleanup_tick()returns void language plpgsql security definer set search_path=public as $$declare secret text;begin
insert into public.view_once_cleanup(path)select o.name from storage.objects o where o.bucket_id='view-once'and o.created_at<now()-interval '1 hour'and not exists(select from public.view_once_photos p where p.sender_id::text||'/'||p.id::text||'.jpg'=o.name and p.state in('staged','ready'))on conflict do nothing;
select decrypted_secret into secret from vault.decrypted_secrets where name='diary_push_cron'limit 1;
if secret is not null then perform net.http_post(url:='https://etkjcywiaiiphsrthxqe.supabase.co/functions/v1/view-once',headers:=jsonb_build_object('Content-Type','application/json','x-diary-cron',secret),body:='{}'::jsonb,timeout_milliseconds:=10000);end if;end$$;
revoke all on function public.view_once_cleanup_tick()from public,anon,authenticated;
select cron.schedule('view-once-cleanup','* * * * *','select public.view_once_cleanup_tick()');
