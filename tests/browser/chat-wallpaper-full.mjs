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
 await p.locator('.dd-home-diary-link').first().waitFor();
}
import fs from'node:fs';
const photo='data:image/jpeg;base64,'+fs.readFileSync('/tmp/port.jpg').toString('base64');
for(const [name,w,h,touch] of [['phone',390,844,true],['desktop',1440,900,false]]){
 const p=await b.newPage({viewport:{width:w,height:h},hasTouch:touch,isMobile:touch,reducedMotion:'reduce'});
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await openApp(p,JOY);
 await p.evaluate(([k,v])=>localStorage.setItem(k,JSON.stringify({background:'photo',photo:v})),['dd_chat_style_v1_'+JOY,photo]);
 await p.evaluate(()=>location.hash='/chat/thread');
 await p.locator('.dd-chat').waitFor();await p.waitForTimeout(900);
 const m=await p.evaluate(()=>{const c=document.querySelector('.dd-chat'),l=document.querySelector('.dd-chat-list'),h=document.querySelector('.dd-chat-head'),k=document.querySelector('.dd-chat-compose');const cs=getComputedStyle(c),ls=getComputedStyle(l);const R=e=>e.getBoundingClientRect();return{bgOnChat:cs.backgroundImage.includes('data:image'),bgOnList:ls.backgroundImage.includes('data:image'),headTop:R(h).top,headBottomEdge:R(k).bottom,chatBottom:R(c).bottom,headBlur:getComputedStyle(h,'::before').backdropFilter,hbm:getComputedStyle(h,'::before').maskImage,list:[R(l).top,R(l).bottom],chat:[R(c).top,R(c).bottom]}});
 console.log(name,JSON.stringify(m));
 if(touch){assert.ok(m.bgOnChat&&!m.bgOnList);assert.ok(m.headBlur.includes('blur'));}
 else{assert.ok(!m.bgOnChat&&m.bgOnList,'desktop unchanged');}
 const gk=await p.evaluate(()=>{const g=document.querySelector('.dd-gk-launch').getBoundingClientRect(),t=document.querySelector('.dd-chat-topics-toggle').getBoundingClientRect(),n=document.querySelector('.dd-contact-label h1').getBoundingClientRect();return{gkLeft:g.left,gkRight:g.right,gkW:g.width,gkH:g.height,sparkRight:t.right,nameRight:n.right,name:document.querySelector('.dd-contact-label h1').scrollWidth<=n.width+1}});console.log(name,JSON.stringify(gk));
 if(touch){assert.ok(gk.gkLeft>=gk.sparkRight-0.5,'GK right of sparkle');assert.ok(gk.name);}else{assert.ok(gk.gkLeft<gk.sparkRight,'desktop order unchanged');}
 if(touch){await p.evaluate(()=>{const l=document.querySelector('.dd-chat-list');l.innerHTML='';for(let i=0;i<14;i++){const r=document.createElement('div');r.className='dd-chat-row '+(i%2?'is-mine':'');r.innerHTML='<div class="dd-chat-msg" style="padding:12px 14px;border-radius:18px;max-width:75%;background:#fffaf5;color:#4a3b34">Sample message number '+i+' to show scrolling under the glass</div>';l.appendChild(r);}l.scrollTop=140;});await p.waitForTimeout(300);}
 await p.screenshot({path:'/tmp/wall-'+name+'.png'});
 assert.deepEqual(errors,[]);
 await p.close();
}
console.log('PASS wallpaper');
await b.close();
