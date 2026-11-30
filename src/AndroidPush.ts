import {supabase} from './lib/supabase';
declare global {interface Window {DearDiaryAndroid?:{postMessage:(data:string)=>void}}}
// The native bridge is scoped to this exact HTTPS origin and top frame.
export function listenAndroidPush(uid:string|null){
 const bridge=window.DearDiaryAndroid;if(!bridge)return()=>{};
 let active=true,inflight=false;
 const syncBadge=async()=>{if(!uid||!active||inflight||document.hidden||document.documentElement.hasAttribute('data-dd-friend-mode')||!document.querySelector('[data-dd-app-open="true"]'))return;inflight=true;try{const{data,error}=await supabase.rpc('activity_badge_self');if(active&&!error&&data&&Number.isInteger(data.count)&&Number.isSafeInteger(data.at)&&!document.hidden&&!document.documentElement.hasAttribute('data-dd-friend-mode')&&document.querySelector('[data-dd-app-open="true"]'))bridge.postMessage(JSON.stringify({op:'inbox-badge',uid,count:data.count,at:data.at}));}catch{}finally{inflight=false;}};
 const visible=()=>{void syncBadge();};const badgeTimer=setInterval(visible,30000);window.addEventListener('dd-activity-changed',visible);window.addEventListener('focus',visible);document.addEventListener('visibilitychange',visible);void syncBadge();
 const onToken=async(e:Event)=>{const token=(e as CustomEvent).detail;if(!uid||typeof token!=='string'||token.length<20||token.length>4096)return;
  const {data:{session}}=await supabase.auth.getSession();if(!active||session?.user.id!==uid)return;
  await fetch(import.meta.env.VITE_SUPABASE_URL+'/functions/v1/android-push-token',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token,apikey:import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY},body:JSON.stringify({token})}).catch(()=>{});
 };
 window.addEventListener('dd-android-token',onToken);
 bridge.postMessage(JSON.stringify(uid?{op:'bind',uid}:{op:'unbind'}));bridge.postMessage(JSON.stringify({op:'ready'}));
 return()=>{active=false;clearInterval(badgeTimer);window.removeEventListener('dd-activity-changed',visible);window.removeEventListener('focus',visible);document.removeEventListener('visibilitychange',visible);window.removeEventListener('dd-android-token',onToken);};
}
