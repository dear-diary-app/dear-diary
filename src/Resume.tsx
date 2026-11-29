import React,{useEffect} from 'react';
import {useLocation} from 'react-router-dom';
import {useAuth} from './store';
// Device-local navigation metadata only. No diary/chat text, secrets or unlock grants.
export function ResumePlace({children}:{children:React.ReactNode}){
 const {session}=useAuth(),uid=session!.user.id,loc=useLocation();
 // A fresh app launch stays on Home. Background resume keeps this mounted route.
 // Explicit notification/deep-link destinations are still honored.
 useEffect(()=>{
  const k=`dd_scroll_${uid}_${loc.pathname}`;let ready=false,frame=0;
  let y=0;try{y=Number(localStorage.getItem(k)||0);}catch{}
  const restore=()=>{if(ready||!document.querySelector('.dd-route-page'))return;window.scrollTo(0,y);ready=true;observer.disconnect();};
  const observer=new MutationObserver(restore);observer.observe(document.getElementById('root')!,{childList:true,subtree:true});frame=requestAnimationFrame(restore);
  const save=()=>{if(!ready||!document.querySelector('.dd-route-page'))return;try{localStorage.setItem(k,String(window.scrollY));}catch{}};
  window.addEventListener('scroll',save,{passive:true});window.addEventListener('pagehide',save);document.addEventListener('visibilitychange',save);
  return()=>{save();observer.disconnect();cancelAnimationFrame(frame);window.removeEventListener('scroll',save);window.removeEventListener('pagehide',save);document.removeEventListener('visibilitychange',save);};
 },[uid,loc.pathname]);
 return <>{children}</>;
}
