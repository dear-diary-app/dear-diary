import React,{useEffect}from'react';
import{XIcon}from'./icons';
// Shared full-screen image shell: blurred, color-glow backdrop made from the image itself, clean close button, Escape closes.
// Swipe-down close is wired by the caller through ZoomPhoto's onSwipeDown.
export function Lightbox({bg,label,counter,onClose,children,footer,escape=true}:{bg?:string|null;label:string;counter?:string;onClose:()=>void;children:React.ReactNode;footer?:React.ReactNode;escape?:boolean}){
 useEffect(()=>{if(!escape)return;const key=(e:KeyboardEvent)=>{if(e.key==='Escape')onClose();};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);},[onClose,escape]);
 return <div className="dd-lb" role="dialog" aria-modal="true" aria-label={label}>
  {bg&&<div className="dd-lb-bg" aria-hidden="true" style={{backgroundImage:`url("${bg}")`}}/>}
  <div className="dd-lb-shade" aria-hidden="true"/>
  <header className="dd-lb-top"><button type="button" className="dd-lb-close" autoFocus aria-label="Close photo" onClick={onClose}><XIcon size={22}/></button>{counter&&<span aria-live="polite">{counter}</span>}</header>
  <div className="dd-lb-stage">{children}</div>
  {footer&&<footer className="dd-lb-foot">{footer}</footer>}
 </div>;
}
