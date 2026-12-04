# Runs supabase/migrations/0090_view_once.sql against a real PostgreSQL (pgserver) with a minimal stub of the parts it depends on.
# pip install pgserver psycopg2-binary ; python3 tests/server/view-once-sql.py
import pgserver,psycopg2,threading,uuid,sys,tempfile,pathlib
srv=pgserver.get_server(tempfile.mkdtemp());uri=srv.get_uri()
def conn(autocommit=True):
    c=psycopg2.connect(uri);c.autocommit=autocommit;return c
A,B,C=str(uuid.uuid4()),str(uuid.uuid4()),str(uuid.uuid4())
root=conn();cur=root.cursor()
cur.execute(f"""
create role anon nologin;create role authenticated nologin;create role service_role nologin bypassrls;
create schema auth;create table auth.users(id uuid primary key);
create function auth.uid()returns uuid language sql stable as $$select nullif(current_setting('request.uid',true),'')::uuid$$;
create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit int,allowed_mime_types text[]);
create table public.profiles(id uuid primary key references auth.users(id));
create function public.friend_id(of_user uuid)returns uuid language sql stable as $$select case of_user when '{A}'::uuid then '{B}'::uuid when '{B}'::uuid then '{A}'::uuid end$$;
create table public.chat_messages(id uuid primary key,sender_id uuid,recipient_id uuid,body text not null default '',sticker text,gif_id text,audio jsonb,song jsonb,weather jsonb,images text[] not null default '{{}}',effect text,reply_to uuid,
 constraint chat_has_content check(char_length(btrim(body))>0 or sticker is not null or cardinality(images)>0 or gif_id is not null or audio is not null or song is not null or weather is not null));
create table public.instants(id uuid primary key,sender_id uuid,recipient_id uuid,created_at timestamptz default now(),opened_at timestamptz,expires_at timestamptz default now()+interval '1 day');
create function public.list_instants()returns table(id uuid)language sql as $$select id from public.instants$$;
create publication supabase_realtime;
grant usage on schema public,auth to anon,authenticated,service_role;grant all on all tables in schema public to service_role;grant select,insert,update,delete on public.chat_messages to authenticated;
grant execute on function public.friend_id(uuid)to service_role,authenticated;grant execute on function auth.uid()to authenticated,anon,service_role;
insert into auth.users values('{A}'),('{B}'),('{C}');insert into public.profiles values('{A}'),('{B}'),('{C}');
""")
cur.execute(pathlib.Path('supabase/migrations/0090_view_once.sql').read_text())
ok=0
def check(name,cond,detail=''):
    global ok
    if not cond: print('FAIL',name,detail);sys.exit(1)
    print('PASS',name);ok+=1
def as_user(uid,role='authenticated'):
    c=conn();k=c.cursor();k.execute(f"set role {role}");
    if uid:k.execute("select set_config('request.uid',%s,false)",(uid,))
    return c,k
def err(k,sql,args=None):
    try:k.execute(sql,args);return None
    except Exception as e:return str(e).split('\n')[0]
M1,M2,M3=[str(uuid.uuid4()) for _ in range(3)]
ca,ka=as_user(A)
# message without a staged photo is refused
e=err(ka,"insert into chat_messages(id,sender_id,recipient_id,view_once)values(%s,%s,%s,true)",(M1,A,B));check('message without uploaded photo refused','missing' in (e or ''),e)
# the service function stages the photo
cur.execute("insert into view_once_photos(id,sender_id,recipient_id)values(%s,%s,%s)",(M1,A,B))
e=err(ka,"insert into chat_messages(id,sender_id,recipient_id,view_once,body)values(%s,%s,%s,true,'hello')",(M1,A,B));check('view-once cannot carry text',e is not None,e)
e=err(ka,"insert into chat_messages(id,sender_id,recipient_id,view_once,images)values(%s,%s,%s,true,array['x/y.jpg'])",(M1,A,B));check('view-once cannot carry image paths',e is not None,e)
e=err(ka,"insert into chat_messages(id,sender_id,recipient_id,view_once)values(%s,%s,%s,true)",(M1,A,B));check('message with staged photo accepted',e is None,e)
cur.execute("select state from view_once_photos where id=%s",(M1,));check('photo becomes ready',cur.fetchone()[0]=='ready')
# someone else's staged photo cannot be attached
cur.execute("insert into view_once_photos(id,sender_id,recipient_id)values(%s,%s,%s)",(M2,B,A))
e=err(ka,"insert into chat_messages(id,sender_id,recipient_id,view_once)values(%s,%s,%s,true)",(M2,A,B));check("cannot attach another sender's photo",e is not None,e)
# flag cannot change later
e=err(ka,"update chat_messages set view_once=false where id=%s",(M1,));check('flag is permanent',e is not None,e)
# clients see state only, never more
cb,kb=as_user(B)
kb.execute("select id,state from view_once_photos where id=%s",(M1,));check('recipient reads state',kb.fetchall()==[(M1,'ready')])
kb.execute("select * from view_once_photos where id=%s",(M1,));check('clients see only state columns (no file location exists)',[d[0] for d in kb.description]==['id','sender_id','recipient_id','state','created_at','opened_at'],[d[0] for d in kb.description])
cc,kc=as_user(C);kc.execute("select id from view_once_photos");check('third party sees nothing',kc.fetchall()==[])
e=err(kb,"update view_once_photos set state='opened' where id=%s",(M1,));check('client cannot change state',e is not None,e)
e=err(kb,"select * from claim_view_once(%s,%s)",(M1,B));check('client cannot call claim directly','denied' in (e or ''),e)
# claim: wrong user, then concurrent claims by the real recipient
cur.execute("select count(*) from claim_view_once(%s,%s)",(M1,A));check('sender cannot claim',cur.fetchone()[0]==0)
cur.execute("select count(*) from claim_view_once(%s,%s)",(M1,C));check('stranger cannot claim',cur.fetchone()[0]==0)
M4=str(uuid.uuid4());ck,kk=as_user(A)
cur.execute("insert into view_once_photos(id,sender_id,recipient_id)values(%s,%s,%s)",(M4,A,B))
kk.execute("insert into chat_messages(id,sender_id,recipient_id,view_once)values(%s,%s,%s,true)",(M4,A,B))
wins=[];bar=threading.Barrier(12)
def go():
    c=conn();k=c.cursor();bar.wait();k.execute("select count(*) from claim_view_once(%s,%s)",(M4,B));wins.append(k.fetchone()[0])
