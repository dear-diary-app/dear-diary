import{chromium}from'playwright-core';import assert from'node:assert/strict';
import{readFileSync}from'node:fs';
// Story ring seen-state: opening a story once marks it seen (ring uncolors), and with several
// stories the ring tap opens the first UNSEEN one. Mocked backend, synthetic users only.
const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});
const JOY='11111111-1111-4111-8111-111111111111',ARU='22222222-2222-4222-8222-222222222222';
const SEEN_KEY='dd-story-completed-'+JOY;
const img=readFileSync('/tmp/story-pink.jpg');
const hours=(h)=>new Date(Date.now()+h*3600000).toISOString(),ago=(h)=>new Date(Date.now()-h*3600000).toISOString();
const story=(ageH,expH)=>({user_id:ARU,created_at:ago(ageH),expires_at:hours(expH),song:null});
const keyOf=(s)=>s.user_id+'|post|'+s.expires_at;

async function openApp(p,{stories,seen}){
 const mediaCalls=[];
 await p.addInitScript(({k,v})=>{try{localStorage.setItem(k,JSON.stringify(v));}catch{}},{k:SEEN_KEY,v:seen});
 await p.route('**/auth/v1/token**',r=>r.fulfill({json:{access_token:'synthetic-token',refresh_token:'synthetic-refresh',expires_in:36000,token_type:'bearer',user:{id:JOY,aud:'authenticated',email:'synthetic@example.com'}}}));
 await p.route('**/rest/v1/**',r=>{
  const u=r.request().url();
  if(u.includes('post_stories'))return r.fulfill({json:stories});
  if(u.includes('stories')||u.includes('story_items'))return r.fulfill({json:[]});
  return r.fulfill({json:u.includes('diary_pin_status')?{hasPin:true,locked:false}:u.includes('profiles')?u.includes('select=username')?{username:'joydeep'}:[{id:JOY,username:'joydeep',display_name:'Joydeep'},{id:ARU,username:'aruba',display_name:'Aruba'}]:u.includes('app_settings')?{theme:'midnight'}:[]});
 });
 await p.route('**/functions/v1/**',r=>r.fulfill({json:{hasPin:true,locked:false,ok:true}}));
 await p.route('**/functions/v1/story-image**',r=>{mediaCalls.push(JSON.parse(r.request().postData()||'{}'));return r.fulfill({body:img,contentType:'image/jpeg'});});
 await p.route('**/realtime/**',r=>r.abort());
 await p.goto((process.env.TEST_ORIGIN||'http://127.0.0.1:5199')+'/dear-diary/');
 await p.getByLabel('Email',{exact:true}).fill('synthetic@example.com');
 await p.getByLabel('Password',{exact:true}).fill('synthetic-only');
 await p.getByRole('button',{name:'Sign in',exact:true}).click();
 await p.getByRole('group',{name:'PIN keypad',exact:true}).waitFor();
 await p.keyboard.type('1234');
 return mediaCalls;
}
const ring=(p)=>p.getByRole('button',{name:"View Aruba's story"});
const seenList=(p)=>p.evaluate((k)=>JSON.parse(localStorage.getItem(k)||'[]'),SEEN_KEY);
const page=async()=>{const p=await b.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'});const errors=[];p.on('pageerror',e=>errors.push(e.message));return{p,errors};};

// Case 1: one story, opened and left early -> ring must uncolor after the single open.
{const{p,errors}=await page();
 const s1=story(2,20);const calls=await openApp(p,{stories:[s1],seen:[]});
 await ring(p).waitFor();
 assert.match(await ring(p).getAttribute('class'),/has-story/,'ring starts colored');
 await p.screenshot({path:process.env.SHOT_DIR+'/ring-one-colored.png'});
 await ring(p).click();
 await p.getByLabel('Story viewer').waitFor();
 await p.getByLabel('Story 1 of 1').waitFor();
 await p.screenshot({path:process.env.SHOT_DIR+'/ring-one-viewer.png'});
 assert.equal(calls.length,1);assert.equal(calls[0].expires,s1.expires_at);
 await p.getByLabel('Back from story').click(); // leave without watching to the end
 await p.getByLabel('Story viewer').waitFor({state:'detached'});
 assert.doesNotMatch(await ring(p).getAttribute('class')||'',/has-story/,'ring uncolors after one open');
 assert.deepEqual(await seenList(p),[keyOf(s1)],'story marked seen on open');
 await p.screenshot({path:process.env.SHOT_DIR+'/ring-one-seen.png'});
 assert.deepEqual(errors,[]);await p.close();}

// Case 2: two stories, first already seen -> ring stays colored and tap opens the second (unseen) story.
{const{p,errors}=await page();
 const s1=story(4,20),s2=story(1,23);const calls=await openApp(p,{stories:[s1,s2],seen:[keyOf(s1)]});
 await ring(p).waitFor();
 assert.match(await ring(p).getAttribute('class'),/has-story/,'ring stays colored for the unseen second story');
 await p.screenshot({path:process.env.SHOT_DIR+'/ring-two-colored.png'});
 await ring(p).click();
 await p.getByLabel('Story viewer').waitFor();
 await p.getByLabel('Story 2 of 2').waitFor(); // opened the NEW story, not the first
 assert.equal(calls.length,1);assert.equal(calls[0].expires,s2.expires_at,'media loaded for the unseen second story');
 await p.screenshot({path:process.env.SHOT_DIR+'/ring-two-viewer-second.png'});
 await p.getByLabel('Back from story').click();
 await p.getByLabel('Story viewer').waitFor({state:'detached'});
 assert.doesNotMatch(await ring(p).getAttribute('class')||'',/has-story/,'ring uncolors once both are seen');
 assert.deepEqual(await seenList(p),[keyOf(s1),keyOf(s2)]);
 await p.screenshot({path:process.env.SHOT_DIR+'/ring-two-all-seen.png'});
 assert.deepEqual(errors,[]);await p.close();}

await b.close();
console.log('story-ring-seen: all assertions passed');
