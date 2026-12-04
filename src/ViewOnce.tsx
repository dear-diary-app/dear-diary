import React,{useEffect,useRef,useState}from'react';
import{viewOnceNative,openViewOnce,useViewOnceState,markOpened}from'./viewOnceApi';
import type{ChatMsg}from'./ChatStore';

export const VIEW_ONCE_SECONDS=10;
const Eye=()=><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" strokeDasharray="3 3"/><path d="M12 8v8M9.5 10 12 8l2.5 2"/></svg>;
const NOTE:Record<string,string>={
 app:'Open this photo in the Dear Diary app.',
 unsupported:'This app version or phone cannot open view once photos. Update the Dear Diary app.',
 locked:'Unlock the app and try again.',
 network:'Could not reach the server. The photo is still waiting.',
 lost:'The photo could not load and cannot be opened again.',
 opened:'This photo was already opened.'};

/** Sender toggle at the right of the staged photos: a circled 1, like Instagram. Off = dashed outline, on = filled. */
export function ViewOnceChip({on,onChange}:{on:boolean;onChange:(v:boolean)=>void}){
 return <button type="button" className={`dd-vo-one${on?' is-on':''}`} aria-pressed={on} aria-label="View once" title="View once" onPointerDown={e=>e.preventDefault()} onClick={()=>onChange(!on)}><svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true"><circle cx="13" cy="13" r="11" fill={on?'currentColor':'none'} stroke="currentColor" strokeWidth="1.8" strokeDasharray={on?undefined:'3.6 3'}/><path d="M11 9.8 13.4 8.2V17.8" fill="none" stroke={on?'var(--dd-vo-on-ink,#fff)':'currentColor'} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"/></svg></button>;
}

/** Bubble in chat. Recipient on web: only "Photo", never opens. */
export function ViewOnceBubble({m,mine,uid,sending}:{m:ChatMsg;mine:boolean;uid:string;sending:boolean}){
 const state=useViewOnceState(m.id,sending),[busy,setBusy]=useState(false),[note,setNote]=useState(''),[shot,setShot]=useState<string|null>(null);
 const opened=state==='opened',canOpen=!mine&&!opened&&!sending&&state==='ready';
 const tap=async()=>{
  if(!canOpen||busy)return;
  if(!viewOnceNative()){setNote(NOTE.app);return;}
  setBusy(true);setNote('');
  const r=await openViewOnce(uid,m.id);
  setBusy(false);
  if(r.ok){markOpened(m.id);setShot(URL.createObjectURL(r.blob));return;}
  if(r.why==='opened'||r.why==='lost')markOpened(m.id);
  setNote(NOTE[r.why]||NOTE.network);
 };
 return <div className={`dd-vo${opened?' is-opened':''}${canOpen?' is-ready':''}`}>
  {mine
  ?<div className="dd-vo-bubble is-mine" aria-label="Photo, view once. Hold to unsend.">
   <span className="dd-vo-icon"><Eye/></span>
   <span className="dd-vo-label">{opened?'Opened':busy?'Opening...':'Photo'}</span>
  </div>
  :<button type="button" className="dd-vo-bubble" disabled={!canOpen||busy} aria-label={opened?'Opened photo':'Photo, tap to open once'} onClick={e=>{e.stopPropagation();void tap();}} onPointerDown={e=>e.stopPropagation()} onKeyDown={e=>e.stopPropagation()}>
   <span className="dd-vo-icon"><Eye/></span>
   <span className="dd-vo-label">{opened?'Opened':busy?'Opening...':'Photo'}</span>
  </button>}
  {note&&<span className="dd-vo-note" role="status">{note}</span>}
  {shot&&<ViewOnceViewer url={shot} onClose={()=>{URL.revokeObjectURL(shot);setShot(null);}}/>}
 </div>;
}

/** Image only. No buttons, no reactions. Closes after 10 seconds, on tap, on Back, or when the app leaves the screen. */
export function ViewOnceViewer({url,onClose}:{url:string;onClose:()=>void}){
 const done=useRef(false),img=useRef<HTMLImageElement>(null);
 useEffect(()=>{
  const end=()=>{if(done.current)return;done.current=true;if(img.current)img.current.removeAttribute('src');if(window.history.state?.ddvo){window.removeEventListener('popstate',end);window.history.back();}onClose();};
  window.history.pushState({...(window.history.state??{}),ddvo:1},'');
  const timer=window.setTimeout(end,VIEW_ONCE_SECONDS*1000);
  const hide=()=>{if(document.hidden)end();};
  window.addEventListener('popstate',end);window.addEventListener('pagehide',end);window.addEventListener('dd-native-background',end);document.addEventListener('visibilitychange',hide);
  return()=>{window.clearTimeout(timer);window.removeEventListener('popstate',end);window.removeEventListener('pagehide',end);window.removeEventListener('dd-native-background',end);document.removeEventListener('visibilitychange',hide);};
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[]);
 return <div className="dd-vo-view" role="dialog" aria-modal="true" aria-label="View once photo" onClick={()=>{if(!done.current){done.current=true;if(img.current)img.current.removeAttribute('src');if(window.history.state?.ddvo)window.history.back();onClose();}}} onContextMenu={e=>e.preventDefault()}>
  <img ref={img} src={url} alt="View once photo" draggable={false}/>
  <span className="dd-vo-timer" style={{animationDuration:VIEW_ONCE_SECONDS+'s'}} aria-hidden="true"/>
 </div>;
}
