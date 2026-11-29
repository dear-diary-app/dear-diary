import React,{useEffect,useState}from'react';
import{useAuth}from'./store';import{Toggle}from'./ui';
const event='dd-reels-nav-preference';
const key=(uid:string)=>'dd-reels-nav-visible-v1:'+uid;
function read(uid?:string){if(!uid)return true;try{return localStorage.getItem(key(uid))!=='off';}catch{return true;}}
export function useReelsNavVisible(){const{session}=useAuth(),uid=session?.user.id;const[state,setState]=useState({uid,visible:read(uid)});
 useEffect(()=>{const update=()=>setState({uid,visible:read(uid)});update();const storage=(e:StorageEvent)=>{if(e.key===null||e.key===key(uid||''))update();};window.addEventListener(event,update);window.addEventListener('storage',storage);return()=>{window.removeEventListener(event,update);window.removeEventListener('storage',storage);};},[uid]);
 return{visible:state.uid===uid?state.visible:read(uid),setVisible:(visible:boolean)=>{if(!uid)return false;try{localStorage.setItem(key(uid),visible?'on':'off');setState({uid,visible});window.dispatchEvent(new Event(event));return true;}catch{return false;}}};
}
export function ReelsNavPreference(){const{visible,setVisible}=useReelsNavVisible(),[error,setError]=useState('');return <section className="dd-card" aria-label="Navigation preferences"><h2 className="dd-card-title">Navigation</h2><Toggle label="Show Reels in navigation" hint="Show the Reels button in the bottom bar. On by default. Saved for your account on this device only, not your partner's. Hiding it does not block Instagram or change quick sharing." on={visible} onChange={value=>setError(setVisible(value)?'':'Could not save this preference on this device. Try again.')} />{error&&<p className="dd-card-note" role="alert">{error}</p>}</section>;}
