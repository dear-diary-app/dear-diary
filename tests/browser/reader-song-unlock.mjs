import{chromium}from'playwright-core';
const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});
const JOY='11111111-1111-4111-8111-111111111111',ARU='22222222-2222-4222-8222-222222222222';
const nowMs=Date.now();const ist=new Date(nowMs+5.5*3600*1000);
const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date(nowMs));
const SONG={id:1499107789,name:'Shayad',artist:'Pritam & Arijit Singh',art:'https://is1-ssl.mzstatic.com/image/thumb/x/200x200bb.jpg',url:'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/x.m4a'};
const ROW={id:'e1',user_id:ARU,entry_date:today,content:'A page she wrote tonight, long enough to need more than one page so the reader has to reach the last page. '.repeat(6),status:'published',stickers:[],song:SONG};
let published=false;
const p=await b.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
const errors=[];p.on('pageerror',e=>errors.push(e.message));
// 22:58 IST tonight
const at2258=Date.UTC(ist.getUTCFullYear(),ist.getUTCMonth(),ist.getUTCDate(),22,58,0)-5.5*3600*1000;
await p.clock.install({time:new Date(at2258)});
await p.route('**/auth/v1/token**',r=>r.fulfill({json:{access_token:'t',refresh_token:'r',expires_in:36000,token_type:'bearer',user:{id:JOY,aud:'authenticated',email:'s@example.com'}}}));
await p.route('**/rest/v1/**',r=>{
  const u=r.request().url();
  if(u.includes('rpc/list_instants'))return r.fulfill({json:[]});
  if(u.includes('rpc/list_instant_archive'))return r.fulfill({json:[]});
  if(u.includes('diary_entries'))return r.fulfill({json:published?[ROW]:[]});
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
await p.waitForTimeout(1500);
const snap=async()=>p.evaluate(()=>({paper:!!document.querySelector('.dd-journal-paper'),empty:!!document.querySelector('.dd-empty, .dd-note'),body:(document.body.innerText||'').replace(/\s+/g,' ').slice(0,120),pill:!!document.querySelector('.dd-song'),pages:(document.querySelector('.dd-page-nav span')||{}).textContent||null}));
console.log('before unlock:',JSON.stringify(await snap()));
// 11 PM passes and the page publishes
published=true;
await p.clock.fastForward(4*60*1000);
await p.waitForTimeout(1500);
if(await p.getByRole('group',{name:'PIN keypad',exact:true}).count()){await p.keyboard.type('1234');await p.waitForTimeout(800);}
await p.evaluate(()=>{location.hash='/read/joydeep';});
await p.waitForTimeout(2500);
console.log('after unlock :',JSON.stringify(await snap()));
for(let i=0;i<12;i++){const t=await p.locator('.dd-page-nav span').innerText().catch(()=>'');const m=t.match(/\d+/g);if(!m)break;const[n,tot]=m.map(Number);if(n>=tot)break;await p.locator('.dd-page-nav button').nth(1).click();await p.waitForTimeout(300);}
await p.waitForTimeout(600);
console.log('last page    :',JSON.stringify(await p.evaluate(()=>({pill:!!document.querySelector('.dd-song'),shown:document.querySelector('.dd-reveal-top')?.className||null,pages:(document.querySelector('.dd-page-nav span')||{}).textContent||null}))));
await p.screenshot({path:'/downloads/shots-song/unlock-after.png'});
console.log('errors:',errors.length?errors:'none');
await b.close();
