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
 await p.getByRole('group',{name:'PIN keypad',exact:true}).waitFor();
 await p.keyboard.type('1234');
 await p.locator('.dd-home-diary-link').first().waitFor();
 return calls;
}

// His side: secret section, PIN gate, composer, timer.
{const p=await b.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 const calls=await openApp(p,JOY);
 for(let i=0;i<40&&calls.touch<1;i++)await p.waitForTimeout(50);
 assert.ok(calls.touch>=1,'presence heartbeat fires on app open');
 await p.evaluate(()=>location.hash='/settings');
 await p.getByText('Time capsule',{exact:true}).waitFor();
 await p.locator('a',{has:p.getByText('Time capsule',{exact:true})}).screenshot({path:'/tmp/capsule-settings-entry-his.png'});
 await p.screenshot({path:'/tmp/capsule-settings-his.png'});
 await p.getByText('Time capsule',{exact:true}).click();
 await p.getByText('Enter your diary PIN to open this private space.',{exact:true}).waitFor();
 await p.getByLabel('Diary PIN',{exact:true}).fill('1234');
 await p.getByRole('button',{name:'Open',exact:true}).click();
 await p.getByText('The timer',{exact:true}).waitFor();
 await p.getByLabel('Time away before sending',{exact:true}).selectOption('3');
 await p.getByText('Turn on the time capsule',{exact:true}).click();
 await p.getByText('Add at least one message. An empty time capsule sends nothing.',{exact:true}).waitFor();
 await p.getByRole('button',{name:'+ Add another message',exact:true}).click();
 await p.getByLabel('Message text',{exact:true}).fill('My love,\n\nIf you are reading this, I have been away a long time. I wrote this so you would hear it from me.\n\nYou were the best part of every ordinary day.');
 assert.equal(await p.getByRole('button',{name:'Save message',exact:true}).count(),0,'no manual save button');
 assert.equal(calls.saveMsg.length,0,'no save before debounce');
 for(let i=0;i<100&&calls.saveMsg.length<1;i++)await p.waitForTimeout(50);
 await p.getByText('Saved',{exact:true}).waitFor();
 assert.equal(calls.saveMsg.length,1,'message saved through the RPC');
 assert.ok(calls.saveMsg[0].p_body.includes('best part of every ordinary day'));
 await p.getByText('Last edited',{exact:false}).first().waitFor();
 await p.getByRole('button',{name:'Save timer',exact:true}).click();
 for(let i=0;i<60&&calls.save.length<1;i++)await p.waitForTimeout(50);
 assert.deepEqual(calls.save[0],{p_duration_months:3,p_armed:true});
 await p.getByText('Time capsule is set.',{exact:false}).waitFor();
 const savesBefore=calls.saveMsg.length,saveBefore=calls.save.length,touchBefore=calls.touch;
 await p.getByRole('button',{name:'Preview as they will see it',exact:true}).click();
 await p.getByText('Preview only. This is exactly what they will see. Nothing here is sent.',{exact:true}).waitFor();
 await p.getByText('Joydeep left something for you.',{exact:true}).waitFor();
 assert.equal(await p.locator('.dd-capsule-letter').count(),0,'preview shows intro first');
 await p.screenshot({path:'/tmp/capsule-preview-intro-his.png'});
 await p.getByRole('button',{name:"I'm ready",exact:true}).click();
 await p.getByText('From Joydeep, with love',{exact:true}).waitFor();
 await p.getByText('best part of every ordinary day',{exact:false}).waitFor();
 assert.equal(await p.getByLabel('Write a reply',{exact:true}).count(),0,'no reply box in preview');
 await p.screenshot({path:'/tmp/capsule-preview-reader-his.png'});
 await p.getByRole('button',{name:'Close',exact:true}).click();
 await p.getByText('The timer',{exact:true}).waitFor();
 await p.waitForTimeout(300);
 assert.equal(calls.saveMsg.length,savesBefore,'preview writes no message');
 assert.equal(calls.save.length,saveBefore,'preview writes no settings');
 assert.equal(calls.reply.length,0,'preview writes no reply');
 await p.screenshot({path:'/tmp/capsule-composer-his.png',fullPage:true});
 assert.deepEqual(errors,[]);
 console.log('PASS his side: heartbeat, settings entry, PIN gate, composer save, timer arm');
 await p.close();}

