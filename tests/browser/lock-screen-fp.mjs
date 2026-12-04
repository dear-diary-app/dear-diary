import{chromium}from'playwright-core';import assert from'node:assert/strict';
const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});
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
 await p.getByRole('group',{name:'PIN keypad',exact:true}).waitFor({timeout:6000}).catch(async e=>{await p.screenshot({path:'/tmp/dbg.png'});console.log(await p.locator('body').innerText());throw e;});
 return calls;
}
const BR=(gateOn)=>`window.__posts=[];window.ddNativeUnlock=true;window.ddNativeGateToggle=true;window.ddNativeGateOn=${gateOn};window.DearDiaryAndroid={postMessage:m=>{const d=JSON.parse(m);window.__posts.push(d.op);if(d.request)setTimeout(()=>window.dispatchEvent(new CustomEvent('dd-native-unlock',{detail:{request:d.request,error:'x'}})),30);}};`;
for(const [on,label] of [[false,'off'],[true,'on']]){
 const p=await b.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
 await p.addInitScript(BR(on));
 await openApp(p,JOY);await p.waitForTimeout(700);
 const btn=await p.getByRole('button',{name:/fingerprint/i}).count(),posts=await p.evaluate(()=>window.__posts);
 await p.screenshot({path:'/tmp/lock-'+label+'.png'});
 if(!on){assert.equal(btn,0,'no fingerprint button when off');assert.ok(!posts.includes('unlock-key')&&!posts.includes('authenticate'),'no auto prompt when off');}
 else assert.ok(btn>0||posts.includes('unlock-key'),'still offered when on');
 console.log('PASS lock screen fingerprint '+label);await p.close();
}
{const p=await b.newPage({viewport:{width:390,height:844}});
 await p.addInitScript(BR(false));await openApp(p,JOY);
 assert.equal(await p.getByText(/Locked after 2 minutes/).count(),0);console.log('PASS note absent on lock');await p.close();}
await b.close();
