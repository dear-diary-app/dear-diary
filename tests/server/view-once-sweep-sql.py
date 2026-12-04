# Runs supabase/migrations/0091_view_once_sweep.sql against a real PostgreSQL (pgserver) with stubs for cron, vault, net and storage.
# pip install pgserver psycopg2-binary ; python3 tests/server/view-once-sweep-sql.py
import pgserver,psycopg2,tempfile,pathlib,uuid,sys
srv=pgserver.get_server(tempfile.mkdtemp());c=psycopg2.connect(srv.get_uri());c.autocommit=True;cur=c.cursor()
A,P1,P2,P3=[str(uuid.uuid4()) for _ in range(4)]
cur.execute("""
create role anon nologin;create role authenticated nologin;
create schema cron;create table cron.jobs(name text,schedule text,command text);
create function cron.schedule(n text,s text,cmd text)returns int language sql as $$insert into cron.jobs values(n,s,cmd);select 1$$;
create schema vault;create table vault.decrypted_secrets(name text,decrypted_secret text);
create schema net;create table net.calls(url text,headers jsonb);
create function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds int)returns int language sql as $$insert into net.calls values(url,headers);select 1$$;
create schema storage;create table storage.objects(bucket_id text,name text,created_at timestamptz default now());
create table public.view_once_photos(id uuid primary key,sender_id uuid,recipient_id uuid,state text not null default 'staged');
create table public.view_once_cleanup(path text primary key);
""")
cur.execute(pathlib.Path('supabase/migrations/0091_view_once_sweep.sql').read_text())
ok=0
def check(n,cond):
    global ok
    if not cond:print('FAIL',n);sys.exit(1)
    print('PASS',n);ok+=1
cur.execute("select schedule,command from cron.jobs where name='view-once-cleanup'");check('runs every minute',cur.fetchone()==('* * * * *','select public.view_once_cleanup_tick()'))
cur.execute("insert into storage.objects(bucket_id,name,created_at)values('view-once',%s,now()-interval '2 hours'),('view-once',%s,now()-interval '2 hours'),('view-once',%s,now()-interval '2 hours'),('view-once',%s,now()),('instants','x/y.jpg',now()-interval '2 hours')",(f'{A}/{P1}.jpg',f'{A}/{P2}.jpg',f'{A}/{P3}.jpg',f'{A}/{uuid.uuid4()}.jpg'))
cur.execute("insert into view_once_photos(id,sender_id,recipient_id,state)values(%s,%s,%s,'ready'),(%s,%s,%s,'staged'),(%s,%s,%s,'opened')",(P1,A,A,P2,A,A,P3,A,A))
cur.execute("select public.view_once_cleanup_tick()");cur.execute("select count(*) from net.calls");check('without the secret nothing is called',cur.fetchone()[0]==0)
cur.execute("select path from view_once_cleanup");check('old orphan file queued; live, new and other-bucket files not',[r[0] for r in cur.fetchall()]==[f'{A}/{P3}.jpg'])
cur.execute("insert into vault.decrypted_secrets values('diary_push_cron','s3cret')");cur.execute("select public.view_once_cleanup_tick()")
cur.execute("select url,headers->>'x-diary-cron' from net.calls");check('calls the view-once function with the cron header',cur.fetchall()==[('https://etkjcywiaiiphsrthxqe.supabase.co/functions/v1/view-once','s3cret')])
cur.execute("select public.view_once_cleanup_tick()");cur.execute("select count(*) from view_once_cleanup");check('repeat run adds no duplicates',cur.fetchone()[0]==1)
cur.execute("set role authenticated")
try:cur.execute("select public.view_once_cleanup_tick()");check('clients cannot run it',False)
except psycopg2.Error:check('clients cannot run it',True)
print('ALL',ok,'PASSED')
