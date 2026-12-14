// Device-only drafts for the chat composer and the diary writing page.
// These live in this browser's localStorage and never go to the server: no table,
// no column, no request. Keys carry the owner's id so another account on the same
// device can never read them.
const PREFIX = 'dd_draft_';
const LIMIT = 20000;

export const chatDraftKey = (uid: string, partner: string) => `${PREFIX}chat_${uid}_${partner}`;
export const diaryDraftKey = (uid: string, date: string) => `${PREFIX}diary_${uid}_${date}`;

export function readDraft(key: string): string {
    try {
        return localStorage.getItem(key) ?? '';
    } catch {
        return '';
    }
}

export function writeDraft(key: string, text: string) {
    try {
        if (!text.trim()) localStorage.removeItem(key);
        else localStorage.setItem(key, text.slice(0, LIMIT));
    } catch {
        /* private mode, quota or storage disabled: the app keeps working without a draft */
    }
}

export function clearDraft(key: string) {
    try {
        localStorage.removeItem(key);
    } catch {
        /* nothing to do */
    }
}

export function clearDraftsFor(uid: string) {
    try {
        const mine = [`${PREFIX}chat_${uid}_`, `${PREFIX}diary_${uid}_`];
        for (let i = localStorage.length - 1; i >= 0; i--) {
            const key = localStorage.key(i);
            if (key && mine.some(prefix => key.startsWith(prefix))) localStorage.removeItem(key);
        }
    } catch {
        /* nothing to do */
    }
}
