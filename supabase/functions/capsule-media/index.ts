import{createClient}from'npm:@supabase/supabase-js@2';
const cors={'Access-Control-Allow-Origin':'https://dear-diary-app.github.io','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS'};
const uuid=(s:string)=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
function jpeg(b:Uint8Array,max=2000){if(b.length<20||b[0]!==255||b[1]!==216||b[b.length-2]!==255||b[b.length-1]!==217)return false;let p=2;while(p+4<b.length){if(b[p++]!==255)return false;while(b[p]===255)p++;const marker=b[p++];if(marker===218)return false;const n=(b[p]<<8)|b[p+1];if(n<2||p+n>b.length)return false;if([192,193,194].includes(marker)){const h=(b[p+3]<<8)|b[p+4],w=(b[p+5]<<8)|b[p+6];return n>=8&&w>0&&h>0&&w<=max&&h<=max;}p+=n;}return false;}
const ownPath=(uid:string,path:string)=>new RegExp('^'+uid+'/[0-9a-f-]{36}/[0-9a-f-]{36}\\.jpg$','i').test(path);
Deno.serve(async req=>{const headers={...cors,'Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff'},json=(body:unknown,status=200)=>Response.json(body,{status,headers});if(req.method==='OPTIONS')return new Response('ok',{headers:cors});if(req.method!=='POST')return json({error:'Method not allowed'},405);const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);const secret=Deno.env.get('DIARY_PUSH_CRON');
if(secret&&req.headers.get('x-diary-cron')===secret){const r=await db.from('capsule_cleanup').select('path').limit(100);if(r.error)return json({error:'Cleanup unavailable'},500);let removed=0;for(const x of r.data||[]){const live=await db.from('capsule_messages').select('id').contains('images',JSON.stringify([x.path]));if(live.error||live.data?.length)continue;const out=await db.storage.from('capsule-media').remove([x.path]);if(!out.error){await db.from('capsule_cleanup').delete().eq('path',x.path);removed++;}}return json({removed});}
const{data:{user}}=await db.auth.getUser((req.headers.get('authorization')||'').replace(/^Bearer /i,''));if(!user)return json({error:'Sign in again.'},401);
try{
 if(req.headers.get('content-type')?.includes('application/json')){
  const body=await req.json(),path=String(body.path||'');
  if(body.action==='read'){
   let allowed=ownPath(user.id,path);
   if(!allowed){const friend=await db.rpc('friend_id',{of_user:user.id});if(friend.data){const delivered=await db.from('capsule_state').select('delivered_at').eq('user_id',friend.data).not('delivered_at','is',null).maybeSingle();if(delivered.data){const owner=await db.from('capsule_messages').select('id').eq('user_id',friend.data).contains('images',JSON.stringify([path]));allowed=!owner.error&&!!owner.data?.length;}}}
   if(!allowed)return json({error:'Photo unavailable'},404);
   const file=await db.storage.from('capsule-media').download(path);if(file.error||!file.data)return json({error:'Photo unavailable'},404);
   return new Response(file.data,{headers:{...headers,'Content-Type':'image/jpeg'}});
  }
  if(body.action==='delete'){if(!ownPath(user.id,path))return json({error:'Photo unavailable'},404);const out=await db.storage.from('capsule-media').remove([path]);if(!out.error)await db.from('capsule_cleanup').delete().eq('path',path);return json({ok:true});}
  return json({error:'Invalid action'},400);
 }
 if(Number(req.headers.get('content-length'))>6000000)return json({error:'Photo too large'},413);
 const form=await req.formData(),messageId=String(form.get('message_id')||''),photo=form.get('photo');
 if(!uuid(messageId)||!(photo instanceof File)||photo.type!=='image/jpeg'||photo.size>5242880||!jpeg(new Uint8Array(await photo.arrayBuffer())))return json({error:'Invalid photo'},400);
 const path=user.id+'/'+messageId+'/'+crypto.randomUUID()+'.jpg';
 const upload=await db.storage.from('capsule-media').upload(path,photo,{contentType:'image/jpeg',cacheControl:'0',upsert:false});
 if(upload.error)throw Error('Photo upload failed. Try again.');
 return json({ok:true,path});
}catch(e){return json({error:e instanceof Error?e.message:'Photo failed'},400);}});
