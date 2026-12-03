import React,{useEffect,useRef,useState}from'react';
import{Toggle}from'./ui';
import{ChevronRight}from'./icons';
import{useAuth,verifyPin}from'./store';
import type{PersonId}from'./model';

/** Android app only: the native fingerprint / phone screen lock gate. Changing it needs the diary PIN. */
export const gateToggleAvailable=()=>!!window.DearDiaryAndroid&&(window as any).ddNativeGateToggle===true;
export const gateOn=()=>(window as any).ddNativeGateOn===true;
export function setNativeGate(on:boolean){return new Promise<void>((resolve,reject)=>{const timer=setTimeout(()=>{window.removeEventListener('dd-native-gate',receive);reject(Error('timeout'));},8000);const receive=(e:Event)=>{const d=(e as CustomEvent).detail;clearTimeout(timer);window.removeEventListener('dd-native-gate',receive);if(d?.error)reject(Error(d.error));else{(window as any).ddNativeGateOn=!!d?.on;resolve();}};window.addEventListener('dd-native-gate',receive);window.DearDiaryAndroid?.postMessage(JSON.stringify({op:'gate-set',on}));});}

function PinPrompt({person,turnOn,onCancel,onVerified}:{person:PersonId;turnOn:boolean;onCancel:()=>void;onVerified:()=>Promise<void>}){
 const dialog=useRef<HTMLDialogElement>(null),alive=useRef(true),submitting=useRef(false);const[pin,setPin]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{alive.current=true;dialog.current?.showModal();return()=>{alive.current=false;dialog.current?.close();};},[]);
 const submit=async(e:React.FormEvent)=>{e.preventDefault();if(submitting.current||!/^\d{4}$/.test(pin))return;submitting.current=true;setBusy(true);setError('');try{const result=await verifyPin(pin,'verify',person);if(!alive.current)return;if(result.ok){try{await onVerified();}catch(x){if(alive.current){setPin('');setError((x as Error).message==='no-screen-lock'?'Set a phone screen lock first. The setting has not changed.':'Could not change it. The setting has not changed.');}}return;}setPin('');setError(result.error==='locked'?'Too many tries. PIN locked for 15 minutes.':result.error==='wrong'?'Incorrect PIN. Try again.':result.noPin?'No diary PIN found. Set your diary PIN first.':'Could not verify your PIN. The setting has not changed.');}catch{if(alive.current){setPin('');setError('Connection interrupted. The setting has not changed.');}}finally{if(alive.current){submitting.current=false;setBusy(false);}}};
 return <dialog ref={dialog} className="dd-voice-pin-dialog" aria-labelledby="dd-fp-pin-title" onCancel={e=>{e.preventDefault();onCancel();}}><form onSubmit={submit}><h2 id="dd-fp-pin-title">Turn fingerprint unlock {turnOn?'on':'off'}?</h2><p>Enter your existing 4-digit diary PIN to confirm. This does not change your PIN.</p><label htmlFor="dd-fp-pin">Diary PIN</label><input id="dd-fp-pin" type="password" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} autoComplete="off" autoFocus value={pin} disabled={busy} onChange={e=>{setPin(e.target.value.replace(/[^0-9]/g,'').slice(0,4));setError('');}}/>{error&&<p role="alert">{error}</p>}<div><button type="button" className="dd-btn dd-btn-ghost" onClick={onCancel}>Cancel</button><button type="submit" className="dd-btn" disabled={busy||pin.length!==4}>{busy?'Checking...':'Confirm'}</button></div></form></dialog>;
}

export function FingerprintSettings(){
 const auth=useAuth(),[on,setOn]=useState(gateOn),[ask,setAsk]=useState<boolean|null>(null);
 useEffect(()=>{const sync=()=>setOn(gateOn());window.addEventListener('dd-native-capabilities',sync);return()=>window.removeEventListener('dd-native-capabilities',sync);},[]);
 if(!gateToggleAvailable()||!auth.me)return null;
 return <section className="dd-card" data-dd-private-settings><details className="dd-settings-fold"><summary><span className="dd-settings-fold-label"><h2 className="dd-card-title">Fingerprint unlock</h2><span className="dd-settings-fold-note">{on?'On':'Off'}</span></span><ChevronRight size={20}/></summary><div className="dd-settings-fold-content"><Toggle label="Fingerprint unlock" hint="When this is off, the app opens with your diary PIN only. Your diary PIN is needed to turn this on or off." on={on} onChange={v=>setAsk(v)}/><p className="dd-card-note">This uses your phone's fingerprint or screen lock when the app opens. Dear Diary never receives biometric data.</p></div></details>{ask!==null&&<PinPrompt person={auth.me} turnOn={ask} onCancel={()=>setAsk(null)} onVerified={async()=>{await setNativeGate(ask);setOn(ask);setAsk(null);}}/>}</section>;
}

/** One-time: his install starts with fingerprint unlock off (his request). Aruba's app is never touched. */
export function useFingerprintDefaultOff(){
 const auth=useAuth();
 useEffect(()=>{if(auth.me!=='joydeep'||!gateToggleAvailable()||!gateOn())return;const k='dd_fp_default_off_v1';try{if(localStorage.getItem(k))return;}catch{return;}let alive=true;setNativeGate(false).then(()=>{try{localStorage.setItem(k,'1');}catch{}}).catch(()=>{});return()=>{alive=false;void alive;};},[auth.me]);
}
