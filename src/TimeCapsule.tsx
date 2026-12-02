import React,{useEffect,useRef,useState}from'react';
import{Navigate}from'react-router-dom';
import{useAuth,verifyPin}from'./store';
import{friendModeOn}from'./friendPrivacy';
import{TopBar}from'./ui';
import{Clock,ImagePlus,Lock,Trash}from'./icons';
import{SongPicker}from'./Song';
import type{Song}from'./Song';
import{capsuleDeleteImage,capsuleDeleteMessage,capsuleImageUrl,capsuleList,capsulePreparePhoto,capsuleSaveMessage,capsuleSaveSettings,capsuleState,capsuleUploadImage,type CapsuleMessage,type CapsuleState}from'./capsule';
import{CapsuleView}from'./CapsuleReader';
import{personById}from'./model';
import'./capsule.css';

const when=(iso:string)=>iso?new Date(iso).toLocaleString('en-IN',{day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit'}):'';

export function CapsuleImage({path,alt=''}:{path:string;alt?:string}){const[url,setUrl]=useState(''),[failed,setFailed]=useState(false);
 useEffect(()=>{let alive=true,settled=false;let object='';capsuleImageUrl(path).then(u=>{if(alive){object=u;settled=true;setUrl(u);}else URL.revokeObjectURL(u);}).catch(()=>{if(alive)setFailed(true);});return()=>{alive=false;if(settled&&object)URL.revokeObjectURL(object);};},[path]);
 if(failed)return <p className="dd-capsule-img-error" role="status">A photo could not load.</p>;
 return url?<img className="dd-capsule-img" src={url} alt={alt} loading="lazy"/>:<div className="dd-capsule-img dd-capsule-img-loading" aria-label="Photo loading"/>;
}

interface Draft{id:string;body:string;images:string[];song:Song|null;position:number;updated_at:string;isNew:boolean;dirty:boolean;busy:boolean;note:string;auto:'idle'|'saving'|'saved'|'error'}
const toDraft=(m:CapsuleMessage):Draft=>({id:m.id,body:m.body,images:m.images,song:m.song,position:m.position,updated_at:m.updated_at,isNew:false,dirty:false,busy:false,note:'',auto:'idle'});

function MessageCard({draft,onChange,onSave,onDelete}:{draft:Draft;onChange:(d:Draft)=>void;onSave:(d:Draft)=>void;onDelete:(d:Draft)=>void}){
 const file=useRef<HTMLInputElement>(null),latest=useRef(draft),saver=useRef(onSave);latest.current=draft;saver.current=onSave;
 const hasContent=!!(draft.body.trim()||draft.images.length||draft.song);
 const skipFlush=useRef(false);
 useEffect(()=>{const flush=()=>{const d=latest.current;if(skipFlush.current||!d.dirty||d.busy||d.auto==='saving'||!(d.body.trim()||d.images.length||d.song))return;saver.current(d);};const hide=()=>{if(document.visibilityState==='hidden')flush();};document.addEventListener('visibilitychange',hide);window.addEventListener('pagehide',flush);return()=>{document.removeEventListener('visibilitychange',hide);window.removeEventListener('pagehide',flush);flush();};},[]);
 useEffect(()=>{if(!draft.dirty||draft.busy||draft.auto==='saving'||draft.auto==='error'||!hasContent)return;const t=setTimeout(()=>saver.current(latest.current),1200);return()=>clearTimeout(t);},[draft.body,draft.images,draft.song,draft.dirty,draft.busy,draft.auto,hasContent]);
 const addPhoto=async(f:File)=>{onChange({...draft,busy:true,note:''});try{const blob=await capsulePreparePhoto(f);const path=await capsuleUploadImage(draft.id,blob);onChange({...draft,busy:false,images:[...draft.images,path].slice(0,3),dirty:true,auto:'idle'});}catch(e){onChange({...draft,busy:false,note:e instanceof Error?e.message:'Photo could not be added.'});}};
 const removePhoto=async(path:string)=>{onChange({...draft,busy:true,note:''});try{await capsuleDeleteImage(path);onChange({...draft,busy:false,images:draft.images.filter(p=>p!==path),dirty:true,auto:'idle'});}catch{onChange({...draft,busy:false,note:'Photo could not be removed.'});}};
 return <section className="dd-card dd-capsule-message" aria-label="Capsule message">
  <textarea className="dd-capsule-text" aria-label="Message text" rows={6} maxLength={20000} placeholder="Write what you want them to know..." value={draft.body} disabled={draft.busy} onChange={e=>onChange({...draft,body:e.target.value,dirty:true,auto:'idle'})}/>
  {draft.images.length>0&&<div className="dd-capsule-photos">{draft.images.map(p=><span key={p} className="dd-capsule-photo"><CapsuleImage path={p}/><button type="button" className="dd-capsule-photo-remove" aria-label="Remove photo" disabled={draft.busy} onClick={()=>void removePhoto(p)}>×</button></span>)}</div>}
  <div className="dd-capsule-message-tools">
   <button type="button" className="dd-btn dd-btn-ghost" disabled={draft.busy||draft.images.length>=3} onClick={()=>file.current?.click()}><ImagePlus size={17}/> Photo{draft.images.length?` (${draft.images.length}/3)`:' up to 3'}</button>
   <input ref={file} type="file" accept="image/*" hidden onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void addPhoto(f);}}/>
  </div>
  <SongPicker song={draft.song} onChange={s=>onChange({...draft,song:s,dirty:true,auto:'idle'})}/>
  {draft.updated_at&&!draft.isNew&&<p className="dd-capsule-edited">Last edited {when(draft.updated_at)}</p>}
  {draft.note&&<p className="dd-card-note" role="status">{draft.note}</p>}
  <div className="dd-capsule-message-actions">
   <span className="dd-capsule-saved" role="status" aria-live="polite">{draft.auto==='saving'?'Saving...':draft.auto==='error'?'Could not save. Keep typing to retry.':draft.dirty?(hasContent?'Saving soon...':''):draft.auto==='saved'?'Saved':''}</span>
   <button type="button" className="dd-btn dd-btn-ghost dd-capsule-delete" disabled={draft.busy} onClick={()=>{skipFlush.current=true;void onDelete(draft);}}><Trash size={16}/> Delete</button>
  </div>
 </section>;
}

