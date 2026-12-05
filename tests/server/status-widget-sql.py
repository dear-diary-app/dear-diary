# Runs supabase/migrations/0092_status_widget.sql against a real PostgreSQL (pgserver) with a minimal stub of what it depends on.
# pip install pgserver psycopg2-binary ; python3 tests/server/status-widget-sql.py
import pgserver,psycopg2,tempfile,pathlib,uuid,sys,hashlib
srv=pgserver.get_server(tempfile.mkdtemp());uri=srv.get_uri()
def conn():
    c=psycopg2.connect(uri);c.autocommit=True;return c
A,B,C=str(uuid.uuid4()),str(uuid.uuid4()),str(uuid.uuid4())
root=conn();cur=root.cursor()
cur.execute(f"""
create role anon nologin;create role authenticated nologin;create role service_role nologin bypassrls;
create schema auth;create table auth.users(id uuid primary key);
create function auth.uid()returns uuid language sql stable as $$select nullif(current_setting('request.uid',true),'')::uuid$$;
create table public.profiles(id uuid primary key references auth.users(id),display_name text);
create schema vault;create table vault.decrypted_secrets(name text,decrypted_secret text);create schema net;create table net.calls(url text,headers jsonb,body jsonb);
create function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds int)returns int language sql as $$insert into net.calls values(url,headers,body);select 1$$;
create function public.friend_id(of_user uuid)returns uuid language sql stable as $$select case of_user when '{A}'::uuid then '{B}'::uuid when '{B}'::uuid then '{A}'::uuid end$$;
create table public.chat_status(user_id uuid primary key references public.profiles(id),status text not null default '',updated_at timestamptz not null default now(),log int not null default 0);
create table public.status_updates_seen(user_id uuid,old text,new text);
create function public.t() returns trigger language plpgsql as $$begin insert into public.status_updates_seen values(new.user_id,old.status,new.status);return new;end$$;
create trigger t after update on public.chat_status for each row execute function public.t();
grant usage on schema public,auth to anon,authenticated,service_role;grant all on all tables in schema public to service_role;
grant execute on function public.friend_id(uuid)to authenticated,service_role;grant execute on function auth.uid()to authenticated,anon,service_role;
insert into auth.users values('{A}'),('{B}'),('{C}');insert into public.profiles values('{A}','Joydeep'),('{B}','Aruba Long Name Long Name Long Name'),('{C}','Stranger');
""")
cur.execute(pathlib.Path('supabase/migrations/0092_status_widget.sql').read_text())
cur.execute(pathlib.Path('supabase/migrations/0093_status_widget_buttons.sql').read_text())
ok=0
def check(n,c,d=''):
    global ok
    if not c:print('FAIL',n,d);sys.exit(1)
    print('PASS',n);ok+=1
def as_user(uid,role='authenticated'):
    c=conn();k=c.cursor();k.execute(f"set role {role}")
    if uid:k.execute("select set_config('request.uid',%s,false)",(uid,))
    return k
def err(k,sql,a=None):
    try:k.execute(sql,a);return None
    except Exception as e:return str(e).split('\n')[0]
tok=lambda:uuid.uuid4().hex+uuid.uuid4().hex
TA,TB,TC=tok(),tok(),tok()
ka=as_user(A);kb=as_user(B);kc=as_user(C);anon=as_user(None,'anon')
check('anon cannot enable',err(anon,"select status_widget_enable(%s)",(TA,)) is not None)
check('user without a friend cannot enable',err(kc,"select status_widget_enable(%s)",(TC,)) is not None)
check('bad token shape refused',err(ka,"select status_widget_enable('abc')") is not None)
check('owner enables',err(ka,"select status_widget_enable(%s)",(TA,)) is None);check('friend enables own',err(kb,"select status_widget_enable(%s)",(TB,)) is None)
cur.execute("select count(*) from status_widget_devices where token_hash=%s",(TA,));check('raw token is never stored',cur.fetchone()[0]==0)
check('clients cannot read device table',err(ka,"select * from status_widget_devices") is not None)
check('clients cannot call the widget function',err(ka,"select status_widget_call(%s,null)",(TA,)) is not None)
def call(t,s=None):
    cur.execute("set role service_role");cur.execute("select status_widget_call(%s,%s)",(t,s));r=cur.fetchone()[0];cur.execute("reset role");return r
