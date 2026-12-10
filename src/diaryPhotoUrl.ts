import { supabase } from './lib/supabase';

// Signed URLs live 3600 s. Reuse one for 50 min so a refresh does not hand the phone a "new" photo to download again.
// Memory only, scoped to the signed-in user, emptied on logout or account change.
const TTL = 50 * 60000;
const cache = new Map<string, { url: string; exp: number }>();
let owner: string | undefined;

export function scopeDiaryPhotoUrls(uid: string | undefined) {
    if (uid !== owner) { cache.clear(); owner = uid; }
}

export function clearDiaryPhotoUrls() { cache.clear(); owner = undefined; }

export async function diaryPhotoUrl(path: string): Promise<string | null> {
    const hit = cache.get(path);
    if (hit && hit.exp > Date.now()) return hit.url;
    const { data } = await supabase.storage.from('diary-photos').createSignedUrl(path, 3600);
    if (!data?.signedUrl) return null;
    cache.set(path, { url: data.signedUrl, exp: Date.now() + TTL });
    return data.signedUrl;
}

export function primeDiaryPhotoUrl(path: string, url: string) { cache.set(path, { url, exp: Date.now() + TTL }); }
