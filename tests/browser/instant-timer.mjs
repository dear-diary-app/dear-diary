import{chromium}from'playwright-core';import assert from'node:assert/strict';
const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
const JOY='11111111-1111-4111-8111-111111111111',ARU='22222222-2222-4222-8222-222222222222';
const MSG1='aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa',MSG2='bbbbbbbb-2222-4111-8111-bbbbbbbbbbbb',IMG='cccccccc-3333-4111-8111-cccccccccccc';
const JPEG_B64='/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAYABgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDJooooPUCiiigAooooAKKKKAP/2Q==';
const jpegBytes=Buffer.from(JPEG_B64,'base64');
async function openApp(p,uid){
 const calls={touch:0,save:[],saveMsg:[],reply:[],reads:0,delivered:null};
 await p.route('**/auth/v1/token**',r=>r.fulfill({json:{access_token:'synthetic-token',refresh_token:'synthetic-refresh',expires_in:36000,token_type:'bearer',user:{id:uid,aud:'authenticated',email:'synthetic@example.com'}}}));
 await p.route('**/rest/v1/**',r=>{
  const u=r.request().url();
  if(u.includes('rpc/capsule_touch')){calls.touch++;return r.fulfill({json:null});}
  if(u.includes('rpc/capsule_state_get'))return r.fulfill({json:calls.state||{armed:false,duration_months:3,last_seen:null,delivered_at:null,messages:calls.messages?.length||0}});
  if(u.includes('rpc/capsule_save')){const body=r.request().postDataJSON();calls.save.push(body);calls.state={armed:body.p_armed===true,duration_months:body.p_duration_months,last_seen:new Date().toISOString(),delivered_at:null,messages:calls.messages?.length||0};return r.fulfill({json:null});}
  if(u.includes('rpc/capsule_list'))return r.fulfill({json:calls.messages||[]});
  if(u.includes('rpc/capsule_message_save')){const body=r.request().postDataJSON();calls.saveMsg.push(body);calls.messages=[{id:body.p_id,body:body.p_body,images:body.p_images||[],song:body.p_song||null,position:body.p_position||0,created_at:new Date().toISOString(),updated_at:new Date().toISOString()}];return r.fulfill({json:body.p_id});}
  if(u.includes('rpc/capsule_message_delete')){calls.messages=[];return r.fulfill({json:null});}
  if(u.includes('rpc/capsule_delivered'))return r.fulfill({json:calls.delivered});
  if(u.includes('rpc/capsule_read')){calls.reads++;return r.fulfill({json:calls.readerRows||[]});}
  if(u.includes('rpc/capsule_reply')){const body=r.request().postDataJSON();calls.reply.push(body);calls.replies=[...(calls.replies||[]),{message_id:body.p_message_id,body:body.p_body,created_at:new Date().toISOString()}];return r.fulfill({json:'dddddddd-4444-4111-8111-dddddddddddd'});}
  if(u.includes('rpc/capsule_replies'))return r.fulfill({json:calls.replies||[]});
  return r.fulfill({json:u.includes('diary_pin_status')?{hasPin:true,locked:false}:u.includes('profiles')?u.includes('select=username')?{username:uid===JOY?'joydeep':'aruba'}:[{id:JOY,username:'joydeep',display_name:'Joydeep'},{id:ARU,username:'aruba',display_name:'Aruba'}]:u.includes('app_settings')?{theme:'midnight'}:[]});
 });
 await p.route('**/functions/v1/**',r=>r.fulfill({json:{hasPin:true,locked:false,ok:true}}));
 await p.route('**/functions/v1/capsule-media**',async r=>{
  const req=r.request();
  if((req.headers()['content-type']||'').includes('application/json')){const body=req.postDataJSON();if(body?.action==='read')return r.fulfill({body:jpegBytes,contentType:'image/jpeg'});return r.fulfill({json:{ok:true}});}
  return r.fulfill({json:{ok:true,path:uid+'/'+MSG1+'/'+IMG+'.jpg'}});
 });
 await p.route('**/itunes.apple.com/**',r=>r.fulfill({json:{results:[]}}));
 await p.route('**/*.mzstatic.com/**',r=>r.fulfill({body:jpegBytes,contentType:'image/jpeg'}));
 await p.route('**/realtime/**',r=>r.abort());
 await p.goto((process.env.TEST_ORIGIN||'http://127.0.0.1:5199')+'/dear-diary/');
 await p.getByLabel('Email',{exact:true}).fill('synthetic@example.com');
 await p.getByLabel('Password',{exact:true}).fill('synthetic-only');
 await p.getByRole('button',{name:'Sign in',exact:true}).click();
 await p.getByRole('group',{name:'PIN keypad',exact:true}).waitFor();
 await p.keyboard.type('1234');
 await p.locator('.dd-home-diary-link').first().waitFor();
 return calls;
}