export function TimeCapsule(){
 const auth=useAuth(),[pin,setPin]=useState(''),[unlocked,setUnlocked]=useState(false),[pinBusy,setPinBusy]=useState(false),[pinError,setPinError]=useState('');
 const[state,setState]=useState<CapsuleState|null>(null),[drafts,setDrafts]=useState<Draft[]>([]),[loading,setLoading]=useState(false),[error,setError]=useState(false),[note,setNote]=useState('');
 const[previewing,setPreviewing]=useState(false);
 const[months,setMonths]=useState(3),[armed,setArmed]=useState(false),[savingSettings,setSavingSettings]=useState(false),[settingsNote,setSettingsNote]=useState('');
 const mine=auth.me==='joydeep'&&!friendModeOn();
 const load=async()=>{setLoading(true);setError(false);try{const[s,rows]=await Promise.all([capsuleState(),capsuleList()]);setState(s);setMonths(s.duration_months);setArmed(s.armed);setDrafts(rows.map(toDraft));}catch{setError(true);}finally{setLoading(false);}};
 useEffect(()=>{if(unlocked)void load();},[unlocked]);
 if(!mine)return <Navigate to="/" replace/>;
 const submitPin=async(e:React.FormEvent)=>{e.preventDefault();if(pinBusy||!/^\d{4}$/.test(pin))return;setPinBusy(true);setPinError('');try{const r=await verifyPin(pin,'verify',auth.me!);if(r.ok){setUnlocked(true);return;}setPin('');setPinError(r.error==='locked'?'Too many tries. PIN locked for 15 minutes.':r.error==='wrong'?'Incorrect PIN. Try again.':r.noPin?'No diary PIN found. Set your diary PIN first.':'Could not verify your PIN.');}catch{setPin('');setPinError('Connection interrupted. Try again.');}finally{setPinBusy(false);}};
 const update=(d:Draft)=>setDrafts(list=>list.map(x=>x.id===d.id?d:x));
 const save=async(d:Draft)=>{update({...d,auto:'saving'});try{await capsuleSaveMessage({id:d.id,body:d.body.trim(),images:d.images,song:d.song,position:d.position});const at=new Date().toISOString();setDrafts(list=>list.map(x=>x.id!==d.id?x:(x.body===d.body&&x.images===d.images&&x.song===d.song)?{...x,isNew:false,dirty:false,auto:'saved',updated_at:at,note:''}:{...x,isNew:false,auto:'idle'}));setState(st=>st?{...st,messages:Math.max(st.messages,1)}:st);}catch{setDrafts(list=>list.map(x=>x.id===d.id?{...x,auto:'error'}:x));}};
 const remove=async(d:Draft)=>{if(d.isNew){setDrafts(list=>list.filter(x=>x.id!==d.id));return;}update({...d,busy:true,note:''});try{await capsuleDeleteMessage(d.id);const rows=await capsuleList();setDrafts(rows.map(toDraft));setState(s=>s?{...s,messages:rows.length}:s);}catch{update({...d,busy:false,note:'Could not delete. Try again.'});}};
 const add=()=>setDrafts(list=>[...list,{id:crypto.randomUUID(),body:'',images:[],song:null,position:list.length,updated_at:'',isNew:true,dirty:true,busy:false,note:'',auto:'idle'}]);
 const saveSettings=async()=>{setSavingSettings(true);setSettingsNote('');try{await capsuleSaveSettings(months,armed);const s=await capsuleState();setState(s);setSettingsNote(armed?'Time capsule is set. It restarts every time you leave and resets every time you come back.':'Time capsule is off. Nothing will be sent.');}catch{setSettingsNote('Could not save. Try again.');}finally{setSavingSettings(false);}};
 if(!unlocked)return <main className="dd-shell dd-shell-narrow dd-capsule-gate"><TopBar back="/settings" backLabel="Back to Settings"/><section className="dd-card dd-capsule-gate-card"><span className="dd-capsule-gate-icon"><Lock size={26}/></span><h1 className="dd-title">Time capsule</h1><p className="dd-sub">Enter your diary PIN to open this private space.</p><form onSubmit={e=>void submitPin(e)}><label className="dd-field"><span>Diary PIN</span><input type="password" inputMode="numeric" autoComplete="off" pattern="[0-9]{4}" maxLength={4} value={pin} disabled={pinBusy} onChange={e=>setPin(e.target.value.replace(/\D/g,''))} aria-label="Diary PIN"/></label>{pinError&&<p className="dd-card-note" role="alert">{pinError}</p>}<button type="submit" className="dd-btn dd-btn-primary" disabled={pinBusy||pin.length!==4}>{pinBusy?'Checking...':'Open'}</button></form></section></main>;
 if(previewing){const now=new Date().toISOString(),rows:CapsuleMessage[]=drafts.filter(d=>d.body.trim()||d.images.length||d.song).map(d=>({id:d.id,body:d.body.trim(),images:d.images,song:d.song,position:d.position,created_at:d.updated_at||now,updated_at:d.updated_at||now}));return <div className="dd-capsule-preview" role="dialog" aria-modal="true" aria-label="Preview of the time capsule"><CapsuleView preview from={personById('joydeep').name} delivered={now} rows={rows} replies={[]} onClose={()=>setPreviewing(false)}/></div>;}
 return <main className="dd-shell dd-shell-narrow dd-capsule"><TopBar back="/settings" backLabel="Back to Settings"/>
 <header className="dd-capsule-heading"><div><h1 className="dd-title">Time capsule</h1><p className="dd-sub">Letters that reach them only if you are away for a long time.</p></div><Clock size={26}/></header>
 <section className="dd-card dd-capsule-how"><h2 className="dd-card-title">How this works</h2><p>Write as many messages as you like, with photos and a song each. Choose how long you must be away before they are sent. The countdown starts when you leave Dear Diary and resets every time you open it. You get a reminder 3 days and 1 day before anything is sent, and opening the app always stops it. Until then, nobody can see any of this.</p></section>
 {state?.delivered_at&&<section className="dd-card" role="status"><h2 className="dd-card-title">Delivered</h2><p>Your time capsule was delivered on {when(state.delivered_at)}. You can still add or edit messages below; everything here stays visible to them.</p></section>}
 <section className="dd-card dd-capsule-timer" aria-label="Timer settings"><h2 className="dd-card-title">The timer</h2>
  <label className="dd-field"><span>Send my messages if I do not open Dear Diary for</span><select value={months} onChange={e=>setMonths(Number(e.target.value))} aria-label="Time away before sending"><option value={1}>1 month</option><option value={2}>2 months</option><option value={3}>3 months</option><option value={6}>6 months</option><option value={12}>1 year</option></select></label>
  <label className="dd-capsule-arm"><input type="checkbox" checked={armed} onChange={e=>setArmed(e.target.checked)}/><span>Turn on the time capsule</span></label>
  <p className="dd-capsule-help">Off: nothing is ever sent. On: your messages go to them if you stay away that long. Press Save timer to apply it. The countdown starts when you press Save timer, and starts again every time you open the app.</p>
  {armed&&drafts.length===0&&<p className="dd-card-note" role="status">Add at least one message. An empty time capsule sends nothing.</p>}
  <button type="button" className="dd-btn dd-btn-primary" disabled={savingSettings} onClick={()=>void saveSettings()}>{savingSettings?'Saving...':'Save timer'}</button>
  {settingsNote&&<p className="dd-card-note" role="status">{settingsNote}</p>}
  {state?.armed&&state.last_seen&&<p className="dd-capsule-edited">Counting from your last visit: {when(state.last_seen)}</p>}
 </section>
 <h2 className="dd-card-title dd-capsule-messages-title">Your messages{drafts.length?` (${drafts.length})`:''}</h2>
 {loading?<p role="status">Opening your time capsule...</p>:error?<section className="dd-card" role="alert"><h2 className="dd-card-title">Could not load</h2><p>Nothing was changed.</p><button className="dd-btn" onClick={()=>void load()}>Retry</button></section>:<>
 {drafts.map(d=><MessageCard key={d.id} draft={d} onChange={update} onSave={save} onDelete={remove}/>)}
 <button type="button" className="dd-btn dd-btn-ghost dd-capsule-add" onClick={add}>+ Add another message</button>
 <button type="button" className="dd-btn dd-btn-ghost dd-capsule-add" disabled={!drafts.some(d=>d.body.trim()||d.images.length||d.song)} onClick={()=>setPreviewing(true)}>Preview as they will see it</button>
 <p className="dd-capsule-edited">Preview shows your messages exactly as they will appear. Nothing is sent and they cannot see it.</p>
 </>}
 {note&&<p className="dd-card-note" role="status">{note}</p>}
 </main>;
}