r=call(TA);check('read: empty statuses and no names at all',r=={'ok':True,'me':'','friend':'','buttons':['Free','Busy','Working']},r)
r=call(TA,'Busy');check('set own Busy; own shown, friend untouched',r['me']=='Busy' and r['friend']=='',r)
cur.execute("select user_id,status from chat_status");check('only the owner row changed',cur.fetchall()==[(A,'Busy')])
import time;time.sleep(2.1)
r=call(TB,'Working');check("friend sets hers; sees Joydeep's Busy",r['me']=='Working' and r['friend']=='Busy',r)
time.sleep(2.1);r=call(TA);check("owner sees friend's Working",r['friend']=='Working',r)
time.sleep(2.1);call(TA,'Free');cur.execute("select old,new from status_updates_seen where user_id=%s order by ctid desc limit 1",(A,));check('goes through UPDATE so the Free alert trigger sees old and new',cur.fetchone()==('Busy','Free'))
for bad in ['Studying','free','Busy ','','Hello','Free; drop table x']:
    time.sleep(0.0);cur.execute("set role service_role");e=err(cur,"select status_widget_call(%s,%s)",(TA,bad));cur.execute("reset role");check('rejects '+repr(bad),e is not None and 'Invalid' in e,e)
time.sleep(2.1);call(TA,'Busy');cur.execute("set role service_role");e=err(cur,"select status_widget_call(%s,'Free')",(TA,));cur.execute("reset role");check('rapid second change refused',e is not None and 'Too fast' in e,e)
cur.execute("update chat_status set status=%s where user_id=%s",('thinking about our trip',B));time.sleep(2.1);r=call(TA)
check("a custom status the person wrote is shown as written",r['friend']=='thinking about our trip',r)
cur.execute("update chat_status set status=%s where user_id=%s",('a\tb\nc'+'x'*80,B));r=call(TA);check('control characters removed, 60 characters max',r['friend'].startswith('a b c')and len(r['friend'])==60 and '\t' not in r['friend'],r)
cur.execute("update chat_status set status='  FREE ' where user_id=%s",(B,));r=call(TA);check('text is trimmed',r['friend']=='FREE',r)
cur.execute("set role service_role");e=err(cur,"select status_widget_call(%s,null)",(tok(),));cur.execute("reset role");check('unknown token refused',e is not None)
cur.execute("update status_widget_devices set expires_at=now()-interval '1 second' where token_hash=%s",(hashlib.sha256(TA.encode()).hexdigest(),))
cur.execute("set role service_role");e=err(cur,"select status_widget_call(%s,null)",(TA,));cur.execute("reset role");check('expired token refused',e is not None)
r=call(TB);cur.execute("select expires_at>now()+interval '89 days' from status_widget_devices where token_hash=%s",(hashlib.sha256(TB.encode()).hexdigest(),));check('use renews the 90 day window',cur.fetchone()[0])
check('disable revokes only own devices',err(ka,"select status_widget_disable()") is None)
cur.execute("select count(*) from status_widget_devices");check("friend's device remains",cur.fetchone()[0]==1)
cur.execute("delete from public.profiles where id=%s",(C,))
for i in range(10):cur.execute("insert into status_widget_devices(token_hash,user_id)values(%s,%s)",(tok()[:64],B))
check('device limit enforced',err(kb,"select status_widget_enable(%s)",(tok()[:64],)) is not None)
# real-time refresh trigger
cur.execute("delete from net.calls");cur.execute("insert into vault.decrypted_secrets values('diary_push_cron','s3cret')")
cur.execute("insert into status_widget_devices(token_hash,user_id)values(%s,%s)",(tok()[:64],B))
cur.execute("update chat_status set status='Away now' where user_id=%s",(A,));cur.execute("select url,headers->>'x-diary-cron',body->>'user_id' from net.calls")
check("a change by A signals the widget service (B has a widget)",cur.fetchall()==[('https://etkjcywiaiiphsrthxqe.supabase.co/functions/v1/status-widget-push','s3cret',A)])
cur.execute("delete from net.calls");cur.execute("update chat_status set status='Away now' where user_id=%s",(A,));cur.execute("select count(*) from net.calls");check('an unchanged status sends nothing',cur.fetchone()[0]==0)
cur.execute("delete from status_widget_devices");cur.execute("update chat_status set status='Free' where user_id=%s",(A,));cur.execute("select count(*) from net.calls");check('nobody has a widget: nobody is woken',cur.fetchone()[0]==0)
cur.execute("insert into status_widget_devices(token_hash,user_id)values(%s,%s)",(tok()[:64],A));cur.execute("insert into chat_status(user_id,status)values(%s,'Free') on conflict(user_id) do update set status=excluded.status",(B,));cur.execute("select count(*) from net.calls");check('first-ever status (insert) also signals',cur.fetchone()[0]==1)
cur.execute("drop table net.calls cascade") ;check('a failing push call never blocks a status change',err(cur,"update chat_status set status='Working' where user_id=%s",(A,)) is None)
# ---- customizable buttons
cur.execute("delete from status_widget_devices");TA2,TB2=tok(),tok()
check('A enables again',err(ka,"select status_widget_enable(%s)",(TA2,)) is None);check('B enables again',err(kb,"select status_widget_enable(%s)",(TB2,)) is None)
ka.execute("select status_widget_get_buttons()");check('defaults are Free, Busy, Working',ka.fetchone()[0]==['Free','Busy','Working'])
T10=['Home','Class','Out','Gym','Sleep','Eating','Bus','Study','Movie','Gaming']
def arr(x):return "array["+",".join("null" if v is None else "'"+v+"'" for v in x)+"]"
check('anon cannot set buttons',err(anon,"select status_widget_set_buttons("+arr(T10)+")") is not None)
bads=[(arr(['a','b','c']),'only 3 custom'),(arr(T10[:9]),'nine labels'),(arr(T10+['Extra','More','x']),'thirteen slots'),(arr(T10[:9]+['123456789']),'9 characters'),(arr(T10[:9]+['home']),'duplicate ignoring case'),(arr(T10[:9]+['a'+chr(9)]),'control character'),(arr(T10[:9]+['a'+chr(10)]),'newline'),(arr(T10[:8]+[None,'   ']),'blanks and nulls do not count'),('null','null array'),("array[]::text[]",'empty array')]
for bad,why in bads:
    check('rejects '+why,err(ka,"select status_widget_set_buttons("+bad+")") is not None)
