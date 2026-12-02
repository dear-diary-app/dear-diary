import{useEffect}from'react';
import{supabase}from'./lib/supabase';
import{friendModeOn}from'./friendPrivacy';
import{cleanSong,type Song}from'./Song';

export interface CapsuleState{armed:boolean;duration_months:number;last_seen:string|null;delivered_at:string|null;messages:number}
export interface CapsuleMessage{id:string;body:string;images:string[];song:Song|null;position:number;created_at:string;updated_at:string}
export interface CapsuleReply{message_id:string;body:string;created_at:string}

const PATH=/^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/i;
const cleanImages=(v:unknown):string[]=>Array.isArray(v)?v.filter(p=>typeof p==='string'&&PATH.test(p)).slice(0,3):[];
const cleanMessage=(v:any):CapsuleMessage|null=>{if(!v||typeof v!=='object'||typeof v.id!=='string'||!/^[0-9a-f-]{36}$/i.test(v.id)||typeof v.body!=='string')return null;return{id:v.id,body:v.body.slice(0,20000),images:cleanImages(v.images),song:cleanSong(v.song),position:Number.isFinite(v.position)?Number(v.position):0,created_at:String(v.created_at||''),updated_at:String(v.updated_at||'')};};

export async function capsuleState():Promise<CapsuleState>{const r=await supabase.rpc('capsule_state_get');if(r.error)throw Error('unavailable');const s=r.data||{};return{armed:s.armed===true,duration_months:Number(s.duration_months)||3,last_seen:typeof s.last_seen==='string'?s.last_seen:null,delivered_at:typeof s.delivered_at==='string'?s.delivered_at:null,messages:Number(s.messages)||0};}
export async function capsuleSaveSettings(months:number,armed:boolean){const r=await supabase.rpc('capsule_save',{p_duration_months:months,p_armed:armed});if(r.error)throw Error('unavailable');}
export async function capsuleList():Promise<CapsuleMessage[]>{const r=await supabase.rpc('capsule_list');if(r.error)throw Error('unavailable');return(Array.isArray(r.data)?r.data:[]).map(cleanMessage).filter(Boolean)as CapsuleMessage[];}
export async function capsuleSaveMessage(m:{id:string;body:string;images:string[];song:Song|null;position:number}){const r=await supabase.rpc('capsule_message_save',{p_id:m.id,p_body:m.body,p_images:m.images,p_song:m.song,p_position:m.position});if(r.error)throw Error('unavailable');}
export async function capsuleDeleteMessage(id:string){const r=await supabase.rpc('capsule_message_delete',{p_id:id});if(r.error)throw Error('unavailable');}
export async function capsuleDelivered():Promise<string|null>{const r=await supabase.rpc('capsule_delivered');if(r.error)throw Error('unavailable');return typeof r.data==='string'?r.data:null;}
export async function capsuleRead():Promise<CapsuleMessage[]>{const r=await supabase.rpc('capsule_read');if(r.error)throw Error('unavailable');return(Array.isArray(r.data)?r.data:[]).map(cleanMessage).filter(Boolean)as CapsuleMessage[];}
export async function capsuleReply(messageId:string,body:string){const r=await supabase.rpc('capsule_reply',{p_message_id:messageId,p_body:body});if(r.error)throw Error('unavailable');}
export async function capsuleReplies():Promise<CapsuleReply[]>{const r=await supabase.rpc('capsule_replies');if(r.error)throw Error('unavailable');return(Array.isArray(r.data)?r.data:[]).filter((x:any)=>x&&typeof x.message_id==='string'&&typeof x.body==='string').map((x:any)=>({message_id:x.message_id,body:String(x.body).slice(0,4000),created_at:String(x.created_at||'')}));}

// Presence anchor: opening the app resets the timer; leaving restarts it. No row, no-op server-side.
export async function capsuleTouch(){try{await supabase.rpc('capsule_touch');}catch{}}
export function useCapsuleTouch(){useEffect(()=>{if(friendModeOn())return;void capsuleTouch();const timer=window.setInterval(()=>{if(!document.hidden)void capsuleTouch();},5*60*1000);const visible=()=>{if(!document.hidden)void capsuleTouch();};document.addEventListener('visibilitychange',visible);return()=>{clearInterval(timer);document.removeEventListener('visibilitychange',visible);};},[]);}

async function media(body:FormData|object){const{data:{session}}=await supabase.auth.getSession();if(!session||friendModeOn())throw Error('unavailable');const r=await fetch(import.meta.env.VITE_SUPABASE_URL+'/functions/v1/capsule-media',{method:'POST',cache:'no-store',headers:{Authorization:'Bearer '+session.access_token,apikey:import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,...(body instanceof FormData?{}:{'Content-Type':'application/json'})},body:body instanceof FormData?body:JSON.stringify(body)});return r;}
export async function capsuleUploadImage(messageId:string,photo:Blob):Promise<string>{const form=new FormData();form.set('message_id',messageId);form.set('photo',new File([photo],'photo.jpg',{type:'image/jpeg'}));const r=await media(form);const d=await r.json().catch(()=>({}));if(!r.ok||typeof d.path!=='string'||!PATH.test(d.path))throw Error(typeof d.error==='string'?d.error:'Photo upload failed. Try again.');return d.path;}
export async function capsuleImageUrl(path:string):Promise<string>{const r=await media({action:'read',path});if(!r.ok)throw Error('unavailable');return URL.createObjectURL(await r.blob());}
export async function capsuleDeleteImage(path:string){const r=await media({action:'delete',path});if(!r.ok)throw Error('unavailable');}

// Resize any image the picker returns into the jpeg shape the capsule accepts.
export async function capsulePreparePhoto(file:Blob):Promise<Blob>{const bitmap=await createImageBitmap(file);const scale=Math.min(1,2000/Math.max(bitmap.width,bitmap.height));const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));const ctx=canvas.getContext('2d');if(!ctx)throw Error('unavailable');ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/jpeg',0.87));if(!blob||blob.size>5242880)throw Error('Photo is too large');return blob;}
