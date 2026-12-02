import{createClient}from'npm:@supabase/supabase-js@2';import webpush from'npm:web-push@3.6.7';import { sendAndroid } from '../_shared/android-push.ts';
const json=(v:unknown,s=200)=>new Response(JSON.stringify(v),{status:s,headers:{'Content-Type':'application/json'}});
const uuid=(s:unknown):s is string=>typeof s==='string'&&/^[0-9a-f-]{36}$/i.test(s);
Deno.serve(async req=>{if(req.method!=='POST')return json({},405);const secret=Deno.env.get('DIARY_PUSH_CRON');if(!secret||req.headers.get('x-diary-cron')!==secret)return json({},401);
 let kind='',uid='',days=0;try{const b=await req.json();kind=String(b.kind||'');uid=String(b.uid||'');days=Number(b.days||0);}catch{}
 if(!['delivered','reminder'].includes(kind)||!uuid(uid))return json({},400);
 const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
 const state=await db.from('capsule_state').select('user_id,delivered_at,armed').eq('user_id',uid).maybeSingle();
 if(!state.data)return json({sent:0});
 let target='',type='',body='';
 if(kind==='delivered'){if(!state.data.delivered_at)return json({sent:0});const friend=await db.rpc('friend_id',{of_user:uid});if(!friend.data)return json({sent:0});target=friend.data;type='capsule';const author=await db.from('profiles').select('display_name,username').eq('id',uid).maybeSingle();const name=String(author.data?.display_name||author.data?.username||'your friend').slice(0,40);body='Message from '+name+'.';}
 else{if(state.data.delivered_at||!state.data.armed)return json({sent:0});target=uid;type='capsule_reminder';body=days===3?'Your time capsule sends in 3 days. Open Dear Diary to keep it waiting.':'Your time capsule sends tomorrow. Open Dear Diary to keep it waiting.';}
 let sent=0,failed=0;const{data:subs,error:subError}=await db.from('push_subscriptions').select('id,endpoint,p256dh,auth').eq('user_id',target);if(subError)return json({error:'subscriptions_failed'},500);
 webpush.setVapidDetails('https://dear-diary-app.github.io',Deno.env.get('VAPID_PUBLIC_KEY')!,Deno.env.get('VAPID_PRIVATE_KEY')!);
 for(const sub of subs||[]){let host='';try{host=new URL(sub.endpoint).hostname;}catch{}if(!sub.endpoint.startsWith('https://')||!(['fcm.googleapis.com','updates.push.services.mozilla.com'].includes(host)||host.endsWith('.push.apple.com')))continue;
 try{await webpush.sendNotification({endpoint:sub.endpoint,keys:{p256dh:sub.p256dh,auth:sub.auth}},JSON.stringify({title:'Dear Diary',body,account_id:target,type,tag:type+'-'+uid}),{TTL:600,urgency:'normal',timeout:10000});sent++;}catch{failed++;}}
 const native=await sendAndroid(db,target,type);
 return json({sent,failed,native});});
