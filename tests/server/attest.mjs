// Synthetic-chain test of the APK attestation verifier (no real device chain was available).
// Usage: python3 tests/server/attest-gen.py && node --experimental-strip-types tests/server/attest.mjs
import assert from 'node:assert/strict';import fs from 'node:fs';
const {verifyAttestation,GOOGLE_ROOT_SPKI_SHA256,sha256hex,b64}=await import('../../supabase/functions/apk-proof/attest.ts');
const c=JSON.parse(fs.readFileSync('/tmp/att/chains.json','utf8')),D='aa'.repeat(32),P='com.deardiary.privateapp';
const v=(k,ch='nonce-123',pin=[c[k].root],pkg=P,dig=D)=>verifyAttestation(c[k].chain,ch,pin,pkg,dig);
let r=await v('good');assert.equal(r.ok,true,JSON.stringify(r));assert.equal(r.level,1);assert.equal(r.boot,0);assert.equal(Buffer.from(r.publicKey).toString('base64'),c.good.leaf);console.log('PASS genuine chain accepted');
assert.equal((await v('good','other-nonce')).why,'challenge');console.log('PASS wrong/replayed challenge rejected');
assert.equal((await v('good','nonce-123',GOOGLE_ROOT_SPKI_SHA256)).why,'root');console.log('PASS chain not rooted in Google roots rejected');
assert.equal((await v('wrongpkg')).why,'package');console.log('PASS other app rejected');
assert.equal((await v('wrongsig')).why,'signer');console.log('PASS other signing key rejected');
assert.equal((await v('software')).why,'software-only');console.log('PASS software-only key rejected');
assert.equal((await v('failedboot')).why,'boot');console.log('PASS failed boot state rejected');
const bad=[...c.good.chain];const t=b64(bad[0]);t[200]^=1;bad[0]=Buffer.from(t).toString('base64');
assert.equal((await verifyAttestation(bad,'nonce-123',[c.good.root],P,D)).ok,false);console.log('PASS tampered leaf rejected');
assert.equal((await verifyAttestation([c.good.chain[0]],'nonce-123',[c.good.root],P,D)).ok,false);console.log('PASS single cert (a bare WebCrypto key) rejected');
assert.equal((await verifyAttestation([c.good.chain[0],c.otherroot.chain[1],c.otherroot.chain[2]],'nonce-123',[c.good.root],P,D)).ok,false);console.log('PASS spliced chain rejected');
