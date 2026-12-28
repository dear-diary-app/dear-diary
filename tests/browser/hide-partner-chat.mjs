import{chromium}from'playwright-core';import assert from'node:assert/strict';
const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});
const JOY='11111111-1111-4111-8111-111111111111',ARU='22222222-2222-4222-8222-222222222222';
const KEY='dd_hide_partner_'+JOY;
const song={user_id:ARU,song:{id:1440857781,name:'Ivy',artist:'Frank Ocean',art:'https://is1-ssl.mzstatic.com/image/thumb/Music/ivy/200x200bb.jpg',url:'https://music.apple.com/us/album/ivy/1440857781?i=1440857797',previewUrl:'https://audio-ssl.itunes.apple.com/ivy.m4a'},expires_at:'2030-01-01T00:00:00.000Z'};
const msgs=[
 {id:'m1',sender_id:ARU,recipient_id:JOY,body:'hey you',sticker:null,gif_id:null,reply_to:null,reactions:null,created_at:'2026-12-27T12:00:00.000Z',seen_at:null,edited_at:null,images:[],scheduled:false,audio:null,song:null,weather:null,effect:null,view_once:false},
 {id:'m2',sender_id:JOY,recipient_id:ARU,body:'hello',sticker:null,gif_id:null,reply_to:null,reactions:null,created_at:'2026-12-27T12:01:00.000Z',seen_at:null,edited_at:null,images:[],scheduled:false,audio:null,song:null,weather:null,effect:null,view_once:false},
];
async function boot(p){
 await p.addInitScript(k=>{try{localStorage.setItem(k,'on');}catch{}},KEY);
 await p.route('**/auth/v1/token**',r=>r.fulfill({json:{access_token:'t',refresh_token:'r',expires_in:36000,token_type:'bearer',user:{id:JOY,aud:'authenticated',email:'s@example.com'}}}));
 await p.route('**/rest/v1/**',r=>{const u=r.request().url();
  if(u.includes('rpc/list_instants'))return r.fulfill({json:[]});
  if(u.includes('rpc/list_instant_archive'))return r.fulfill({json:[]});
  if(u.includes('diary_pin_status'))return r.fulfill({json:{hasPin:true,locked:false}});
  if(u.includes('inbox_song_reactions'))return r.fulfill({json:[]});
  if(u.includes('inbox_songs'))return r.fulfill({json:[song]});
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
const p=await b.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
const errors=[];p.on('pageerror',e=>errors.push(e.message));
await boot(p);

// 1. chat page: the status + song strip
await p.evaluate(()=>{location.hash='/chat';});
await p.locator('.dd-dm-strip').waitFor();
await p.waitForTimeout(1500);
const stripText=await p.locator('.dd-dm-strip').innerText();
const stripNeutral=await p.locator('.dd-dm-strip .dd-avatar-neutral').count();
console.log('songs/status strip text:',JSON.stringify(stripText.replace(/\n/g,' | ')));
console.log('neutral circles in strip:',stripNeutral);
assert.ok(!/aruba/i.test(stripText),'partner name is hidden in the songs area');
assert.ok(stripNeutral>=1,'partner photo is a plain circle in the songs area');
const inboxBody=await p.locator('body').innerText();
assert.ok(!/aruba/i.test(inboxBody),'no partner name anywhere on the chat page');
await p.getByRole('button',{name:'Show both statuses'}).click();
await p.waitForTimeout(400);
const menuText=await p.locator('.dd-dm-status-menu').innerText();
console.log('status menu:',JSON.stringify(menuText.replace(/\n/g,' | ')));
assert.ok(!/aruba/i.test(menuText),'status menu hides the name');
assert.ok(/user/i.test(menuText),'status menu says User');
await p.screenshot({path:'/downloads/shots-gif/privacy-inbox.png'});

// 2. the thread: composer, message labels
await p.evaluate(()=>{location.hash='/chat/aruba';});
await p.locator('.dd-chat-head').waitFor();
await p.waitForTimeout(900);
const composer=await p.locator('textarea').first().getAttribute('aria-label');
const rowLabels=await p.locator('.dd-chat-row[data-id] [role="button"]').evaluateAll(els=>els.map(e=>e.getAttribute('aria-label')));
console.log('composer label:',composer,'| row labels:',rowLabels);
assert.equal(composer,'Message User','composer hides the name');
assert.ok(rowLabels.some(l=>l&&l.startsWith('Their message')),'her messages are labelled Their message');
assert.ok(!rowLabels.some(l=>l&&/aruba/i.test(l)),'no row label carries her name');
await p.screenshot({path:'/downloads/shots-gif/privacy-thread.png'});

// 3. contact info page opened from the chat header
await p.evaluate(()=>{location.hash='/chat/profile';});
await p.locator('.dd-profile-person').waitFor();
await p.waitForTimeout(900);
const profName=await p.locator('.dd-profile-person h2').innerText();
const profNeutral=await p.locator('.dd-profile-person .dd-avatar-neutral').count();
const profLabel=await p.locator('main.dd-chat-profile').getAttribute('aria-label');
const profBody=await p.locator('.dd-profile-person').innerText();
console.log('profile name:',profName,'| neutral:',profNeutral,'| aria:',profLabel,'| text:',JSON.stringify(profBody.replace(/\n/g,' | ')));
assert.equal(profName,'User','contact info shows User');
assert.equal(profNeutral,1,'contact info photo is a plain circle');
assert.equal(profLabel,'Contact info','contact info label does not carry her name');
assert.ok(!/aruba/i.test(profBody),'no partner name on contact info');
await p.screenshot({path:'/downloads/shots-gif/privacy-profile.png'});

// 4. turning privacy off brings the real name back
await p.evaluate(k=>{localStorage.setItem(k,'off');window.dispatchEvent(new Event('dd-hide-partner'));},KEY);
await p.evaluate(()=>{location.hash='/chat';});
await p.locator('.dd-dm-strip').waitFor();
await p.waitForTimeout(1200);
const stripOff=await p.locator('.dd-dm-strip').innerText();
console.log('strip with privacy off:',JSON.stringify(stripOff.replace(/\n/g,' | ')));
assert.ok(/aruba/i.test(stripOff),'turning it off restores the name');
console.log('errors:',errors.length?errors:'none');
await b.close();
console.log('PASS privacy covers status and song area');
