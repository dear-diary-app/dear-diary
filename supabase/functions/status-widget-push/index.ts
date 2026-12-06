import{createClient}from'npm:@supabase/supabase-js@2';
import{sendAndroid}from'../_shared/android-push.ts';
// Called by the database when a status changes. Sends a silent refresh signal (no text, no notification) to the widget devices
// of the person who changed it and of their linked friend. Cron-secret only.
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
Deno.serve(async req=>{
 if(req.method!=='POST')return json({error:'method_not_allowed'},405);
 const secret=Deno.env.get('DIARY_PUSH_CRON');
 if(!secret||req.headers.get('x-diary-cron')!==secret)return json({error:'unauthorized'},401);
 let id='';try{id=String((await req.json()).user_id??'');}catch{}
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))return json({error:'bad_id'},400);
 const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
 const friend=await db.rpc('friend_id',{of_user:id});
 const targets=[id,...(typeof friend.data==='string'?[friend.data]:[])];let sent=0,failed=0,skipped=0;
 for(const uid of targets){
  const d=await db.from('status_widget_devices').select('token_hash').eq('user_id',uid).gt('expires_at',new Date().toISOString()).limit(1);
  if(d.error){skipped++;console.error('status_widget_devices lookup failed',d.error.code??'',d.error.message??'');continue;}
  if(!d.data?.length){skipped++;continue;}
  try{const r=await sendAndroid(db,uid,'widget_refresh');sent+=r.sent||0;failed+=r.failed||0;}catch(e){failed++;console.error('send failed',String(e));}
 }
 return json({sent,failed,skipped});
});