// Flush on leave: an edit made just before navigating away is still saved.
{const p=await b.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 const calls=await openApp(p,JOY);
 await p.evaluate(()=>location.hash='/settings/capsule');
 await p.getByLabel('Diary PIN',{exact:true}).fill('1234');
 await p.getByRole('button',{name:'Open',exact:true}).click();
 await p.getByText('The timer',{exact:true}).waitFor();
 await p.getByRole('button',{name:'+ Add another message',exact:true}).click();
 await p.getByLabel('Message text',{exact:true}).fill('Typed just before leaving.');
 await p.evaluate(()=>location.hash='/settings');
 for(let i=0;i<16&&calls.saveMsg.length<1;i++)await p.waitForTimeout(50);
 assert.equal(calls.saveMsg.length,1,'pending edit flushed on leave, before the 1.2s pause');
 assert.equal(calls.saveMsg[0].p_body,'Typed just before leaving.');
 // Deleting a fresh draft must not resurrect it.
 await p.evaluate(()=>location.hash='/settings/capsule');
 await p.getByLabel('Diary PIN',{exact:true}).fill('1234');
 await p.getByRole('button',{name:'Open',exact:true}).click();
 await p.getByText('The timer',{exact:true}).waitFor();
 const before=calls.saveMsg.length;
 await p.getByRole('button',{name:'+ Add another message',exact:true}).click();
 await p.getByLabel('Message text',{exact:true}).last().fill('Delete me right away.');
 await p.getByRole('button',{name:'Delete',exact:true}).last().click();
 await p.waitForTimeout(1800);
 assert.ok(!calls.saveMsg.slice(before).some(x=>x.p_body==='Delete me right away.'),'deleted draft is not saved');
 assert.deepEqual(errors,[]);
 console.log('PASS flush on leave saves pending edit; deleted draft not resurrected');
 await p.close();}

// Her side before delivery: no trace anywhere.
{const p=await b.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 const calls=await openApp(p,ARU);
 await p.evaluate(()=>location.hash='/settings');
 await p.getByText('Change diary PIN',{exact:true}).waitFor();
 assert.equal(await p.getByText('Time capsule',{exact:true}).count(),0,'no settings entry for her');
 await p.screenshot({path:'/tmp/capsule-settings-hers.png'});
 await p.evaluate(()=>location.hash='/capsule');
 await p.getByText('Nothing here yet.',{exact:true}).waitFor();
 await p.evaluate(()=>location.hash='/chat');
 await p.getByText('Just you two',{exact:true}).waitFor();
 assert.equal(await p.getByText('A time capsule from',{exact:false}).count(),0,'no inbox card before delivery');
 assert.equal(calls.reads,0,'reader data never fetched before delivery');
 assert.deepEqual(errors,[]);
 console.log('PASS her side pre-delivery: no settings entry, empty reader, no inbox card');
 await p.close();}