ts=[threading.Thread(target=go) for _ in range(12)];[t.start() for t in ts];[t.join() for t in ts]
check('12 simultaneous opens: exactly one wins',sum(wins)==1,wins)
cur.execute("select path from view_once_cleanup where path=%s",(f'{A}/{M4}.jpg',));check('opened photo file queued for deletion',cur.fetchone() is not None)
cur.execute("select count(*) from claim_view_once(%s,%s)",(M4,B));check('second open after the first is refused',cur.fetchone()[0]==0)
# deleting an unopened message removes the photo row and queues the file
cur.execute("delete from chat_messages where id=%s",(M1,))
cur.execute("select count(*) from view_once_photos where id=%s",(M1,));gone=cur.fetchone()[0]
cur.execute("select count(*) from view_once_cleanup where path=%s",(f'{A}/{M1}.jpg',));check('unsend removes photo row and queues file',gone==0 and cur.fetchone()[0]==1)
# APK tickets: one use, right purpose, right user, short life
T=str(uuid.uuid4())
cur.execute("insert into apk_tickets(id,user_id,purpose)values(%s,%s,%s)",(T,B,'vo:'+M4))
cur.execute("select consume_apk_ticket(%s,%s,%s)",(B,T,'vo:'+M1));check('ticket for another photo refused',cur.fetchone()[0] is False)
cur.execute("select consume_apk_ticket(%s,%s,%s)",(A,T,'vo:'+M4));check('ticket of another user refused',cur.fetchone()[0] is False)
cur.execute("select consume_apk_ticket(%s,%s,%s)",(B,T,'vo:'+M4));check('ticket works once',cur.fetchone()[0] is True)
cur.execute("select consume_apk_ticket(%s,%s,%s)",(B,T,'vo:'+M4));check('ticket cannot be reused',cur.fetchone()[0] is False)
cur.execute("insert into apk_tickets(id,user_id,purpose,expires_at)values(%s,%s,%s,now()-interval '1 second')",(T:=str(uuid.uuid4()),B,'vo:'+M4))
cur.execute("select consume_apk_ticket(%s,%s,%s)",(B,T,'vo:'+M4));check('expired ticket refused',cur.fetchone()[0] is False)
wins=[];T=str(uuid.uuid4());cur.execute("insert into apk_tickets(id,user_id,purpose)values(%s,%s,%s)",(T,B,'vo:'+M4));bar=threading.Barrier(10)
def go2():
    c=conn();k=c.cursor();bar.wait();k.execute("select consume_apk_ticket(%s,%s,%s)",(B,T,'vo:'+M4));wins.append(k.fetchone()[0])
ts=[threading.Thread(target=go2) for _ in range(10)];[t.start() for t in ts];[t.join() for t in ts]
check('10 simultaneous uses of one ticket: exactly one wins',wins.count(True)==1,wins)
e=err(kb,"select * from apk_tickets");check('clients cannot read tickets or keys','denied' in (e or ''),e)
e=err(kb,"select * from apk_attested_keys");check('clients cannot read attested keys','denied' in (e or ''),e)
print('ALL',ok,'PASSED')
