import{chromium}from'playwright-core';import assert from'node:assert/strict';
const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
const JOY='11111111-1111-4111-8111-111111111111',ARU='22222222-2222-4222-8222-222222222222';
const MSG1='aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa',MSG2='bbbbbbbb-2222-4111-8111-bbbbbbbbbbbb',IMG='cccccccc-3333-4111-8111-cccccccccccc';
const JPEG_B64='/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAYABgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDJooooPUCiiigAooooAKKKKAP/2Q==';
const jpegBytes=Buffer.from(JPEG_B64,'base64');

const ago=(ms)=>new Date(Date.now()-ms).toISOString();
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
const M_IN='a0000000-0000-4000-8000-000000000001',M_DONE='a0000000-0000-4000-8000-000000000002',M_OUT='a0000000-0000-4000-8000-000000000003',M_TXT='a0000000-0000-4000-8000-000000000004';
const row=(id,from,extra={})=>({id,sender_id:from,recipient_id:from===JOY?ARU:JOY,body:'',sticker:null,gif_id:null,reply_to:null,reactions:{},created_at:ago(60000*(10-parseInt(id.slice(-1)))),seen_at:ago(1000),edited_at:null,images:[],scheduled:false,audio:null,song:null,weather:null,effect:null,view_once:false,...extra});
const MSGS=[row(M_TXT,ARU,{body:'hi'}),row(M_DONE,ARU,{view_once:true}),row(M_IN,ARU,{view_once:true}),row(M_OUT,JOY,{view_once:true})];
const initNative=async(p)=>{
 await p.addInitScript(()=>{window.ddNativeViewOnce=1;let key=false;window.DearDiaryAndroid={postMessage:m=>{const d=JSON.parse(m);const reply=x=>setTimeout(()=>window.dispatchEvent(new CustomEvent('dd-native-viewonce',{detail:{request:d.request,...x}})),20);
  if(d.op==='vo-attest'){key=true;return reply({id:'a'.repeat(64),chain:['eA==','eQ==']});}
  if(d.op==='vo-sign'){if(!key)return reply({error:'no_key'});return reply({id:'a'.repeat(64),signature:'c2ln'});}}};});
};
async function mock(p,native){
 const calls={proof:[],open:0,upload:[],inserts:[],storage:0};
 let opened=false,attested=false;
 await p.route('**/storage/v1/**',r=>{calls.storage++;return r.fulfill({status:404,json:{}});});
 await p.route('**/rest/v1/chat_messages**',async r=>{const q=r.request();if(q.method()==='GET')return r.fulfill({json:q.url().includes('id=eq.')?MSGS[0]:[...MSGS].reverse()});if(q.method()==='POST'){const b=q.postDataJSON();calls.inserts.push(b);return r.fulfill({json:{...row(b.id,JOY,b)}});}return r.fulfill({json:[]});});
 await p.route('**/rest/v1/view_once_photos**',r=>r.fulfill({json:[{id:M_IN,state:opened?'opened':'ready'},{id:M_DONE,state:'opened'},{id:M_OUT,state:'ready'}]}));
 await p.route('**/functions/v1/apk-proof',async r=>{const b=r.request().postDataJSON();calls.proof.push(b.action);
  if(b.action==='attest-nonce')return r.fulfill({json:{challenge:'n'.repeat(72),challengeId:'c1'}});
  if(b.action==='attest'){attested=true;return r.fulfill({json:{ok:true}});}
  if(!attested)return r.fulfill({status:403,json:{error:'not_attested'}});
  if(b.action==='challenge')return r.fulfill({json:{challenge:'z'.repeat(72),challengeId:'c2'}});
  return r.fulfill({json:{ticket:'t-'+calls.proof.length}});});
 await p.route('**/functions/v1/view-once',async r=>{const q=r.request();
  if((q.headers()['content-type']||'').includes('json')){calls.open++;if(opened)return r.fulfill({status:410,json:{error:'opened'}});opened=true;return r.fulfill({body:jpegBytes,contentType:'image/jpeg'});}
  calls.upload.push(1);return r.fulfill({json:{ok:true}});});
 return calls;
}
for(const native of [false,true]){
 const p=await b.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 if(native)await initNative(p);
 await openApp(p,JOY);
 const calls=await mock(p,native);
 await p.evaluate(()=>location.hash='/chat/thread');
 await p.locator('.dd-vo-bubble').first().waitFor();await p.waitForTimeout(500);
 const labels=await p.locator('.dd-vo-label').allTextContents();
 assert.deepEqual(labels,['Photo','Opened','Photo'],'bubble labels '+labels);
 assert.equal(await p.locator('.dd-vo img, .dd-chat-photos img').count(),0,'no image or preview in chat');
 assert.equal(calls.storage,0,'no storage fetch');
 const tag=native?'apk':'web';
 await p.screenshot({path:'/tmp/vo-chat-'+tag+'.png'});
 const incoming=p.locator('.dd-vo.is-ready .dd-vo-bubble').first();
 await incoming.tap();await p.waitForTimeout(700);
 if(!native){
  assert.equal(await p.locator('.dd-vo-view').count(),0);assert.match(await p.locator('.dd-vo-note').first().innerText(),/Dear Diary app/);
  assert.equal(calls.proof.length+calls.open,0,'web never even asks the server');
  await p.screenshot({path:'/tmp/vo-web-tap.png'});console.log('PASS web: Photo bubble only, tap shows note, zero server calls');
 }else{
  await p.locator('.dd-vo-view').waitFor();
  assert.equal(await p.locator('.dd-vo-view button, .dd-vo-view a, .dd-vo-view input').count(),0,'no reaction or any button in the viewer');
  assert.ok((await p.locator('.dd-vo-view img').getAttribute('src')).startsWith('blob:'));
  await p.screenshot({path:'/tmp/vo-viewer.png'});
  assert.deepEqual(calls.proof,['attest-nonce','attest','challenge','ticket'],'proof sequence '+calls.proof);
  await p.waitForTimeout(9300);assert.equal(await p.locator('.dd-vo-view').count(),1,'still open before 10s');
  await p.waitForTimeout(1200);assert.equal(await p.locator('.dd-vo-view').count(),0,'auto-closed after 10s');
  await p.waitForTimeout(300);
  assert.equal((await p.locator('.dd-vo-label').allTextContents()).join(),'Opened,Opened,Photo');
  const before=calls.open;await p.locator('.dd-vo-bubble').nth(1).click({force:true}).catch(()=>{});await p.waitForTimeout(300);assert.equal(calls.open,before,'opened bubble cannot be tapped again');
  console.log('PASS apk: opens once, image only, no buttons, auto-closes at 10s, then Opened');
  // sender: own view-once bubble never opens
  const mineBefore=calls.open;await p.locator('.dd-vo-bubble').last().click({force:true}).catch(()=>{});assert.equal(calls.open,mineBefore);
  // sending flow
  await p.locator('input[type=file]').first().setInputFiles({name:'a.jpg',mimeType:'image/jpeg',buffer:jpegBytes});
  await p.locator('.dd-vo-one').waitFor();assert.equal(await p.getByRole('button',{name:'View once',exact:true}).count(),1);assert.equal(await p.locator('.dd-vo-one').innerText(),'');
  await p.screenshot({path:'/tmp/vo-chip-off.png'});
  await p.locator('.dd-vo-one').click();await p.waitForTimeout(150);
  await p.screenshot({path:'/tmp/vo-chip-on.png'});
  await p.getByRole('button',{name:'Send message'}).click();await p.waitForTimeout(900);
  assert.equal(calls.upload.length,1,'photo went to the private store');
  const ins=calls.inserts.find(x=>x.view_once);assert.ok(ins&&ins.view_once===true&&ins.images.length===0&&!ins.body,'chat row has flag only '+JSON.stringify(ins));
  console.log('PASS send: chip, private upload, row has no image');
 }
 assert.deepEqual(errors,[]);await p.close();
}
await b.close();
