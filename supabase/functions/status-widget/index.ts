import{createClient}from'npm:@supabase/supabase-js@2';
// Native-only bearer for the home screen widget. Reads two status texts and the owner's 3 button labels, or sets the owner's own status to one of those 3 labels (checked in the database). Nothing else.
Deno.serve(async req=>{
 const out=(body:object,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
 if(req.method!=='POST')return out({ok:false},405);
 try{
  if(Number(req.headers.get('content-length'))>512)return out({ok:false},413);
  const raw=await req.text();if(raw.length>512)return out({ok:false},413);
  const d=JSON.parse(raw),token=(req.headers.get('authorization')||'').replace(/^Bearer /,'');
  if(!/^[a-f0-9]{64}$/.test(token)||(d.action!=='get'&&d.action!=='set')||(d.action==='set'&&(typeof d.status!=='string'||d.status.length<1||d.status.length>16)))return out({ok:false},400);
  const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const r=await db.rpc('status_widget_call',{p_token:token,p_status:d.action==='set'?d.status:null,p_notify:d.action==='set'&&d.notify===true});
  if(r.error||!r.data?.ok)return out({ok:false},/Too fast/.test(r.error?.message||'')?429:403);
  return out({ok:true,me:r.data.me,friend:r.data.friend,buttons:r.data.buttons});
 }catch{return out({ok:false},503);}
});