ka.execute("select status_widget_set_buttons("+arr(['  Home ','Class',None,'Out','Gym','','Sleep','Eating','Bus','Study','Movie','Gaming'])+")");check('labels trimmed, blanks skipped, saved in order',ka.fetchone()[0]==T10)
ka.execute("select status_widget_get_buttons()");check('A reads her own labels',ka.fetchone()[0]==T10)
kb.execute("select status_widget_get_buttons()");check("B's labels stay the defaults (own rows only)",kb.fetchone()[0]==['Free','Busy','Working'])
check('12 labels of 8 characters accepted',err(ka,"select status_widget_set_buttons("+arr(['12345678']+['L%d'%k for k in range(11)])+")") is None)
check('back to the 10',err(ka,"select status_widget_set_buttons("+arr(T10)+")") is None)
cur.execute("set role service_role");cur.execute("select status_widget_call(%s,null)",(TA2,));r=cur.fetchone()[0];cur.execute("reset role")
check('the widget read returns the owner labels',r['buttons']==T10,r)
cur.execute("update status_widget_devices set last_set_at=null")
time.sleep(0.1)
for bad in ['Free','Busy','Working','home','Home ','Hello','Gaming ']:
    cur.execute("set role service_role");e=err(cur,"select status_widget_call(%s,%s)",(TA2,bad));cur.execute("reset role");check('A tap with undefined status refused: '+repr(bad),e is not None and 'Invalid' in e,e)
r=call(TA2,'Class');check('A tap with her own label sets it',r['me']=='Class',r)
cur.execute("update status_widget_devices set last_set_at=null");r=call(TA2,'Gaming');check('A tap on her 10th label sets it',r['me']=='Gaming',r)
cur.execute("update status_widget_devices set last_set_at=null");r=call(TA2,'Class')
cur.execute("select status from chat_status where user_id=%s",(A,));check('stored exactly',cur.fetchone()[0]=='Class')
cur.execute("update status_widget_devices set last_set_at=null")
cur.execute("set role service_role");e=err(cur,"select status_widget_call(%s,'Home')",(TB2,));cur.execute("reset role");check("B cannot use A's label",e is not None and 'Invalid' in e,e)
r=call(TB2,'Busy');check('B still uses defaults',r['me']=='Busy' and r['friend']=='Class',r)
cur.execute("update status_widget_devices set last_set_at=null");r=call(TA2,'Home');ka.execute("select status_widget_set_buttons(array['Free','Busy','Working'])");ka.execute('select status_widget_get_buttons()');check('reset to defaults allowed',ka.fetchone()[0]==['Free','Busy','Working'])
cur.execute("update status_widget_devices set last_set_at=null");r=call(TA2,'Free');check('renaming back to Free works (Free alert path unchanged)',r['me']=='Free',r)
kb.execute("select status_widget_set_buttons("+arr(['x%d'%k for k in range(10)])+")");cur.execute("delete from chat_status where user_id=%s",(B,));cur.execute("delete from public.profiles where id=%s",(B,));cur.execute("select count(*) from status_widget_buttons where user_id=%s",(B,));check('labels removed with the account',cur.fetchone()[0]==0)
print('ALL',ok,'PASSED')
