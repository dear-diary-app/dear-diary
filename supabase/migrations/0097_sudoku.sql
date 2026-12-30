-- Two-player Sudoku for the linked pair. One open match at a time, shared board,
-- three mistakes for the pair, per-player move clock, chat that is deleted when
-- the match finishes or is deleted. Staged with the /sudoku page.
create table public.sudoku_matches (
 id uuid primary key default gen_random_uuid(),
 pair text unique not null,
 host uuid not null references public.profiles(id) on delete cascade,
 guest uuid not null references public.profiles(id) on delete cascade,
 difficulty text not null check (difficulty in ('easy','medium','hard')),
 puzzle int[] not null check (array_length(puzzle,1)=81),
 solution int[] not null check (array_length(solution,1)=81),
 board int[] not null check (array_length(board,1)=81),
 owners int[] not null default array_fill(0,array[81]),
 status text not null default 'waiting' check (status in ('waiting','playing','finished')),
 mistakes int not null default 0 check (mistakes between 0 and 3),
 right_a int not null default 0, wrong_a int not null default 0,
 right_b int not null default 0, wrong_b int not null default 0,
 ms_a bigint not null default 0, ms_b bigint not null default 0,
 last_a timestamptz, last_b timestamptz,
 started_at timestamptz, ended_at timestamptz,
 winner uuid,
 version bigint not null default 0,
 created_at timestamptz not null default clock_timestamp(),
 active_at timestamptz not null default clock_timestamp(),
 check (host <> guest)
);
create table public.sudoku_messages (
 id uuid primary key,
 match uuid not null references public.sudoku_matches(id) on delete cascade,
 sender uuid not null references public.profiles(id) on delete cascade,
 body text not null check (length(body) between 1 and 1000),
 created_at timestamptz not null default clock_timestamp()
);
create index on public.sudoku_messages(match,created_at);
alter table public.sudoku_matches enable row level security;
alter table public.sudoku_messages enable row level security;
revoke all on public.sudoku_matches,public.sudoku_messages from public,anon,authenticated;

create or replace function public.sudoku(
 p_action text,
 p_match uuid default null,
 p_difficulty text default null,
 p_puzzle int[] default null,
 p_solution int[] default null,
 p_cell int default null,
 p_value int default null,
 p_body text default null,
 p_message uuid default null
) returns jsonb language plpgsql security definer set search_path=public as $$
declare uid uuid:=auth.uid(); partner uuid; r public.sudoku_matches; t timestamptz; givens int; bad int;
 mine_a boolean; cell_ok boolean; filled boolean; acc_a numeric; acc_b numeric; winner uuid; msgs jsonb; sol jsonb;
