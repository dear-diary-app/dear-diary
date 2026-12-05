import{chromium}from'playwright-core';import assert from'node:assert/strict';
const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
const JOY='11111111-1111-4111-8111-111111111111',ARU='22222222-2222-4222-8222-222222222222';
const jpegBytes=Buffer.from('x');const ago=(ms)=>new Date(Date.now()-ms).toISOString();
async function openApp(p,uid){
 await p.route('**/auth/v1/token**',r=>r.fulfill({json:{access_token:'synthetic-token',refresh_token:'synthetic-refresh',expires_in:36000,token_type:'bearer',user:{id:uid,aud:'authenticated',email:'synthetic@example.com'}}}));
 await p.route('**/rest/v1/**',r=>{
  const u=r.request().url();
  if(u.includes('rpc/list_instants'))return r.fulfill({json:[{id:'a1',sender_id:ARU,recipient_id:JOY,created_at:ago(36*60000),opened_at:null},{id:'a2',sender_id:JOY,recipient_id:ARU,created_at:ago(4.5*3600000),opened_at:null},{id:'a3',sender_id:ARU,recipient_id:JOY,created_at:ago(30000),opened_at:null}]});
  if(u.includes('rpc/list_instant_archive'))return r.fulfill({json:[[60000*5,'😭'],[60000*36,null],[3600000,null],[4.5*3600000,'❤️'],[26*3600000,null],[3*86400000+5000,null]].map(([t,e],i)=>({id:'ar'+i,created_at:ago(t),byte_size:1,reaction:e}))});
  return r.fulfill({json:u.includes('diary_pin_status')?{hasPin:true,locked:false}:u.includes('profiles')?u.includes('select=username')?{username:'joydeep'}:[{id:JOY,username:'joydeep',display_name:'Joydeep'},{id:ARU,username:'aruba',display_name:'Aruba'}]:u.includes('app_settings')?{theme:'midnight'}:[]});
 });
 await p.route('**/functions/v1/**',r=>r.fulfill({json:{hasPin:true,locked:false,ok:true}}));
 await p.route('**/functions/v1/instant-media**',r=>r.fulfill({body:jpegBytes,contentType:'image/jpeg',headers:{'access-control-allow-origin':'*','access-control-expose-headers':'X-Instant-Caption','X-Instant-Caption':encodeURIComponent('Chai time')}}));
 if(process.env.EMOJI_PNG)await p.route('**/emoji/*.png',async r=>r.fulfill({path:process.env.EMOJI_PNG,contentType:'image/png'}));
 await p.route('**/realtime/**',r=>r.abort());
 await p.goto((process.env.TEST_ORIGIN||'http://127.0.0.1:5199')+'/dear-diary/');
 await p.getByLabel('Email',{exact:true}).fill('synthetic@example.com');
 await p.getByLabel('Password',{exact:true}).fill('synthetic-only');
 await p.getByRole('button',{name:'Sign in',exact:true}).click();
 await p.getByRole('group',{name:'PIN keypad',exact:true}).waitFor();
 await p.keyboard.type('1234');
}

async function open(opts){
 const p=await b.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'});const errors=[];p.on('pageerror',e=>errors.push(e.message));
 if(opts.native)await p.addInitScript(()=>{window.DearDiaryAndroid={postMessage:()=>{}};});
 const calls=[];await openApp(p,JOY);
 await p.route('**/functions/v1/android-download',r=>{calls.push(r.request().headers()['authorization']||'');return r.fulfill(opts.fail?{status:503,json:{error:'unavailable'}}:{json:{ok:true,version:'2.23',bytes:1,url:'https://apk.example.test/Dear-Diary-2.23.apk?token=t',expires_in:600}});});
 await p.route('https://apk.example.test/**',r=>r.fulfill({status:200,contentType:'application/vnd.android.package-archive',headers:{'content-disposition':'attachment; filename="Dear-Diary-2.23.apk"'},body:'x'}));
 await p.evaluate(()=>location.hash='/settings');
 return{p,calls,errors,card:p.locator('details.dd-card',{hasText:'Download the Android app'})};
}
let t=await open({});await t.card.waitFor();await t.card.locator('summary').click();
const txt=await t.card.innerText();assert.match(txt,/Allow from this source/);assert.match(txt,/about 10 minutes/);
await t.p.screenshot({path:process.env.SHOT_DIR+'/apk-download-card.png'});
const dl=t.p.waitForEvent('download',{timeout:8000}).catch(()=>null);
await t.card.getByRole('button',{name:'Download Android app'}).click();await t.card.getByText('Download started for version 2.23').waitFor();
assert.equal(t.calls.length,1);assert.match(t.calls[0],/^Bearer synthetic-token$/);
const d=await dl;assert.ok(d&&d.suggestedFilename()==='Dear-Diary-2.23.apk','download event');
await t.p.screenshot({path:process.env.SHOT_DIR+'/apk-download-started.png'});assert.deepEqual(t.errors,[]);await t.p.close();
t=await open({fail:true});await t.card.waitFor();await t.card.locator('summary').click();await t.card.getByRole('button',{name:'Download Android app'}).click();await t.card.getByText('Could not get the download link').waitFor();assert.ok(await t.card.getByRole('button',{name:'Download Android app'}).isEnabled());await t.p.close();
t=await open({native:true});await t.p.getByRole('heading',{name:'Settings'}).waitFor();assert.equal(await t.card.count(),0);assert.equal(t.calls.length,0);await t.p.close();
console.log('apk-download browser: PASS');await b.close();
