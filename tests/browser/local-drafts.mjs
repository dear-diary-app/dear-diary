import{chromium}from'playwright-core';import assert from'node:assert/strict';
const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});
const JOY='11111111-1111-4111-8111-111111111111',ARU='22222222-2222-4222-8222-222222222222';
const ago=(ms)=>new Date(Date.now()-ms).toISOString();
async function openApp(p,uid){
 await p.route('**/auth/v1/token**',r=>r.fulfill({json:{access_token:'synthetic-token',refresh_token:'synthetic-refresh',expires_in:36000,token_type:'bearer',user:{id:uid,aud:'authenticated',email:'synthetic@example.com'}}}));
 await p.route('**/rest/v1/**',r=>{
  const u=r.request().url();
  if(u.includes('rpc/list_instants'))return r.fulfill({json:[]});
  if(u.includes('rpc/list_instant_archive'))return r.fulfill({json:[]});
  return r.fulfill({json:u.includes('diary_pin_status')?{hasPin:true,locked:false}:u.includes('profiles')?u.includes('select=username')?{username:'joydeep'}:[{id:JOY,username:'joydeep',display_name:'Joydeep'},{id:ARU,username:'aruba',display_name:'Aruba'}]:[]});
 });
 await p.route('**/functions/v1/**',r=>r.fulfill({json:{hasPin:true,locked:false,ok:true}}));
 await p.route('**/realtime/**',r=>r.abort());
 await p.goto((process.env.TEST_ORIGIN||'http://127.0.0.1:5199')+'/dear-diary/');
 await p.getByLabel('Email',{exact:true}).fill('synthetic@example.com');
 await p.getByLabel('Password',{exact:true}).fill('synthetic-only');
 await p.getByRole('button',{name:'Sign in',exact:true}).click();
 await p.getByRole('group',{name:'PIN keypad',exact:true}).waitFor();
 await p.keyboard.type('1234');
 await p.locator('.dd-home-diary-link').first().waitFor();
}
const drafts=(p)=>p.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('dd_draft_')).map(k=>[k,localStorage.getItem(k)]));
const p=await b.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
const errors=[];p.on('pageerror',e=>errors.push(e.message));
await openApp(p,JOY);

// Chat composer
await p.evaluate(()=>{location.hash='/chat/aruba';});
const box=p.getByLabel(/^Message /);
await box.waitFor();
await box.fill('Half a message I did not send');
await p.waitForTimeout(400);
const afterType=await drafts(p);
console.log('chat draft after typing:',JSON.stringify(afterType));
assert.equal(afterType.length,1,'one chat draft stored on the device');
assert.equal(afterType[0][1],'Half a message I did not send');
await p.screenshot({path:'/downloads/shots-draft/chat-typed.png'});

await p.reload();
await p.getByRole('group',{name:'PIN keypad',exact:true}).waitFor({timeout:15000}).catch(()=>{});
if(await p.getByRole('group',{name:'PIN keypad',exact:true}).count())await p.keyboard.type('1234');
await p.evaluate(()=>{location.hash='/chat/aruba';});
const box2=p.getByLabel(/^Message /);
await box2.waitFor();
const restored=await box2.inputValue();
console.log('chat draft after reload:',JSON.stringify(restored));
assert.equal(restored,'Half a message I did not send','draft restored into the composer after reload');
await p.screenshot({path:'/downloads/shots-draft/chat-restored.png'});

const send=p.getByRole('button',{name:/Send/}).first();
await send.click();
await p.waitForTimeout(600);
const afterSend=await drafts(p);
console.log('drafts after send:',JSON.stringify(afterSend));
assert.equal(afterSend.length,0,'draft cleared once the message is sent');
await p.screenshot({path:'/downloads/shots-draft/chat-sent.png'});

// Diary writing page
await p.evaluate(()=>{location.hash='/write/joydeep';});
const editor=p.locator('textarea.dd-page-input').first();
await editor.waitFor({timeout:15000});
await editor.click();
await editor.type('Today the rain started just after the evening chai');
await p.waitForTimeout(400);
const diaryDraft=await drafts(p);
console.log('diary draft after typing:',JSON.stringify(diaryDraft));
assert.ok(diaryDraft.some(([k,v])=>k.startsWith('dd_draft_')&&v.includes('rain started')),'diary draft stored on the device (existing store mechanism)');
await p.screenshot({path:'/downloads/shots-draft/diary-typed.png'});

await p.reload();
await p.getByRole('group',{name:'PIN keypad',exact:true}).waitFor({timeout:15000}).catch(()=>{});
if(await p.getByRole('group',{name:'PIN keypad',exact:true}).count())await p.keyboard.type('1234');
await p.evaluate(()=>{location.hash='/write/joydeep';});
const editor2=p.locator('textarea.dd-page-input').first();
await editor2.waitFor({timeout:15000});
const diaryText=await editor2.inputValue();
console.log('diary text after reload:',JSON.stringify(diaryText));
assert.ok(diaryText.includes('rain started'),'half-written entry back in the editor after reload');
await p.screenshot({path:'/downloads/shots-draft/diary-restored.png'});
console.log('page errors:',errors.length?errors:'none');
await b.close();
console.log('PASS local drafts');
