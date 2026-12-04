// Android hardware key attestation check. Pure WebCrypto, no Deno APIs, so it can be tested in Node.
// A key is accepted only when its certificate chain ends in a pinned Google attestation root and the
// leaf says it was created in secure hardware for THIS app (package + release signing certificate)
// in answer to OUR fresh challenge.
export const APP_PACKAGE = 'com.deardiary.privateapp';
export const APP_CERT_SHA256 = '38e9be891a887b0c85621bf3a5607db3fe6ae26e6a9952074765b5d23d58bb17';
// SHA-256 of the SubjectPublicKeyInfo of Google's published attestation roots (android.googleapis.com/attestation/root).
export const GOOGLE_ROOT_SPKI_SHA256 = [
  'feb2ea7551ee316ed4bb443c8293b884dbfdea40b603ee3e4f4a897e4580fbae',
  '3ee44512a1af2beb39c889490c60ea3f82e43f5d5a5532f5ab9419f676cd07ec',
];
type Tlv = { tag: number; cls: number; constructed: boolean; start: number; end: number; whole: number };
function tlv(b: Uint8Array, off: number): Tlv {
  const whole = off;
  const first = b[off++];
  if (first === undefined) throw Error('der');
  let tag = first & 0x1f;
  if (tag === 0x1f) { tag = 0; let x; do { x = b[off++]; if (x === undefined) throw Error('der'); tag = tag * 128 + (x & 0x7f); } while (x & 0x80); }
  let len = b[off++];
  if (len === undefined) throw Error('der');
  if (len & 0x80) { const n = len & 0x7f; if (n < 1 || n > 4) throw Error('der'); len = 0; for (let i = 0; i < n; i++) { const x = b[off++]; if (x === undefined) throw Error('der'); len = len * 256 + x; } }
  if (off + len > b.length) throw Error('der');
  return { tag, cls: first >> 6, constructed: !!(first & 0x20), start: off, end: off + len, whole };
}
function kids(b: Uint8Array, t: Tlv): Tlv[] { const out: Tlv[] = []; let p = t.start; while (p < t.end) { const k = tlv(b, p); out.push(k); p = k.end; } return out; }
const slice = (b: Uint8Array, t: Tlv) => b.slice(t.start, t.end);
const whole = (b: Uint8Array, t: Tlv) => b.slice(t.whole, t.end);
function oid(b: Uint8Array, t: Tlv) { const v = slice(b, t); const parts = [Math.floor(v[0] / 40), v[0] % 40]; let n = 0; for (let i = 1; i < v.length; i++) { n = n * 128 + (v[i] & 0x7f); if (!(v[i] & 0x80)) { parts.push(n); n = 0; } } return parts.join('.'); }
const int = (b: Uint8Array, t: Tlv) => { let n = 0; for (const x of slice(b, t)) n = n * 256 + x; return n; };
const hex = (u: Uint8Array) => [...u].map(x => x.toString(16).padStart(2, '0')).join('');
export const sha256hex = async (u: Uint8Array) => hex(new Uint8Array(await crypto.subtle.digest('SHA-256', u)));
export const b64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const eq = (a: Uint8Array, c: Uint8Array) => a.length === c.length && a.every((x, i) => x === c[i]);

