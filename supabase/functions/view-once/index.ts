import{createClient}from'npm:@supabase/supabase-js@2';
// View-once chat photos. The photo bytes only ever leave through 'open', which needs a single-use APK ticket
// and an atomic claim. There is no signed URL and no stored link. The file is deleted before the response is sent.
const cors={'Access-Control-Allow-Origin':'https://dear-diary-app.github.io','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS'};
const uuid=(s:string)=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
function jpeg(b:Uint8Array,max=2000){if(b.length<20||b[0]!==255||b[1]!==216||b[b.length-2]!==255||b[b.length-1]!==217)return false;let p=2;while(p+4<b.length){if(b[p++]!==255)return false;while(b[p]===255)p++;const marker=b[p++];if(marker===218)return false;const n=(b[p]<<8)|b[p+1];if(n<2||p+n>b.length)return false;if([192,193,194].includes(marker)){const h=(b[p+3]<<8)|b[p+4],w=(b[p+5]<<8)|b[p+6];return n>=8&&w>0&&h>0&&w<=max&&h<=max;}p+=n;}return false;}
Deno.serve(async req=>{
 const headers={...cors,'Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff'},json=(body:unknown,status=200)=>Response.json(body,{status,headers});
 if(req.method==='OPTIONS')return new Response('ok',{headers:cors});if(req.method!=='POST')return json({error:'Method not allowed'},405);
 const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
 const cronKey=Deno.env.get('DIARY_PUSH_CRON');
 if(cronKey&&req.headers.get('x-diary-cron')===cronKey){
  // Scheduled sweep (every minute): same housekeeping as below, no user involved, up to 100 files per run.
  const stale=await db.from('view_once_photos').select('id').eq('state','staged').lt('created_at',new Date(Date.now()-3600000).toISOString()).limit(100);for(const s of stale.data||[])await db.from('view_once_photos').delete().eq('id',s.id).eq('state','staged');
  const q=await db.from('view_once_cleanup').select('path').limit(100);if(q.error)return json({error:'Cleanup unavailable'},500);let removed=0;
  for(const x of q.data||[]){const r=await db.storage.from('view-once').remove([x.path]);if(!r.error){await db.from('view_once_cleanup').delete().eq('path',x.path);removed++;}}
  return json({removed});
 }
 const{data:{user}}=await db.auth.getUser((req.headers.get('authorization')||'').replace(/^Bearer /i,''));if(!user)return json({error:'Sign in again.'},401);
 const friend=await db.rpc('friend_id',{of_user:user.id});if(!friend.data)return json({error:'Linked friend unavailable'},403);
 try{
  // Housekeeping: files of deleted or opened photos, and photos that never got a message.
  const stale=await db.from('view_once_photos').select('id').eq('state','staged').lt('created_at',new Date(Date.now()-3600000).toISOString()).limit(20);for(const s of stale.data||[])await db.from('view_once_photos').delete().eq('id',s.id).eq('state','staged');
  const todo=await db.from('view_once_cleanup').select('path').limit(20);for(const x of todo.data||[]){const r=await db.storage.from('view-once').remove([x.path]);if(!r.error)await db.from('view_once_cleanup').delete().eq('path',x.path);}
  if(req.headers.get('content-type')?.includes('application/json')){
   const body=await req.json();if(body.action==='sweep')return json({ok:true});if(!uuid(String(body.id||''))||body.action!=='open')return json({error:'Invalid request'},400);
   const id=String(body.id).toLowerCase();
   // 1) Must be the real Android app: a single-use ticket bound to this exact photo.
   const ok=await db.rpc('consume_apk_ticket',{p_user:user.id,p_ticket:String(body.ticket||''),p_purpose:'vo:'+id});if(ok.error||ok.data!==true)return json({error:'app_only'},403);
   // 2) Exactly one claim wins.
   const claimed=await db.rpc('claim_view_once',{p_id:id,p_user:user.id});const row=claimed.data?.[0];if(claimed.error||!row)return json({error:'opened'},410);
   const path=row.sender_id+'/'+row.id+'.jpg';
   const file=await db.storage.from('view-once').download(path);
   const bytes=file.data?new Uint8Array(await file.data.arrayBuffer()):null;
   // 3) Delete before answering. If deletion fails the path stays queued and is retried.
   const gone=await db.storage.from('view-once').remove([path]);if(!gone.error)await db.from('view_once_cleanup').delete().eq('path',path);
   if(!bytes||!jpeg(bytes))return json({error:'lost'},410);
   return new Response(bytes,{headers:{...headers,'Content-Type':'image/jpeg'}});
  }
  if(Number(req.headers.get('content-length'))>6000000)return json({error:'Photo too large'},413);
  const form=await req.formData(),id=String(form.get('id')||'').toLowerCase(),photo=form.get('photo');
  if(!uuid(id)||!(photo instanceof File)||photo.type!=='image/jpeg'||photo.size>5242880||!jpeg(new Uint8Array(await photo.arrayBuffer())))return json({error:'Invalid photo'},400);
  const existing=await db.from('view_once_photos').select('sender_id').eq('id',id).maybeSingle();if(existing.data)return existing.data.sender_id===user.id?json({ok:true,id}):json({error:'Invalid photo'},400);
  const open=await db.from('view_once_photos').select('id',{count:'exact',head:true}).eq('sender_id',user.id).neq('state','opened');if((open.count||0)>=30)return json({error:'Wait for your friend to open some photos first.'},429);
  const path=user.id+'/'+id+'.jpg';const up=await db.storage.from('view-once').upload(path,photo,{contentType:'image/jpeg',cacheControl:'0',upsert:false});if(up.error)throw Error('Photo upload failed. Try again.');
  const ins=await db.from('view_once_photos').insert({id,sender_id:user.id,recipient_id:friend.data});if(ins.error){await db.storage.from('view-once').remove([path]);throw Error('Photo upload failed. Try again.');}
  return json({ok:true,id});
 }catch(e){return json({error:e instanceof Error?e.message:'Failed'},400);}
});
