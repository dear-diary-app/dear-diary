import { useEffect, useState } from 'react';

// "Hide partner identity" is a view-only preference for this device and account:
// it changes nothing for the other person and is never sent to the server.
const key = (uid: string) => `dd_hide_partner_${uid}`;
const EVENT = 'dd-hide-partner';

export function hidePartnerOn(uid: string): boolean {
    try {
        return localStorage.getItem(key(uid)) === 'on';
    } catch {
        return false;
    }
}

export function setHidePartner(uid: string, on: boolean) {
    try {
        localStorage.setItem(key(uid), on ? 'on' : 'off');
    } catch {
        /* storage blocked: the toggle still applies until the app closes */
    }
    window.dispatchEvent(new Event(EVENT));
}

export function useHidePartner(uid: string): boolean {
    const [on, setOn] = useState(() => hidePartnerOn(uid));
    useEffect(() => {
        setOn(hidePartnerOn(uid));
        const sync = () => setOn(hidePartnerOn(uid));
        window.addEventListener(EVENT, sync);
        window.addEventListener('storage', sync);
        return () => {
            window.removeEventListener(EVENT, sync);
            window.removeEventListener('storage', sync);
        };
    }, [uid]);
    return on;
}
