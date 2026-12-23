import React, { useState } from 'react';
import { useAuth } from './store';
import { ChevronRight } from './icons';
import { Toggle } from './ui';
import { shareTypingEnabled, saveShareTyping } from './typingPreference';
import { hidePartnerOn, setHidePartner } from './hidePartner';
export function PrivacySettings() {
    const uid = useAuth().session!.user.id;
    const [sharingTyping, setSharingTyping] = useState(() => shareTypingEnabled(uid));
    const [hidePartner, setHidePartnerState] = useState(() => hidePartnerOn(uid));
    const [message, setMessage] = useState('');
    return <section className="dd-card" aria-labelledby="privacy-heading">
        <details className="dd-settings-fold">
        <summary><span className="dd-settings-fold-label"><h2 id="privacy-heading" className="dd-card-title">Privacy on this device</h2><span className="dd-settings-fold-note">Typing activity</span></span><ChevronRight size={20} /></summary>
        <div className="dd-settings-fold-content">
        <Toggle label="Share typing activity" hint="Let your partner see typing dots while you write in chat. No draft text is sent." on={sharingTyping} onChange={v => {try {saveShareTyping(uid,v);setSharingTyping(v);setMessage('Saved for your account on this device.');}catch{setMessage('Could not save on this device. Your previous choice remains.');}}}/>
        <p className="dd-card-note">On by default. Typing signals are temporary, stop when you leave or pause, and are not stored. This choice applies only to this account on this device.</p>
        <Toggle label="Hide partner identity" hint="Show your partner as a plain circle called Partner in chat and on the status page. Messages and notifications are untouched." on={hidePartner} onChange={v => { setHidePartner(uid, v); setHidePartnerState(v); }} />
        <p className="dd-card-note">A screen-only view for this device. It changes nothing for your partner and is never sent to the server. Turn it off to see their photo and name again.</p>
        {message && <p className="dd-card-note" role="status">{message}</p>}
        </div></details>
    </section>;
}