// Her side after delivery: inbox card, full-screen reader, reply.
{const p=await b.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 const calls=await openApp(p,ARU);
 calls.delivered='2026-12-02T10:00:00+05:30';
 calls.readerRows=[
  {id:MSG1,body:'My love,\n\nIf you are reading this, I have been away a long time.\n\nYou were the best part of every ordinary day.',images:[JOY+'/'+MSG1+'/'+IMG+'.jpg'],song:{id:99,name:'Raat Bhar',artist:'Test Artist',art:'https://is1-ssl.mzstatic.com/image/thumb/x/100x100.jpg',url:'https://music.apple.com/in/song/x/99'},position:0,created_at:'2026-12-02T09:00:00+05:30',updated_at:'2026-12-02T09:30:00+05:30'},
  {id:MSG2,body:'Second letter. One more thing I never said enough.',images:[],song:null,position:1,created_at:'2026-12-02T09:10:00+05:30',updated_at:'2026-12-02T09:40:00+05:30'}
 ];
 await p.evaluate(()=>location.hash='/chat');
 await p.getByText('A time capsule from Joydeep',{exact:true}).waitFor();
 await p.screenshot({path:'/tmp/capsule-inbox-card-hers.png'});
 await p.getByText('A time capsule from Joydeep',{exact:true}).click();
 await p.getByText('Joydeep left something for you.',{exact:true}).waitFor();
 await p.getByText('Find a quiet place, be alone, and read each message slowly.',{exact:true}).waitFor();
 assert.equal(await p.locator('.dd-capsule-letter').count(),0,'no letters before I am ready');
 await p.screenshot({path:'/tmp/capsule-intro-hers.png'});
 await p.getByRole('button',{name:"I'm ready",exact:true}).click();
 await p.getByText('From Joydeep, with love',{exact:true}).waitFor();
 await p.getByText('You were the best part of every ordinary day.',{exact:true}).waitFor();
 assert.equal(await p.locator('.dd-capsule-letter').count(),2,'both letters render together');
 await p.locator('.dd-capsule-photos-reader img').first().waitFor();
 await p.waitForFunction(()=>{const i=document.querySelector('.dd-capsule-photos-reader img');return i&&i.complete&&i.naturalWidth>0;},{timeout:5000});
 assert.ok((await p.locator('.dd-capsule-photos-reader img').count())>=1,'letter photo renders');
 await p.getByText('Raat Bhar',{exact:true}).waitFor();
 await p.getByText('He will not read them.',{exact:false}).first().waitFor();
 await p.getByLabel('Write a reply',{exact:true}).first().fill('I miss you. I will keep this safe.');
 await p.getByRole('button',{name:'Save reply',exact:true}).first().click();
 for(let i=0;i<60&&calls.reply.length<1;i++)await p.waitForTimeout(50);
 assert.equal(calls.reply.length,1,'reply stored for her only');
 assert.equal(calls.reply[0].p_message_id,MSG1);
 await p.getByText('I miss you. I will keep this safe.',{exact:true}).waitFor();
 await p.screenshot({path:'/tmp/capsule-reader-hers.png',fullPage:true});
 const nav=p.locator('.dd-bottom-nav');
 if(await nav.count()){const box=await nav.first().boundingBox();if(box){const top=await p.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('.dd-capsule-screen')!==null,{x:box.x+box.width/2,y:box.y+box.height/2});assert.ok(top,'bottom nav is covered by the reader');}}
 const xb=await p.getByRole('button',{name:'Close',exact:true}).boundingBox();assert.ok(xb&&xb.x>340&&xb.y<40,'exit X at top right');
 await p.screenshot({path:'/tmp/capsule-reader-x-hers.png'});
 await p.getByRole('button',{name:'Close',exact:true}).click();
 await p.waitForFunction(()=>!location.hash.includes('capsule'));
 assert.equal(await p.locator('.dd-capsule-screen').count(),0,'exit returns to the normal app');
 for(let n=0;n<2;n++){await p.evaluate(()=>location.hash='/capsule');await p.getByRole('button',{name:"I'm ready",exact:true}).waitFor();await p.getByRole('button',{name:"I'm ready",exact:true}).click();await p.getByText('From Joydeep, with love',{exact:true}).waitFor();await p.getByRole('button',{name:'Close',exact:true}).click();await p.waitForFunction(()=>!location.hash.includes('capsule'));}
 assert.deepEqual(errors,[]);
 console.log('PASS her side delivered: inbox card, reader with photo+song+last edited, reply saved');
 await p.close();}
await b.close();
