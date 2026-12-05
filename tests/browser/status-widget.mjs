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

// Mocked Android bridge: records every message the settings card sends, answers like the real app would.
const initNative=async(p,opts={})=>{await p.addInitScript(o=>{window.ddStatusWidget=1;window.ddStatusWidgetButtons=o.noButtons?0:1;window.__posts=[];let on=false;window.DearDiaryAndroid={postMessage:m=>{const d=JSON.parse(m);window.__posts.push(d);const ev=(n,detail)=>setTimeout(()=>window.dispatchEvent(new CustomEvent(n,{detail})),20);
 if(d.op==='status-widget-status')ev('dd-status-widget-status',on);
 if(d.op==='status-widget-save'){on=!o.saveFails;ev('dd-status-widget-saved',on);}
 if(d.op==='status-widget-pin')ev('dd-status-widget-pin',!!o.pinOk);
 if(d.op==='status-widget-clear')on=false;}};},opts);};
async function run(name,opts,shot){
 const p=await b.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
 const errors=[],rpcs=[];p.on('pageerror',e=>errors.push(e.message));
 await initNative(p,opts);await openApp(p,JOY);
 await p.route('**/rest/v1/rpc/status_widget_*',async r=>{const u=r.request().url();rpcs.push(u.split('/').pop());const body=r.request().postDataJSON?.()||{};if(/get_buttons/.test(u))return r.fulfill({json:opts.labels||['Free','Busy','Working']});if(/set_buttons/.test(u)){const f=body.p.map(x=>x.trim()).filter(Boolean);if(opts.setFails||f.some(x=>x.length>8)||(f.length<10&&f.join()!=='Free,Busy,Working'))return r.fulfill({status:400,json:{message:'bad'}});opts.labels=f;return r.fulfill({json:f});}if(/enable/.test(u)){assert.match(body.p_token,/^[a-f0-9]{64}$/);}return r.fulfill(opts.rpcFails?{status:500,json:{message:'x'}}:{json:{ok:true}});});
 await p.evaluate(()=>location.hash='/settings');
 const card=p.locator('details.dd-card',{hasText:'Home screen status widget'});await card.waitFor();await card.locator('summary').click();
 const btn=card.getByRole('button').first();
 return{p,card,btn,errors,rpcs};
}
let t=await run('a',{pinOk:true});
assert.equal(await t.btn.innerText(),'Turn on home screen widget');
const txt=await t.card.innerText();assert.match(txt,/only the status text/);assert.match(txt,/only change your own status/);assert.match(txt,/Anyone using your unlocked device/);assert.match(txt,/not guaranteed to be instant/);assert.ok(!/Aruba|Joydeep/.test(txt));
await t.p.screenshot({path:process.env.SHOT_DIR+'/settings-card-off.png'});
await t.btn.click();await t.card.getByText('Confirm adding the widget').waitFor();
assert.equal(await t.btn.innerText(),'Turn off widget');
let posts=await t.p.evaluate(()=>window.__posts.map(x=>x.op));assert.ok(posts.includes('status-widget-save')&&posts.includes('status-widget-pin'),posts.join());
const save=await t.p.evaluate(()=>window.__posts.find(x=>x.op==='status-widget-save'));assert.match(save.token,/^[a-f0-9]{64}$/);assert.match(save.uid,/^[0-9a-f-]{36}$/);
assert.deepEqual(t.rpcs,['status_widget_enable','status_widget_get_buttons']);
await t.p.screenshot({path:process.env.SHOT_DIR+'/settings-card-on.png'});
await t.btn.click();await t.card.getByText('Widget turned off').waitFor();
posts=await t.p.evaluate(()=>window.__posts.map(x=>x.op));assert.ok(posts.includes('status-widget-clear'));assert.deepEqual(t.rpcs,['status_widget_enable','status_widget_get_buttons','status_widget_disable']);
assert.equal(await t.btn.innerText(),'Turn on home screen widget');assert.deepEqual(t.errors,[]);await t.p.close();
// no pin support: manual instructions
t=await run('b',{pinOk:false});await t.btn.click();await t.card.getByText('press and hold your home screen',{exact:false}).waitFor().catch(async()=>{await t.card.getByText('Press and hold your home screen').waitFor();});await t.p.close();
// native save refused (locked/friend mode): stays off, honest message
t=await run('c',{saveFails:true});await t.btn.click();await t.card.getByText('Could not turn on the widget').waitFor();assert.equal(await t.btn.innerText(),'Turn on home screen widget');await t.p.close();
// server refused: nothing saved natively
t=await run('d',{rpcFails:true});await t.btn.click();await t.card.getByText('Could not turn on the widget').waitFor();posts=await t.p.evaluate(()=>window.__posts.map(x=>x.op));assert.ok(!posts.includes('status-widget-save'));await t.p.close();
// plain browser (no APK): card says it needs the APK and has no button
{const p=await b.newPage({viewport:{width:390,height:844},isMobile:true,reducedMotion:'reduce'});await openApp(p,JOY);await p.evaluate(()=>location.hash='/settings');const card=p.locator('details.dd-card',{hasText:'Home screen status widget'});await card.waitFor();await card.locator('summary').click();await card.getByText('Needs the next Android APK').waitFor();assert.equal(await card.getByRole('button').count(),0);await p.close();}
// button editor
t=await run('e',{pinOk:true});await t.btn.click();await t.card.getByText('Confirm adding the widget').waitFor();
const ins=t.card.locator('fieldset input');assert.equal(await ins.count(),12);
await t.card.getByLabel('Button 1 label').waitFor();assert.deepEqual(await ins.evaluateAll(a=>a.map(x=>x.value)),['Free','Busy','Working','','','','','','','','','']);
assert.equal(await ins.first().getAttribute('maxlength'),'8');
const sv=t.card.getByRole('button',{name:'Save buttons'});assert.ok(await sv.isDisabled());
const T10=['Home','Class','Out','Gym','Sleep','Eating','Bus','Study','Movie','Gaming'];
for(let i=0;i<9;i++)await ins.nth(i).fill(T10[i]);
await t.card.getByText('9 of 12 filled').waitFor();assert.ok(await sv.isDisabled());
await ins.nth(9).fill('home');await t.card.getByText('10 of 12 filled').waitFor();assert.ok(await sv.isDisabled());await t.card.getByText('Labels must be different').waitFor();
await ins.nth(9).fill(T10[9]);assert.ok(await sv.isEnabled());
await t.card.getByLabel('Button 12 label').scrollIntoViewIfNeeded();
await t.p.screenshot({path:process.env.SHOT_DIR+'/settings-card-editor.png'});
await t.card.getByLabel('Button 1 label').scrollIntoViewIfNeeded();
await t.p.screenshot({path:process.env.SHOT_DIR+'/settings-card-editor-top.png'});
await sv.click();await t.card.getByText('Saved. The widget updates').waitFor();
posts=await t.p.evaluate(()=>window.__posts.map(x=>x.op));assert.ok(posts.includes('status-widget-refresh'),posts.join());
await t.card.getByText('10 of 12 filled').waitFor();
await ins.nth(5).fill('');await t.card.getByText('9 of 12 filled').waitFor();assert.ok(await sv.isDisabled());await ins.nth(5).fill('Eating');
await t.card.getByRole('button',{name:'Use Free, Busy, Working'}).click();await t.card.getByText('Saved.').waitFor();
assert.deepEqual(await ins.evaluateAll(a=>a.map(x=>x.value)),['Free','Busy','Working','','','','','','','','','']);assert.deepEqual(t.errors,[]);await t.p.close();
// old APK without button support: no editor
t=await run('f',{pinOk:true,noButtons:true});await t.btn.click();await t.card.getByText('Confirm adding the widget').waitFor();assert.equal(await t.card.locator('fieldset').count(),0);await t.p.close();
console.log('status-widget browser: PASS');await b.close();
