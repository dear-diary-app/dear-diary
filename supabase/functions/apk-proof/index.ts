import{createClient}from'npm:@supabase/supabase-js@2';
import{verifyAttestation,sha256hex,b64}from'./attest.ts';
// Proves a request comes from the genuine Dear Diary Android app, not a browser.
// 1) attest: the app's Keystore key must come with a Google-rooted hardware attestation for this package and signing cert.
// 2) ticket: the app signs a fresh server challenge for ONE action (open item X) with that key. Result: a 60 second single-use ticket.
const headers={'Access-Control-Allow-Origin':'https://dear-diary-app.github.io','Access-Control-Allow-Headers':'authorization,apikey,content-type','Content-Type':'application/json','Cache-Control':'no-store'};
const PURPOSE=/^(vo|instant):[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
Deno.serve(async req=>{
 const out=(v:unknown,status=200)=>new Response(JSON.stringify(v),{status,headers});if(req.method==='OPTIONS')return out({});if(req.method!=='POST')return out({},405);
 const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);const{data:{user}}=await db.auth.getUser((req.headers.get('authorization')||'').replace(/^Bearer /i,''));if(!user)return out({error:'signin'},401);
 try{const b=await req.json();const now=new Date().toISOString();
  await db.from('apk_proof_challenges').delete().eq('user_id',user.id).lt('expires_at',now);await db.from('apk_tickets').delete().eq('user_id',user.id).lt('expires_at',now);
  const pending=await db.from('apk_proof_challenges').select('id',{count:'exact',head:true}).eq('user_id',user.id);if((pending.count||0)>30)return out({error:'busy'},429);
  if(b.action==='attest-nonce'){const challenge=crypto.randomUUID()+crypto.randomUUID();const r=await db.from('apk_proof_challenges').insert({user_id:user.id,purpose:'attest',challenge}).select('id').single();if(r.error)throw Error();return out({challenge,challengeId:r.data.id});}
  if(b.action==='attest'){
   const{data:c}=await db.from('apk_proof_challenges').delete().eq('id',String(b.challengeId||'')).eq('user_id',user.id).eq('purpose','attest').gt('expires_at',now).select().maybeSingle();if(!c)return out({error:'expired'},400);
   const v=await verifyAttestation(b.chain,c.challenge);if(!v.ok)return out({error:'attestation',why:v.why},403);
   const id=await sha256hex(v.publicKey);if(id!==b.id)return out({error:'key'},400);
   await db.from('apk_attested_keys').delete().eq('user_id',user.id).neq('id',id);
   const r=await db.from('apk_attested_keys').upsert({user_id:user.id,id,public_key:btoa(String.fromCharCode(...v.publicKey)),security_level:v.level,boot_state:v.boot});if(r.error)throw Error();return out({ok:true});
  }
  const keyId=String(b.id||'');if(!/^[a-f0-9]{64}$/.test(keyId))return out({error:'key'},400);
  const{data:key}=await db.from('apk_attested_keys').select('public_key').eq('user_id',user.id).eq('id',keyId).maybeSingle();if(!key)return out({error:'not_attested'},403);
  const purpose=String(b.purpose||'');if(!PURPOSE.test(purpose))return out({error:'purpose'},400);
  if(b.action==='challenge'){const challenge=crypto.randomUUID()+crypto.randomUUID();const r=await db.from('apk_proof_challenges').insert({user_id:user.id,purpose,challenge}).select('id').single();if(r.error)throw Error();return out({challenge,challengeId:r.data.id});}
  if(b.action==='ticket'){
   const{data:c}=await db.from('apk_proof_challenges').delete().eq('id',String(b.challengeId||'')).eq('user_id',user.id).eq('purpose',purpose).gt('expires_at',now).select().maybeSingle();if(!c)return out({error:'expired'},400);
   const pub=await crypto.subtle.importKey('spki',b64(key.public_key),{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
   const ok=await crypto.subtle.verify('RSASSA-PKCS1-v1_5',pub,b64(String(b.signature||'')),new TextEncoder().encode(purpose+'|'+c.challenge));if(!ok)return out({error:'signature'},403);
   const t=await db.from('apk_tickets').insert({user_id:user.id,purpose}).select('id').single();if(t.error)throw Error();return out({ticket:t.data.id});
  }
  return out({error:'action'},400);
 }catch{return out({error:'proof_failed'},400);}
});