const p=await b.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
await p.context().grantPermissions(['camera']);
const uploads=[];p.on('request',r=>{if(r.method()==='POST'&&r.url().includes('instant-media')&&(r.headers()['content-type']||'').includes('multipart'))uploads.push(Date.now());});
const errors=[];p.on('pageerror',e=>errors.push(e.message));
await openApp(p,JOY);
await p.evaluate(()=>location.hash='/chat');
await p.waitForTimeout(800);
const openCam=async()=>{await p.evaluate(()=>document.querySelector('[aria-label="Open instant camera"]').click());await p.getByLabel('Instant caption',{exact:true}).waitFor();await p.getByRole('button',{name:'Capture instant',exact:true}).waitFor();await p.waitForFunction(()=>!document.querySelector('.dd-instant-camera-loading'));};
await openCam();
const shutter=()=>p.locator('.dd-instant-shutter');
// 1. timer off: unchanged one-tap behaviour label
assert.equal(await shutter().getAttribute('aria-label'),'Capture instant');
await p.screenshot({path:'/tmp/timer-row.png'});
// 2. choose 3s, start, cancel: nothing uploaded
await p.getByRole('button',{name:'3s',exact:true}).click();
assert.equal(await shutter().getAttribute('aria-label'),'Start 3 second timer');
await shutter().click();
await p.locator('.dd-instant-countdown').waitFor();
assert.ok(await p.locator('.dd-instant-countdown').isVisible());
await p.screenshot({path:'/tmp/timer-countdown.png'});
await p.getByRole('button',{name:'Cancel timer',exact:true}).click();
await p.waitForTimeout(3600);
assert.equal(uploads.length,0,'cancel: no photo taken or uploaded');
assert.equal(await p.locator('.dd-instant-countdown').count(),0);
// 3. custom 2s typed: counts down and auto-captures + uploads
await p.getByLabel('Custom timer seconds, 1 to 20',{exact:true}).fill('2');
assert.equal(await shutter().getAttribute('aria-label'),'Start 2 second timer');
const t0=Date.now();await shutter().click();
for(let i=0;i<100&&uploads.length<1;i++)await p.waitForTimeout(100);
assert.equal(uploads.length,1,'auto capture uploads once');
const dt=uploads[0]-t0;assert.ok(dt>=1800&&dt<4500,'upload at about 2s, got '+dt);
// 4. chips 5/10/20 arm the right timer; typed out-of-range values clamp or turn it off
for(const n of [5,10,20]){await p.getByRole('button',{name:n+'s',exact:true}).click();assert.equal(await shutter().getAttribute('aria-label'),'Start '+n+' second timer');}
const box=p.getByLabel('Custom timer seconds, 1 to 20',{exact:true});
await box.fill('25');assert.equal(await box.inputValue(),'20');assert.equal(await shutter().getAttribute('aria-label'),'Start 20 second timer');
await box.fill('0');assert.equal(await box.inputValue(),'');assert.equal(await shutter().getAttribute('aria-label'),'Capture instant');
await box.fill('abc');assert.equal(await shutter().getAttribute('aria-label'),'Capture instant');
await box.fill('7');assert.equal(await shutter().getAttribute('aria-label'),'Start 7 second timer');
await p.getByRole('button',{name:'Off',exact:true}).click();assert.equal(await shutter().getAttribute('aria-label'),'Capture instant');
await p.waitForTimeout(500);
assert.deepEqual(errors,[]);
console.log('PASS timer: chips, cancel, custom seconds, auto capture+upload at zero (about '+dt+'ms)');
await b.close();
