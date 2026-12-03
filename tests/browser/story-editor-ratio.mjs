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
const p=await b.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
const errors=[];p.on('pageerror',e=>errors.push(e.message));
await openApp(p,JOY);
await p.waitForTimeout(800);
for(const [name,w,h] of [['land',800,600],['port',600,900]]){
 await p.locator('input[type=file][accept*="image/jpeg"]').first().setInputFiles('/tmp/'+name+'.jpg');
 await p.locator('canvas[aria-label^="Photo story preview"]').waitFor();
 await p.waitForTimeout(700);
 const m=await p.evaluate(()=>{const c=document.querySelector('canvas[aria-label^="Photo story preview"]'),r=c.getBoundingClientRect();return{cw:c.width,ch:c.height,w:r.width,h:r.height,x:r.x,y:r.y}});
 console.log(name,JSON.stringify(m));
 assert.ok(Math.abs(m.cw/m.ch-w/h)<0.01,'canvas ratio matches photo');
 assert.ok(Math.abs(m.w/m.h-w/h)<0.02,'shown ratio matches photo');
 await p.screenshot({path:'/tmp/editor-'+name+'.png'});
 await p.getByRole('button',{name:'Aa Text'}).click();await p.waitForTimeout(300);await p.getByLabel('Story text').fill('Hello');await p.waitForTimeout(200);await p.screenshot({path:'/tmp/editor-'+name+'-text.png'});
 await p.keyboard.press('Escape');await p.waitForTimeout(200);
 await p.getByRole('button',{name:'Close photo story'}).click();await p.waitForTimeout(300);
}
assert.deepEqual(errors,[]);
console.log('PASS editor ratio');
await b.close();
