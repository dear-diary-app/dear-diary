import{chromium}from'playwright-core';import assert from'node:assert/strict';
const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});
const now=Date.now(),iso=t=>new Date(t).toISOString();
for(const d of[{name:'phone',width:390,touch:true},{name:'desktop',width:1440,touch:false}]){
 const notices=[
  {id:'11111111-aaaa-4111-8111-aaaaaaaaaaaa',kind:'feed',subtype:'reaction',created_at:iso(now-3600e3),read_at:null},
  {id:'22222222-bbbb-4111-8111-bbbbbbbbbbbb',kind:'instant',subtype:'',created_at:iso(now-7200e3),read_at:null},
  {id:'33333333-cccc-4111-8111-cccccccccccc',kind:'online',subtype:'',created_at:iso(now-26*3600e3),read_at:iso(now-25*3600e3)}
 ];
 const readCalls=[],listCalls=[];let failLists=d.name==='phone';
 const p=await b.newPage({viewport:{width:d.width,height:844},hasTouch:d.touch,isMobile:d.touch,reducedMotion:'reduce'});
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/auth/v1/token**',r=>r.fulfill({json:{access_token:'synthetic-token',refresh_token:'synthetic-refresh',expires_in:36000,token_type:'bearer',user:{id:'11111111-1111-4111-8111-111111111111',aud:'authenticated',email:'synthetic@example.com'}}}));
 await p.route('**/rest/v1/**',r=>{
  const u=r.request().url();
  if(u.includes('rpc/activity_read')){let body=null;try{body=r.request().postDataJSON();}catch{}readCalls.push(body);return r.fulfill({json:null});}
  if(u.includes('rpc/activity_list')){listCalls.push(u);if(failLists)return r.fulfill({status:500,json:{message:'synthetic outage'}});return r.fulfill({json:notices.map(n=>readCalls.length?{...n,read_at:n.read_at||iso(now)}:n)});}
  return r.fulfill({json:u.includes('diary_pin_status')?{hasPin:true,locked:false}:u.includes('profiles')?u.includes('select=username')?{username:'joydeep'}:[{id:'11111111-1111-4111-8111-111111111111',username:'joydeep',display_name:'Joydeep'},{id:'22222222-2222-4222-8222-222222222222',username:'aruba',display_name:'Aruba'}]:u.includes('app_settings')?{theme:'midnight'}:[]});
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
 await p.evaluate(()=>location.hash='/inbox');
 if(d.name==='phone'){
  await p.getByText('Notifications could not load',{exact:true}).waitFor();
  await p.getByText('Your read status is unchanged.',{exact:true}).waitFor();
  await p.waitForTimeout(1600);
  assert.equal(readCalls.length,0,'load failure must never mark read');
  failLists=false;
  await p.getByRole('button',{name:'Retry',exact:true}).click();
 }
 await p.getByText('2 unread',{exact:true}).waitFor();
 const t0=Date.now();
 assert.equal(await p.locator('.dd-activity-unread').count(),2);
 await p.screenshot({path:`/tmp/inbox-autoread-${d.name}-before.png`});
 for(let i=0;i<200&&readCalls.length<1;i++)await p.waitForTimeout(25);
 assert.equal(readCalls.length,1,'exactly one mark-all call after the list stays visible');
 const elapsed=Date.now()-t0;
 assert.ok(elapsed>=1000&&elapsed<4500,'mark-all fired after roughly 1.2s visible, took '+elapsed+'ms');
 assert.deepEqual(readCalls[0],{p_id:null});
 await p.getByText('0 unread',{exact:true}).waitFor();
 assert.equal(await p.locator('.dd-activity-unread').count(),0);
 await p.waitForTimeout(2000);
 assert.equal(readCalls.length,1,'no duplicate mark-all calls');
 assert.equal(await p.getByRole('button',{name:'Mark all read',exact:true}).count(),1);
 await p.screenshot({path:`/tmp/inbox-autoread-${d.name}-after.png`});
 const listed=listCalls.length;
 await p.evaluate(()=>location.hash='/');
 await p.locator('.dd-home-diary-link').first().waitFor();
 for(let i=0;i<80&&listCalls.length<=listed;i++)await p.waitForTimeout(50);
 assert.equal(await p.locator('.dd-home-notification-dot').count(),0,'home bell dot cleared after fresh read state');
 assert.deepEqual(errors,[]);
 console.log('PASS',d.name,'fired at '+elapsed+'ms; count/dots cleared; no duplicate; no fire on load failure; bell dot cleared');
 await p.close();
}
await b.close();
