import{useEffect,useState}from'react';
import{supabase}from'./lib/supabase';
import{friendModeOn}from'./friendPrivacy';

/** True only inside the Android app build that can prove itself to the server. The server never trusts this flag. */
export const viewOnceNative=()=>!!window.DearDiaryAndroid&&(window as any).ddNativeViewOnce===1;
export class ProofError extends Error{constructor(public kind:'app'|'unsupported'|'locked'|'network'){super(kind);this.name='ProofError';}}

const fn=(name:string)=>import.meta.env.VITE_SUPABASE_URL+'/functions/v1/'+name;
async function call(name:string,body:FormData|object,signal?:AbortSignal){
 const{data:{session}}=await supabase.auth.getSession();if(!session||friendModeOn())throw new ProofError('locked');
 return fetch(fn(name),{method:'POST',signal,cache:'no-store',headers:{Authorization:'Bearer '+session.access_token,apikey:import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,...(body instanceof FormData?{}:{'Content-Type':'application/json'})},body:body instanceof FormData?body:JSON.stringify(body)});
}
function native(op:string,uid:string,extra:object={}){
 const request=crypto.randomUUID();
 return new Promise<any>((resolve,reject)=>{
  const timer=setTimeout(()=>{window.removeEventListener('dd-native-viewonce',on);reject(new ProofError('unsupported'));},15000);
  const on=(e:Event)=>{const d=(e as CustomEvent).detail;if(d?.request!==request)return;clearTimeout(timer);window.removeEventListener('dd-native-viewonce',on);d.error?reject(Object.assign(Error(d.error),{code:d.error})):resolve(d);};
  window.addEventListener('dd-native-viewonce',on);window.DearDiaryAndroid?.postMessage(JSON.stringify({op,uid,request,...extra}));
 });
}
async function attest(uid:string){
 const n=await(await call('apk-proof',{action:'attest-nonce'})).json();if(!n.challenge)throw new ProofError('network');
 const k=await native('vo-attest',uid,{challenge:n.challenge});
 const r=await call('apk-proof',{action:'attest',challengeId:n.challengeId,id:k.id,chain:k.chain});
 if(r.status===403)throw new ProofError('unsupported');if(!r.ok)throw new ProofError('network');
}
/** One single-use, 60 second ticket for exactly one action ("vo:<id>" or "instant:<id>"). Native app only. */
export async function apkTicket(uid:string,purpose:string):Promise<string>{
 if(!viewOnceNative())throw new ProofError('app');
 try{
  for(let pass=0;pass<2;pass++){
   let id:string;
   try{id=(await native('vo-sign',uid,{message:'probe|'+purpose})).id;}catch(e){if((e as any).code==='no_key'&&pass===0){await attest(uid);continue;}throw e;}
   const c=await(await call('apk-proof',{action:'challenge',id,purpose})).json();
   if(c.error==='not_attested'&&pass===0){await attest(uid);continue;}
   if(!c.challenge)throw new ProofError('network');
   const s=await native('vo-sign',uid,{message:purpose+'|'+c.challenge});
   const t=await(await call('apk-proof',{action:'ticket',id,purpose,challengeId:c.challengeId,signature:s.signature})).json();
   if(!t.ticket)throw new ProofError('unsupported');return t.ticket;
  }
  throw new ProofError('unsupported');
 }catch(e){if(e instanceof ProofError)throw e;if((e as any)?.code==='view_once_unavailable')throw new ProofError('locked');throw new ProofError('unsupported');}
}
export type OpenResult={ok:true;blob:Blob}|{ok:false;why:'app'|'opened'|'lost'|'unsupported'|'locked'|'network'};
export async function openViewOnce(uid:string,id:string):Promise<OpenResult>{
 let ticket='';
 try{ticket=await apkTicket(uid,'vo:'+id);}catch(e){return{ok:false,why:e instanceof ProofError?e.kind:'network'};}
 try{
  const r=await call('view-once',{action:'open',id,ticket});
  if(r.ok)return{ok:true,blob:await r.blob()};
  const d=await r.json().catch(()=>({}));
  return{ok:false,why:r.status===403?'app':d.error==='lost'?'lost':'opened'};
 }catch{return{ok:false,why:'network'};}
}
export async function uploadViewOnce(id:string,blob:Blob){
 const form=new FormData();form.append('id',id);form.append('photo',blob,'photo.jpg');
 const r=await call('view-once',form);if(!r.ok){throw Error('Photo upload failed ['+(r.status===413?'SIZE':'PHOTO')+']');}
}

type State='staged'|'ready'|'opened';
const known=new Map<string,State>(),subs=new Set<()=>void>(),want=new Set<string>();let timer=0,channel:ReturnType<typeof supabase.channel>|null=null;
const emit=()=>subs.forEach(f=>f());
function flush(){timer=0;const ids=[...want];want.clear();if(!ids.length)return;void supabase.from('view_once_photos').select('id,state').in('id',ids).then(r=>{for(const x of r.data||[])known.set(x.id,x.state as State);emit();});}
function listen(){if(channel)return;channel=supabase.channel('view-once-state').on('postgres_changes',{event:'*',schema:'public',table:'view_once_photos'},p=>{const row=(p.new||{}) as{id?:string;state?:State};if(row.id&&row.state){known.set(row.id,row.state);emit();}}).subscribe();}
export function markOpened(id:string){known.set(id,'opened');emit();}
/** Sender and recipient both see only: waiting to be opened, or opened. */
export function useViewOnceState(id:string,sending:boolean){
 const[,tick]=useState(0);
 useEffect(()=>{const f=()=>tick(n=>n+1);subs.add(f);listen();if(!sending&&known.get(id)!=='opened'){want.add(id);if(!timer)timer=window.setTimeout(flush,30);}return()=>{subs.delete(f);};},[id,sending]);
 return known.get(id)??null;
}

/** After an unsend: asks the server to remove the queued file right away. Failure is harmless, the next call sweeps it. */
export async function sweepViewOnce():Promise<void>{try{await call('view-once',{action:'sweep'});}catch{/* ignore */}}
