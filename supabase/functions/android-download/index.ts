import{createClient}from'npm:@supabase/supabase-js@2';
// Signed-in people only. Mints a 10 minute link to the latest released APK in the private bucket. Nothing public, no other data.
const headers={'Access-Control-Allow-Origin':'https://dear-diary-app.github.io','Access-Control-Allow-Headers':'authorization,apikey,content-type','Content-Type':'application/json','Cache-Control':'no-store'};
Deno.serve(async req=>{
 const out=(x:unknown,s=200)=>new Response(JSON.stringify(x),{status:s,headers});
 if(req.method==='OPTIONS')return new Response('ok',{headers});if(req.method!=='POST')return out({error:'method'},405);
 try{
  const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const token=(req.headers.get('Authorization')||'').replace(/^Bearer /,'');if(!token)return out({error:'unauthorized'},401);
  const{data:{user}}=await db.auth.getUser(token);if(!user)return out({error:'unauthorized'},401);
  const{data:p}=await db.from('profiles').select('id').eq('id',user.id).maybeSingle();if(!p)return out({error:'unauthorized'},403);
  const{data:r,error}=await db.from('android_releases').select('version_code,version_name,bytes,object_path').eq('active',true).order('version_code',{ascending:false}).limit(1).maybeSingle();
  if(error||!r)return out({error:'unavailable'},503);
  const name='Dear-Diary-'+r.version_name+'.apk';
  const{data,error:e}=await db.storage.from('private-android-releases').createSignedUrl(r.object_path,600,{download:name});
  if(e||!data?.signedUrl)return out({error:'unavailable'},503);
  return out({ok:true,version:r.version_name,bytes:r.bytes,url:data.signedUrl,expires_in:600});
 }catch{return out({error:'unavailable'},503);}
});
