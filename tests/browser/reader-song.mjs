import{chromium}from'playwright-core';
const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});
const JOY='11111111-1111-4111-8111-111111111111',ARU='22222222-2222-4222-8222-222222222222';
const d=new Date();const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(d);
const SONG={id:1499107789,name:'Shayad',artist:'Pritam & Arijit Singh',art:'https://is1-ssl.mzstatic.com/image/thumb/x/200x200bb.jpg',url:'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/x.m4a'};
const ROW={id:'e1',user_id:ARU,entry_date:today,content:'A page she wrote tonight, long enough to need more than one page so the reader has to reach the last page. '.repeat(6),status:'published',stickers:[],song:SONG};
const p=await b.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
// Pretend it is 11:30 PM IST tonight, i.e. after the unlock.
const nowMs=Date.now();
const ist=new Date(nowMs+5.5*3600*1000);
const targetIst=Date.UTC(ist.getUTCFullYear(),ist.getUTCMonth(),ist.getUTCDate(),23,30,0);
const target=targetIst-5.5*3600*1000;
await p.clock.install({time:new Date(target)});
await p.clock.resume();
const errors=[];p.on('pageerror',e=>errors.push(e.message));
await p.route('**/auth/v1/token**',r=>r.fulfill({json:{access_token:'t',refresh_token:'r',expires_in:36000,token_type:'bearer',user:{id:JOY,aud:'authenticated',email:'s@example.com'}}}));
await p.route('**/rest/v1/**',r=>{
  const u=r.request().url();
  if(u.includes('rpc/list_instants'))return r.fulfill({json:[]});
  if(u.includes('rpc/list_instant_archive'))return r.fulfill({json:[]});
  if(u.includes('diary_entries'))return r.fulfill({json:[ROW]});
  if(u.includes('diary_pin_status'))return r.fulfill({json:{hasPin:true,locked:false}});
  if(u.includes('profiles'))return r.fulfill({json:u.includes('select=username')?{username:'joydeep'}:[{id:JOY,username:'joydeep',display_name:'Joydeep'},{id:ARU,username:'aruba',display_name:'Aruba'}]});
  return r.fulfill({json:[]});
});
await p.route('**/functions/v1/**',r=>r.fulfill({json:{hasPin:true,locked:false,ok:true}}));
await p.route('**/realtime/**',r=>r.abort());
await p.goto('http://127.0.0.1:5199/dear-diary/');
await p.getByLabel('Email',{exact:true}).fill('s@example.com');
await p.getByLabel('Password',{exact:true}).fill('x');
await p.getByRole('button',{name:'Sign in',exact:true}).click();
await p.getByRole('group',{name:'PIN keypad',exact:true}).waitFor();
await p.keyboard.type('1234');
await p.locator('.dd-home-diary-link').first().waitFor();
await p.evaluate(()=>{location.hash='/read/joydeep';});
await p.waitForTimeout(2500);
const info=async()=>p.evaluate(()=>{
  const pill=document.querySelector('.dd-song');
  const reveal=document.querySelector('.dd-reveal-top');
  const nav=document.querySelector('.dd-page-nav span');
  return {url:location.hash,pill:!!pill,pillVisible:pill?getComputedStyle(pill.closest('.dd-reveal-top')||pill).opacity:null,revealClass:reveal?reveal.className:null,pages:nav?nav.textContent:null,paper:!!document.querySelector('.dd-journal-paper')};
});
console.log('reader:',JSON.stringify(await info()));
for(let i=0;i<12;i++){const t=await p.locator('.dd-page-nav span').innerText().catch(()=>'');const m=t.match(/\d+/g);if(!m)break;const[n,tot]=m.map(Number);if(n>=tot)break;await p.locator('.dd-page-nav button').nth(1).click();await p.waitForTimeout(350);}
await p.waitForTimeout(700);
console.log('last page:',JSON.stringify(await info()));
await p.screenshot({path:'/downloads/shots-song/reader-last.png'});
console.log('errors:',errors.length?errors:'none');
await b.close();