begin
 if uid is null then raise insufficient_privilege;end if;
 partner:=public.friend_id(uid);if partner is null then raise insufficient_privilege;end if;
 if p_action not in ('peek','create','start','place','message','end') then raise exception 'Unknown Sudoku action';end if;
 perform pg_advisory_xact_lock(hashtextextended('sudoku:'||least(uid::text,partner::text)||greatest(uid::text,partner::text),17));
 t:=clock_timestamp();
 select * into r from public.sudoku_matches where pair=least(uid::text,partner::text)||greatest(uid::text,partner::text) for update;
 if r.id is not null and r.status<>'finished' and r.active_at<t-interval '6 hours' then
  delete from public.sudoku_matches where id=r.id;r:=null;
 end if;
 if p_match is not null and r.id is distinct from p_match then
  return jsonb_build_object('ended',true,'server_now',t);
 end if;
 if p_action='end' then
  if r.id is not null then delete from public.sudoku_matches where id=r.id;end if;
  return jsonb_build_object('ended',true,'server_now',t);
 end if;
 if p_action='create' then
  if p_difficulty is null or p_difficulty not in ('easy','medium','hard') then raise exception 'Choose a difficulty';end if;
  if r.id is not null and r.status='playing' then raise exception 'A match is already running';end if;
  if p_puzzle is null or p_solution is null or array_length(p_puzzle,1)<>81 or array_length(p_solution,1)<>81 then raise exception 'Invalid puzzle';end if;
  select count(*) into bad from generate_series(1,81) k where p_solution[k] not between 1 and 9;
  if bad>0 then raise exception 'Invalid solution';end if;
  select count(*) into bad from generate_series(0,8) g where (select count(distinct v) from unnest(p_solution[(g*9+1):(g*9+9)]) v)<>9;
  if bad>0 then raise exception 'Invalid solution rows';end if;
  select count(*) into bad from generate_series(0,8) g where (select count(distinct p_solution[rw*9+g+1]) from generate_series(0,8) rw)<>9;
  if bad>0 then raise exception 'Invalid solution columns';end if;
  select count(*) into bad from generate_series(0,2) br,generate_series(0,2) bc
   where (select count(distinct p_solution[(br*3+rr)*9+(bc*3+cc)+1]) from generate_series(0,2) rr,generate_series(0,2) cc)<>9;
  if bad>0 then raise exception 'Invalid solution boxes';end if;
  select count(*) into bad from generate_series(1,81) k where p_puzzle[k]<>0 and p_puzzle[k]<>p_solution[k];
  if bad>0 then raise exception 'Clues do not match the solution';end if;
  select count(*) into givens from generate_series(1,81) k where p_puzzle[k]<>0;
  if givens<17 then raise exception 'Puzzle needs at least 17 clues';end if;
  if r.id is not null then delete from public.sudoku_matches where id=r.id;end if;
  insert into public.sudoku_matches(pair,host,guest,difficulty,puzzle,solution,board)
   values(least(uid::text,partner::text)||greatest(uid::text,partner::text),uid,partner,p_difficulty,p_puzzle,p_solution,p_puzzle)
   returning * into r;
 elsif r.id is null then
  return jsonb_build_object('server_now',t);
 end if;
 if not (uid in (r.host,r.guest)) then raise insufficient_privilege;end if;
 mine_a:=r.host=uid;
 if p_action='start' then
  if r.status='finished' then raise exception 'This match is over';end if;
  if r.status='waiting' then
   update public.sudoku_matches set status='playing',started_at=t,last_a=t,last_b=t,version=version+1,active_at=t where id=r.id returning * into r;
  end if;
 elsif p_action='place' then
  if r.status<>'playing' then raise exception 'The match has not started';end if;
  if p_cell is null or p_cell<0 or p_cell>80 or p_value is null or p_value not between 1 and 9 then raise exception 'Invalid move';end if;
  cell_ok:=r.puzzle[p_cell+1]=0 and r.board[p_cell+1]=0;
  if not cell_ok then raise exception 'That cell is already filled';end if;
  if mine_a then
   r.ms_a:=r.ms_a+greatest(0,(extract(epoch from(t-coalesce(r.last_a,r.started_at)))*1000)::bigint);r.last_a:=t;
  else
   r.ms_b:=r.ms_b+greatest(0,(extract(epoch from(t-coalesce(r.last_b,r.started_at)))*1000)::bigint);r.last_b:=t;
  end if;
  if p_value<>r.solution[p_cell+1] then
   r.mistakes:=r.mistakes+1;
   if mine_a then r.wrong_a:=r.wrong_a+1;else r.wrong_b:=r.wrong_b+1;end if;
  else
   r.board[p_cell+1]:=p_value;r.owners[p_cell+1]:=case when mine_a then 1 else 2 end;
   if mine_a then r.right_a:=r.right_a+1;else r.right_b:=r.right_b+1;end if;
  end if;
  select not exists(select 1 from generate_series(1,81) k where r.board[k]=0) into filled;
  if r.mistakes>=3 or filled then
   r.status:='finished';r.ended_at:=t;
   if mine_a then r.ms_a:=r.ms_a+greatest(0,(extract(epoch from(t-coalesce(r.last_a,r.started_at)))*1000)::bigint);
   else r.ms_b:=r.ms_b+greatest(0,(extract(epoch from(t-coalesce(r.last_b,r.started_at)))*1000)::bigint);end if;
   acc_a:=case when r.right_a+r.wrong_a=0 then 0 else r.right_a::numeric/(r.right_a+r.wrong_a) end;
   acc_b:=case when r.right_b+r.wrong_b=0 then 0 else r.right_b::numeric/(r.right_b+r.wrong_b) end;
   if r.wrong_a<r.wrong_b then winner:=r.host;
   elsif r.wrong_b<r.wrong_a then winner:=r.guest;
   elsif acc_a>acc_b then winner:=r.host;
   elsif acc_b>acc_a then winner:=r.guest;
   elsif r.ms_a<r.ms_b then winner:=r.host;
   elsif r.ms_b<r.ms_a then winner:=r.guest;
   else winner:=null;end if;
   r.winner:=winner;
   delete from public.sudoku_messages where match=r.id;
  end if;
  r.version:=r.version+1;r.active_at:=t;
  update public.sudoku_matches set board=r.board,owners=r.owners,mistakes=r.mistakes,right_a=r.right_a,right_b=r.right_b,wrong_a=r.wrong_a,wrong_b=r.wrong_b,
   ms_a=r.ms_a,ms_b=r.ms_b,last_a=r.last_a,last_b=r.last_b,status=r.status,ended_at=r.ended_at,winner=r.winner,version=r.version,active_at=r.active_at
   where id=r.id;
 elsif p_action='message' then
  if p_body is null or length(trim(p_body)) not between 1 and 1000 or p_message is null then raise exception 'Message must be 1 to 1000 characters';end if;
  if r.status='finished' then raise exception 'This match is over';end if;
  if (select count(*) from public.sudoku_messages where match=r.id)>=300 then raise exception 'This match has 300 messages';end if;
  if (select count(*) from public.sudoku_messages where match=r.id and sender=uid and created_at>t-interval '1 minute')>=30 then raise exception 'Please slow down';end if;
  insert into public.sudoku_messages(id,match,sender,body) values(p_message,r.id,uid,trim(p_body)) on conflict(id) do nothing;
  update public.sudoku_matches set active_at=t where id=r.id;
 end if;
 select coalesce(jsonb_agg(to_jsonb(m) order by m.created_at,m.id),'[]'::jsonb) into msgs
  from (select id,sender,body,created_at from public.sudoku_messages where match=r.id order by created_at desc limit 100) m;
 if r.status='finished' then sol:=to_jsonb(r.solution);end if;
 return jsonb_build_object(
  'id',r.id,'status',r.status,'difficulty',r.difficulty,'board',to_jsonb(r.board),'puzzle',to_jsonb(r.puzzle),'owners',to_jsonb(r.owners),
  'mistakes',r.mistakes,'right_a',r.right_a,'wrong_a',r.wrong_a,'right_b',r.right_b,'wrong_b',r.wrong_b,'ms_a',r.ms_a,'ms_b',r.ms_b,
  'host',r.host=uid,'host_id',r.host,'guest_id',r.guest,'winner',r.winner,'started_at',r.started_at,'ended_at',r.ended_at,'version',r.version,
  'server_now',t,'messages',msgs,'solution',sol);
