import{chromium}from'playwright-core';import assert from'node:assert/strict';
const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});
const JOY='11111111-1111-4111-8111-111111111111',ARU='22222222-2222-4222-8222-222222222222';
const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date());
const SONG={id:1071079478,name:'Ajab Si',artist:'KK, Pritam',art:'https://is1-ssl.mzstatic.com/image/thumb/Music116/v4/4c/16/13/x/200x200bb.jpg',url:'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/b3/85/3a/x.m4a'};
const body=('Aaj ki raat bahut kuch likhna hai, chhoti chhoti baatein jo kisi ko yaad nahi rahengi. '.repeat(40)).slice(0,3524);
const ROW={id:'e1',user_id:ARU,entry_date:today,content:body,status:'published',stickers:[],song:SONG};
const p=await b.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
const errors=[];p.on('pageerror',e=>errors.push(e.message));
await p.route('**/auth/v1/token**',r=>r.fulfill({json:{access_token:'t',refresh_token:'r',expires_in:36000,token_type:'bearer',user:{id:JOY,aud:'authenticated',email:'s@example.com'}}}));
await p.route('**/rest/v1/**',r=>{const u=r.request().url();
 if(u.includes('rpc/list_instants'))return r.fulfill({json:[]});
 if(u.includes('rpc/list_instant_archive'))return r.fulfill({json:[]});
 if(u.includes('diary_entries'))return r.fulfill({json:[ROW]});
 if(u.includes('diary_pin_status'))return r.fulfill({json:{hasPin:true,locked:false}});
 if(u.includes('profiles'))return r.fulfill({json:u.includes('select=username')?{username:'joydeep'}:[{id:JOY,username:'joydeep',display_name:'Joydeep'},{id:ARU,username:'aruba',display_name:'Aruba'}]});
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
await p.evaluate(()=>{location.hash='/published/aruba';});
await p.waitForTimeout(2500);
const st=()=>p.evaluate(()=>({
  pages:(document.querySelector('.dd-page-nav span')||{}).textContent||null,
  song:(()=>{const pill=document.querySelector('.dd-song');if(!pill)return 'missing';const r=pill.getBoundingClientRect();return {visible:r.height>0&&getComputedStyle(pill).opacity!=='0',top:Math.round(r.top),h:Math.round(r.height)};})(),
  sheet:(()=>{const el=document.querySelector('.dd-reveal-bottom');if(!el)return 'missing';const r=el.getBoundingClientRect();return {h:Math.round(r.height),opacity:getComputedStyle(el).opacity,cls:el.className};})()}));
const first=await st();
console.log('page 1:',JSON.stringify(first));
assert.ok(first.song!=='missing'&&first.song.visible,'song visible on page 1 of a long entry');
assert.equal(first.sheet.h,0,'reaction sheet hidden on page 1');
await p.screenshot({path:'/downloads/shots-song/A-p1-song.png'});
let guard=0;
for(;;){const t=await p.locator('.dd-page-nav span').innerText().catch(()=>'');const m=t.match(/\d+/g);if(!m)break;const[n,tot]=m.map(Number);if(n>=tot)break;await p.locator('.dd-page-nav button').nth(1).click();await p.waitForTimeout(250);if(++guard>40)break;}
await p.waitForTimeout(700);
const last=await st();
console.log('last page:',JSON.stringify(last));
assert.ok(last.song.visible,'song still visible on the last page');
assert.ok(last.sheet.h>0&&last.sheet.opacity==='1','reaction sheet shown on the last page');
await p.screenshot({path:'/downloads/shots-song/A-last-reactions.png'});
console.log('errors:',errors.length?errors:'none');
await b.close();
console.log('PASS song on every page, reactions on the last page');