type Cert = { tbs: Uint8Array; sigOid: string; sig: Uint8Array; spki: Uint8Array; ext: Map<string, Uint8Array> };
function parseCert(der: Uint8Array): Cert {
  const c = tlv(der, 0); const [tbsT, algT, sigT] = kids(der, c);
  const t = kids(der, tbsT); let i = 0; if (t[0].cls === 2 && t[0].tag === 0) i++;
  const spkiT = t[i + 5]; const extWrap = t.find(x => x.cls === 2 && x.tag === 3);
  const ext = new Map<string, Uint8Array>();
  if (extWrap) for (const e of kids(der, kids(der, extWrap)[0])) { const p = kids(der, e); const v = p[p.length - 1]; ext.set(oid(der, p[0]), slice(der, v)); }
  const sigBytes = slice(der, sigT);
  return { tbs: whole(der, tbsT), sigOid: oid(der, kids(der, algT)[0]), sig: sigBytes.slice(1), spki: whole(der, spkiT), ext };
}
function ecRaw(sig: Uint8Array, size: number) {
  const s = tlv(sig, 0); const [r, q] = kids(sig, s); const out = new Uint8Array(size * 2);
  const put = (t: Tlv, at: number) => { let v = slice(sig, t); while (v.length > size && v[0] === 0) v = v.slice(1); if (v.length > size) throw Error('sig'); out.set(v, at + size - v.length); };
  put(r, 0); put(q, size); return out;
}
async function verifySig(c: Cert, issuerSpki: Uint8Array) {
  const hashes: Record<string, string> = { '1.2.840.113549.1.1.11': 'SHA-256', '1.2.840.113549.1.1.12': 'SHA-384', '1.2.840.113549.1.1.13': 'SHA-512', '1.2.840.10045.4.3.2': 'SHA-256', '1.2.840.10045.4.3.3': 'SHA-384', '1.2.840.10045.4.3.4': 'SHA-512' };
  const hash = hashes[c.sigOid]; if (!hash) return false;
  if (c.sigOid.startsWith('1.2.840.113549')) {
    const key = await crypto.subtle.importKey('spki', issuerSpki, { name: 'RSASSA-PKCS1-v1_5', hash }, false, ['verify']);
    return crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, c.sig, c.tbs);
  }
  const sp = tlv(issuerSpki, 0); const algo = kids(issuerSpki, kids(issuerSpki, sp)[0]); const curveOid = oid(issuerSpki, algo[1]);
  const curve = curveOid === '1.2.840.10045.3.1.7' ? 'P-256' : curveOid === '1.3.132.0.34' ? 'P-384' : '';
  if (!curve) return false;
  const key = await crypto.subtle.importKey('spki', issuerSpki, { name: 'ECDSA', namedCurve: curve }, false, ['verify']);
  return crypto.subtle.verify({ name: 'ECDSA', hash }, key, ecRaw(c.sig, curve === 'P-256' ? 32 : 48), c.tbs);
}
function authList(b: Uint8Array, t: Tlv) {
  const out = new Map<number, Tlv>(); for (const k of kids(b, t)) if (k.cls === 2) out.set(k.tag, k); return out;
}
export type Attested = { ok: true; level: number; boot: number | null; publicKey: Uint8Array } | { ok: false; why: string };
export async function verifyAttestation(chainB64: string[], expectedChallenge: string, pinned = GOOGLE_ROOT_SPKI_SHA256, pkg = APP_PACKAGE, certDigest = APP_CERT_SHA256): Promise<Attested> {
  try {
    if (!Array.isArray(chainB64) || chainB64.length < 2 || chainB64.length > 8) return { ok: false, why: 'chain' };
    const ders = chainB64.map(x => { if (typeof x !== 'string' || x.length > 8000) throw Error('chain'); return b64(x); });
    const certs = ders.map(parseCert);
    for (let i = 0; i < certs.length - 1; i++) if (!await verifySig(certs[i], certs[i + 1].spki)) return { ok: false, why: 'signature' };
    const root = certs[certs.length - 1];
    if (!await verifySig(root, root.spki)) return { ok: false, why: 'root-signature' };
    if (!pinned.includes(await sha256hex(root.spki))) return { ok: false, why: 'root' };
    const leaf = certs[0]; const raw = leaf.ext.get('1.3.6.1.4.1.11129.2.1.17'); if (!raw) return { ok: false, why: 'no-attestation' };
    const kd = tlv(raw, 0); const f = kids(raw, kd);
    const attLevel = int(raw, f[1]); const challenge = slice(raw, f[4]);
    if (attLevel < 1) return { ok: false, why: 'software-only' };
    if (!eq(challenge, new TextEncoder().encode(expectedChallenge))) return { ok: false, why: 'challenge' };
    const lists = [authList(raw, f[6]), authList(raw, f[7])];
    const appId = lists.map(l => l.get(709)).find(Boolean); if (!appId) return { ok: false, why: 'app-id' };
    const inner = kids(raw, appId)[0]; const idSeq = tlv(raw, inner.start); const [pkgSet, digSet] = kids(raw, idSeq);
    const pkgs = kids(raw, pkgSet).map(p => new TextDecoder().decode(slice(raw, kids(raw, p)[0])));
    const digs = kids(raw, digSet).map(d => hex(slice(raw, d)));
    if (!pkgs.includes(pkg) || pkgs.length !== 1) return { ok: false, why: 'package' };
    if (!digs.includes(certDigest) || digs.length !== 1) return { ok: false, why: 'signer' };
    let boot: number | null = null; const rot = lists.map(l => l.get(704)).find(Boolean);
    if (rot) { const rk = kids(raw, kids(raw, rot)[0]); const e = rk.find(x => x.tag === 10); if (e) boot = int(raw, e); }
    if (boot === 3) return { ok: false, why: 'boot' };
    return { ok: true, level: attLevel, boot, publicKey: leaf.spki };
  } catch { return { ok: false, why: 'parse' }; }
}