end$$;
revoke all on function public.sudoku(text,uuid,text,int[],int[],int,int,text,uuid) from public,anon;
grant execute on function public.sudoku(text,uuid,text,int[],int[],int,int,text,uuid) to authenticated;

create function public.sudoku_cleanup() returns void language sql security definer set search_path=public as $$
 delete from public.sudoku_matches where status<>'playing' and active_at<clock_timestamp()-interval '6 hours'
   or (status='playing' and active_at<clock_timestamp()-interval '12 hours');
$$;
revoke all on function public.sudoku_cleanup() from public,anon,authenticated;
select cron.schedule('sudoku-cleanup','*/30 * * * *','select public.sudoku_cleanup()');

-- Live channel for the pair's match: broadcast only, no rows leave the server.
create function public.can_use_sudoku_channel(topic text) returns boolean language sql stable security definer set search_path=public as $$
 select exists(select 1 from public.sudoku_matches m
  where topic='dd-sudoku-live-'||m.id::text and auth.uid() in(m.host,m.guest)
  and public.friend_id(auth.uid())=case when auth.uid()=m.host then m.guest else m.host end);
$$;
revoke all on function public.can_use_sudoku_channel(text) from public,anon;
grant execute on function public.can_use_sudoku_channel(text) to authenticated;
create policy sudoku_live_receive on realtime.messages for select to authenticated
 using(extension in('broadcast','presence') and public.can_use_sudoku_channel((select realtime.topic())));
create policy sudoku_live_send on realtime.messages for insert to authenticated
 with check(extension in('broadcast','presence') and public.can_use_sudoku_channel((select realtime.topic())));
