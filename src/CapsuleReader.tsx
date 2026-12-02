import React,{useEffect,useState}from'react';
import{Navigate,useNavigate}from'react-router-dom';
import{useAuth}from'./store';
import{friendModeOn}from'./friendPrivacy';
import{personById,otherId}from'./model';
import{SongPill}from'./Song';
import{capsuleDelivered,capsuleRead,capsuleReplies,capsuleReply,type CapsuleMessage,type CapsuleReply}from'./capsule';
import{CapsuleImage}from'./TimeCapsule';
import'./capsule.css';

const when=(iso:string)=>iso?new Date(iso).toLocaleString('en-IN',{day:'numeric',month:'short',year:'numeric'}):'';

function Screen({onExit,children}:{onExit?:()=>void;children:React.ReactNode}){
 return <div className="dd-capsule-screen">{children}{onExit&&<button type="button" className="dd-capsule-exit" aria-label="Close" onClick={onExit}><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" fill="none"/></svg></button>}</div>;
}

function ReplyBox({messageId,onSent}:{messageId:string;onSent:()=>void}){
 const[text,setText]=useState(''),[busy,setBusy]=useState(false),[note,setNote]=useState('');
 const send=async(e:React.FormEvent)=>{e.preventDefault();if(busy||!text.trim())return;setBusy(true);setNote('');try{await capsuleReply(messageId,text.trim());setText('');onSent();}catch{setNote('Your reply could not be saved. Try again.');}finally{setBusy(false);}};
 return <form className="dd-capsule-replybox" onSubmit={e=>void send(e)}>
  <textarea aria-label="Write a reply" rows={3} maxLength={4000} placeholder="Write back, just for yourself..." value={text} disabled={busy} onChange={e=>setText(e.target.value)}/>
  {note&&<p className="dd-card-note" role="status">{note}</p>}
  <button type="submit" className="dd-btn dd-btn-ghost" disabled={busy||!text.trim()}>{busy?'Saving...':'Save reply'}</button>
 </form>;
}

export function CapsuleView({from,delivered,rows,replies,preview,onReplySent,onClose}:{from:string;delivered:string;rows:CapsuleMessage[];replies:CapsuleReply[];preview?:boolean;onReplySent?:()=>void;onClose?:()=>void}){
 const[ready,setReady]=useState(false);
 const bar=preview?<div className="dd-capsule-preview-bar" role="status"><span>Preview only. This is exactly what they will see. Nothing here is sent.</span></div>:null;
 if(!ready)return <Screen onExit={onClose}><main className="dd-capsule-reader dd-capsule-intro" aria-label="Before you read">{bar}<section className="dd-capsule-intro-card"><h1>{from} left something for you.</h1><p>Find a quiet place, be alone, and read each message slowly.</p><button type="button" className="dd-btn dd-btn-primary" onClick={()=>setReady(true)}>I'm ready</button></section></main></Screen>;
 return <Screen onExit={onClose}><main className="dd-capsule-reader" aria-label="Time capsule message">{bar}
  <header className="dd-capsule-reader-head"><small>A time capsule reached you</small><h1>From {from}, with love</h1><time dateTime={delivered}>Arrived {when(delivered)}</time></header>
  {rows.map(m=><article key={m.id} className="dd-capsule-letter">
   {m.body&&m.body.split(/\n{2,}/).map((para,i)=><p key={i}>{para.split('\n').map((line,j)=><React.Fragment key={j}>{j>0&&<br/>}{line}</React.Fragment>)}</p>)}
   {m.images.length>0&&<div className="dd-capsule-photos dd-capsule-photos-reader">{m.images.map(p=><CapsuleImage key={p} path={p} alt="A photo from the time capsule"/>)}</div>}
   {m.song&&<SongPill song={m.song}/>}
   <footer className="dd-capsule-letter-foot"><span>Last edited {when(m.updated_at)}</span></footer>
   <section className="dd-capsule-replies" aria-label="Your replies">
    {replies.filter(r=>r.message_id===m.id).map((r,i)=><p key={i} className="dd-capsule-reply"><span>{r.body}</span><small>You · {when(r.created_at)}</small></p>)}
    <p className="dd-capsule-reply-note">Replies stay here, only for you. He will not read them.</p>
    {preview?<p className="dd-capsule-reply-note">In the real reader there is a box here for them to write a reply.</p>:<ReplyBox messageId={m.id} onSent={()=>onReplySent?.()}/>}
   </section>
  </article>)}
  {!rows.length&&<p className="dd-capsule-reader-status">Nothing here yet.</p>}
 </main></Screen>;
}

export function CapsuleReader(){
 const auth=useAuth(),locked=friendModeOn(),nav=useNavigate(),exit=()=>nav('/',{replace:true});
 const[delivered,setDelivered]=useState<string|null|undefined>(undefined),[rows,setRows]=useState<CapsuleMessage[]>([]),[replies,setReplies]=useState<CapsuleReply[]>([]),[error,setError]=useState(false);
 const loadReplies=async()=>{try{setReplies(await capsuleReplies());}catch{}};
 useEffect(()=>{let alive=true;(async()=>{try{const at=await capsuleDelivered();if(!alive)return;setDelivered(at);if(at){setRows(await capsuleRead());await loadReplies();}}catch{if(alive)setError(true);}})();return()=>{alive=false;};},[]);
 if(locked)return <Navigate to="/" replace/>;
 const from=auth.me?personById(otherId(auth.me)).name:'';
 if(delivered===undefined)return <Screen onExit={exit}><main className="dd-capsule-reader"><p role="status" className="dd-capsule-reader-status">Opening...</p></main></Screen>;
 if(error)return <Screen onExit={exit}><main className="dd-capsule-reader"><p role="alert" className="dd-capsule-reader-status">This could not load. Nothing was changed.</p></main></Screen>;
 if(!delivered)return <Screen onExit={exit}><main className="dd-capsule-reader"><p className="dd-capsule-reader-status">Nothing here yet.</p></main></Screen>;
 return <CapsuleView from={from} delivered={delivered} rows={rows} replies={replies} onReplySent={()=>void loadReplies()} onClose={exit}/>;
}
