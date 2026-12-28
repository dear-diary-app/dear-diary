import{chromium}from'playwright-core';import assert from'node:assert/strict';import fs from'node:fs';
const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});
const JOY='11111111-1111-4111-8111-111111111111',ARU='22222222-2222-4222-8222-222222222222';
const MP4=fs.readFileSync('/downloads/shots-gif/test.mp4'),PNG=fs.readFileSync('/downloads/shots-gif/test.png');
const GIFID='TestGif01';
const gifJson={id:GIFID,title:'Test GIF',rating:'g',url:'https://giphy.com/gifs/test-1',user:{display_name:'tester'},images:{fixed_width:{mp4:'https://media.giphy.com/media/test/test.mp4',webp:'https://media.giphy.com/media/test/test.webp',url:'https://media.giphy.com/media/test/test.gif',width:'200',height:'200'},fixed_width_still:{url:'https://media.giphy.com/media/test/test.png'}}};
const msgs=[
 {id:'m1',sender_id:JOY,recipient_id:ARU,body:'',sticker:null,gif_id:GIFID,reply_to:null,reactions:null,created_at:'2026-12-27T12:00:00.000Z',seen_at:null,edited_at:null,images:[],scheduled:false,audio:null,song:null,weather:null,effect:null,view_once:false},
 {id:'m2',sender_id:ARU,recipient_id:JOY,body:'',sticker:null,gif_id:GIFID,reply_to:null,reactions:null,created_at:'2026-12-27T12:01:00.000Z',seen_at:null,edited_at:null,images:[],scheduled:false,audio:null,song:null,weather:null,effect:null,view_once:false},
 {id:'m3',sender_id:JOY,recipient_id:ARU,body:'look at this',sticker:null,gif_id:GIFID,reply_to:null,reactions:null,created_at:'2026-12-27T12:02:00.000Z',seen_at:null,edited_at:null,images:[],scheduled:false,audio:null,song:null,weather:null,effect:null,view_once:false},
];
async function boot(p){
 await p.route('**/auth/v1/token**',r=>r.fulfill({json:{access_token:'t',refresh_token:'r',expires_in:36000,token_type:'bearer',user:{id:JOY,aud:'authenticated',email:'s@example.com'}}}));
 await p.route('https://api.giphy.com/**',r=>r.fulfill({json:{data:[gifJson],pagination:{offset:0,count:1,total_count:1}}}));
 await p.route('https://media.giphy.com/**',r=>r.request().url().endsWith('.mp4')?r.fulfill({status:200,contentType:'video/mp4',body:MP4,headers:{'accept-ranges':'bytes'}}):r.fulfill({status:200,contentType:'image/png',body:PNG}));
 await p.route('**/rest/v1/**',r=>{const u=r.request().url();
  if(u.includes('rpc/list_instants'))return r.fulfill({json:[]});
  if(u.includes('rpc/list_instant_archive'))return r.fulfill({json:[]});
  if(u.includes('diary_pin_status'))return r.fulfill({json:{hasPin:true,locked:false}});
  if(u.includes('chat_messages'))return r.fulfill({json:msgs});
  if(u.includes('chat_pins'))return r.fulfill({json:[]});
  if(u.includes('profiles'))return r.fulfill({json:u.includes('select=username')?{username:'joydeep'}:[{id:JOY,username:'joydeep',display_name:'Joydeep'},{id:ARU,username:'aruba',display_name:'Aruba'}]});
  if(u.includes('chat_status'))return r.fulfill({json:[{user_id:JOY,status:'Studying'},{user_id:ARU,status:'Busy'}]});
  return r.fulfill({json:[]});});
 await p.route('**/functions/v1/**',r=>r.fulfill({json:{hasPin:true,locked:false,ok:true}}));
 await p.route('**/realtime/**',r=>r.abort());
 await p.goto('http://127.0.0.1:5199/dear-diary/');
 await p.getByLabel('Email',{exact:true}).fill('s@example.com');
 await p.getByLabel('Password',{exact:true}).fill('x');
 await p.getByRole('button',{name:'Sign in',exact:true}).click();
 await p.getByRole('group',{name:'PIN keypad',exact:true}).waitFor();
 await p.keyboard.type('1234');
 await p.locator('.dd-home-diary-link').first().waitFor();
}
const p=await b.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'no-preference'});
const errors=[];p.on('pageerror',e=>errors.push(e.message));
await boot(p);
await p.evaluate(()=>{location.hash='/chat/aruba';});
await p.locator('.dd-chat-head').waitFor();
await p.waitForTimeout(1200);
const vids=p.locator('.dd-chat-gif video');
const n=await vids.count();
console.log('gif videos in chat:',n);
assert.equal(n,3,'every sent GIF renders as a playable clip');
const state=async i=>p.evaluate(i=>{const v=document.querySelectorAll('.dd-chat-gif video')[i];return{paused:v.paused,t:Number(v.currentTime.toFixed(2)),d:Number((v.duration||0).toFixed(2)),ends:window.__ends||0,box:Math.round(v.getBoundingClientRect().width)};},i);
for(let i=0;i<n;i++){const s=await state(i);console.log('initial',i,JSON.stringify(s));assert.equal(s.paused,true,'starts stopped');assert.ok(s.t<0.2,'first frame, not mid-play');}
const credits=await p.locator('.dd-chat-gif .dd-gif-credit, .dd-chat-gif a[href*="giphy.com"]').count();
assert.equal(credits,0,'no attribution under a sent GIF');
await p.screenshot({path:'/downloads/shots-gif/1-stopped.png'});
// count natural ends so we can prove three full loops
await p.evaluate(()=>{window.__ends=0;document.querySelector('.dd-chat-gif video').addEventListener('ended',()=>{window.__ends++;});});
await vids.first().click();
await p.waitForTimeout(1200);
let s=await state(0);console.log('after tap 1.2s',JSON.stringify(s));
assert.equal(s.paused,false,'tap starts playback');
assert.equal(s.ends,0,'still inside the first loop');
await p.screenshot({path:'/downloads/shots-gif/2-playing.png'});
await p.waitForTimeout(4400); // 5.6s in: past any five-second cap, still inside loop three
s=await state(0);console.log('at 5.6s',JSON.stringify(s));
assert.equal(s.paused,false,'no five second cap: still playing at 5.6s');
assert.equal(s.ends,2,'two loops finished by 5.6s');
await p.waitForTimeout(1600);
s=await state(0);console.log('after three loops',JSON.stringify(s));
assert.equal(s.paused,true,'stops by itself after three loops');
assert.equal(s.ends,3,'exactly three full loops');
assert.ok(s.d&&Math.abs(s.t-s.d)<0.3,'holds the last frame');
assert.ok(s.box>50,'the GIF is still on screen');
await p.screenshot({path:'/downloads/shots-gif/3-last-frame.png'});
// tap replays another three loops
await vids.first().click();
await p.waitForTimeout(600);
s=await state(0);console.log('replay 0.6s',JSON.stringify(s));
assert.equal(s.paused,false,'tap replays');
assert.ok(s.t<1.2,'replay starts from the beginning');
await p.screenshot({path:'/downloads/shots-gif/4-replay.png'});
await p.waitForTimeout(6600);
s=await state(0);console.log('replay done',JSON.stringify(s));
assert.equal(s.paused,true,'replay stops after three loops too');
assert.equal(s.ends,6,'three more full loops');
// reopening the chat starts stopped
await p.reload();
await p.getByRole('group',{name:'PIN keypad',exact:true}).waitFor({timeout:15000}).catch(()=>{});
if(await p.getByRole('group',{name:'PIN keypad',exact:true}).count())await p.keyboard.type('1234');
await p.evaluate(()=>{location.hash='/chat/aruba';});
await p.locator('.dd-chat-head').waitFor();
await p.waitForTimeout(1500);
for(let i=0;i<await p.locator('.dd-chat-gif video').count();i++){const r=await state(i);console.log('reopened',i,JSON.stringify(r));assert.equal(r.paused,true,'reopened chat does not auto-play');assert.ok(r.t<0.2,'reopened chat shows the first frame');}
await p.screenshot({path:'/downloads/shots-gif/5-reopened.png'});
console.log('errors:',errors.length?errors:'none');
await b.close();
console.log('PASS gif three loops');
