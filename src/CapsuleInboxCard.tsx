import React,{useEffect,useState}from'react';
import{Link}from'react-router-dom';
import{useAuth}from'./store';
import{personById,otherId}from'./model';
import{Clock}from'./icons';
import{capsuleDelivered}from'./capsule';

// Visible only after a delivered capsule exists; nothing renders before that moment.
export function CapsuleInboxCard(){const auth=useAuth(),[at,setAt]=useState<string|null>(null);
 useEffect(()=>{let alive=true;capsuleDelivered().then(v=>{if(alive)setAt(v);}).catch(()=>{});return()=>{alive=false;};},[]);
 if(!at||!auth.me)return null;
 return <Link className="dd-capsule-inbox-card" to="/capsule"><Clock size={22}/><span><strong>A time capsule from {personById(otherId(auth.me)).name}</strong><small>Arrived {new Date(at).toLocaleDateString('en-IN',{day:'numeric',month:'long',year:'numeric'})} · Tap to open</small></span></Link>;
}
