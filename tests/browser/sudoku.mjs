import{chromium}from'playwright-core';import assert from'node:assert/strict';
const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});
const JOY='11111111-1111-4111-8111-111111111111',ARU='22222222-2222-4222-8222-222222222222';
// A small in-test model of the sudoku RPC so the page can be driven end to end.
let match=null,version=0;
const nowIso=()=>new Date().toISOString();
function state(){
 if(!match)return{server_now:nowIso()};
 return{id:match.id,status:match.status,difficulty:match.difficulty,board:match.board,puzzle:match.puzzle,owners:match.owners,
  mistakes:match.mistakes,right_a:match.right_a,wrong_a:match.wrong_a,right_b:match.right_b,wrong_b:match.wrong_b,
  ms_a:match.ms_a,ms_b:match.ms_b,host:true,host_id:JOY,guest_id:ARU,winner:match.winner,started_at:match.started_at,
  ended_at:match.ended_at,version:match.version,server_now:nowIso(),messages:match.messages,solution:match.status==='finished'?match.solution:null};
}
async function boot(p){
 await p.route('**/auth/v1/token**',r=>r.fulfill({json:{access_token:'t',refresh_token:'r',expires_in:36000,token_type:'bearer',user:{id:JOY,aud:'authenticated',email:'s@example.com'}}}));
 await p.route('**/rest/v1/**',r=>{const u=r.request().url();
  if(u.includes('diary_pin_status'))return r.fulfill({json:{hasPin:true,locked:false}});
  if(u.includes('profiles'))return r.fulfill({json:u.includes('select=username')?{username:'joydeep'}:[{id:JOY,username:'joydeep',display_name:'Joydeep'},{id:ARU,username:'aruba',display_name:'Aruba'}]});
  if(u.includes('chat_status'))return r.fulfill({json:[{user_id:JOY,status:'Studying'}]});
  return r.fulfill({json:[]});});
 await p.route('**/rest/v1/rpc/sudoku',async r=>{
  const body=r.request().postDataJSON()||{};
  const a=body.p_action;
  if(a==='peek')return r.fulfill({json:state()});
  if(a==='create'){
   match={id:'m-1',status:'waiting',difficulty:body.p_difficulty,puzzle:body.p_puzzle,solution:body.p_solution,board:body.p_puzzle.slice(),
    owners:new Array(81).fill(0),mistakes:0,right_a:0,wrong_a:0,right_b:0,wrong_b:0,ms_a:0,ms_b:0,winner:null,started_at:null,ended_at:null,version:++version,messages:[]};
   return r.fulfill({json:state()});
  }
  if(a==='start'){match.status='playing';match.started_at=nowIso();match.version=++version;return r.fulfill({json:state()});}
  if(a==='place'){
   const i=body.p_cell,v=body.p_value;
   if(match.status!=='playing')return r.fulfill({status:400,json:{message:'The match has not started'}});
   if(match.puzzle[i]!==0||match.board[i]!==0)return r.fulfill({status:400,json:{message:'That cell is already filled'}});
   if(v===match.solution[i]){match.board[i]=v;match.owners[i]=1;match.right_a++;match.ms_a+=4000;}
   else{match.mistakes++;match.wrong_a++;match.ms_a+=3000;}
   if(match.mistakes>=3||match.board.every(x=>x!==0)){match.status='finished';match.ended_at=nowIso();match.winner=match.wrong_a<match.wrong_b?JOY:null;match.messages=[];}
   match.version=++version;return r.fulfill({json:state()});
  }
  if(a==='message'){
   if(match.status==='finished')return r.fulfill({status:400,json:{message:'This match is over'}});
   match.messages.push({id:crypto.randomUUID(),sender:JOY,body:body.p_body,created_at:nowIso()});
   return r.fulfill({json:state()});
  }
  if(a==='end'){match=null;return r.fulfill({json:{ended:true,server_now:nowIso()}});}
  return r.fulfill({status:400,json:{message:'Unknown action'}});
 });
 await p.route('**/functions/v1/**',r=>r.fulfill({json:{hasPin:true,locked:false,ok:true}}));
 await p.route('**/realtime/**',r=>r.abort());
 await p.goto('http://127.0.0.1:5199/dear-diary/');
 await p.getByLabel('Email',{exact:true}).fill('s@example.com');
 await p.getByLabel('Password',{exact:true}).fill('x');
 await p.getByRole('button',{name:'Sign in',exact:true}).click();
 await p.getByRole('group',{name:'PIN keypad',exact:true}).waitFor();
 await p.keyboard.type('1234');
 await p.locator('.dd-home-diary-link').first().waitFor();
}
const p=await b.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
const errors=[];p.on('pageerror',e=>errors.push('pageerror: '+e.message));p.on('console',m=>{if(m.type()!=='debug'&&m.type()!=='info')errors.push(m.type()+': '+m.text().slice(0,160));});
await boot(p);
// entry point from Home
const entry=p.getByRole('link',{name:'Play Sudoku together'});
console.log('home entry links:',await entry.count());
assert.ok(await entry.count()>0,'Home has the Sudoku entry');
await entry.click();
await p.locator('.dd-sudoku').waitFor();
await p.waitForTimeout(400);
await p.screenshot({path:'/downloads/shots-sudoku/1-start.png'});
// difficulty + start
await p.locator('.dd-sudoku-level').nth(1).click({force:true});
await p.waitForTimeout(300);
console.log('medium pressed:', await p.locator('.dd-sudoku-level').nth(1).getAttribute('aria-pressed'));
await p.locator('.dd-sudoku-go').click({force:true});
await p.waitForTimeout(1200);
console.log('after create:', (await p.locator('.dd-sudoku').innerText()).slice(0,220).replace(/\n/g,' | '));
await p.waitForTimeout(1500);
await p.locator('.dd-sudoku-waiting').waitFor();
console.log('waiting text:',JSON.stringify((await p.locator('.dd-sudoku-waiting').innerText()).replace(/\n/g,' | ')));
await p.screenshot({path:'/downloads/shots-sudoku/2-waiting.png'});
await p.locator('.dd-sudoku-wait-card .dd-btn-primary').click({force:true});
await p.locator('.dd-sudoku-board').waitFor();
await p.waitForTimeout(600);
const cells=await p.locator('.dd-sudoku-cell').count();
const givens=await p.locator('.dd-sudoku-cell.is-given').count();
console.log('cells',cells,'givens',givens);
assert.equal(cells,81,'full board');
assert.ok(givens>=27&&givens<=45,'a real puzzle with clues');
// place a wrong number, then a right one
const empty=await p.locator('.dd-sudoku-cell:not(.is-given)').first();
const idx=await p.evaluate(()=>{const els=[...document.querySelectorAll('.dd-sudoku-cell')];return els.findIndex(e=>!e.classList.contains('is-given'));});
const sol=match.solution[idx];
const counts=(bd)=>{const c=new Array(10).fill(0);bd.forEach(v=>{if(v)c[v]++;});return c;};
const pickWrong=(cellIdx)=>{const c=counts(match.board);for(let v=1;v<=9;v++)if(v!==match.solution[cellIdx]&&c[v]<9)return v;return 0;};
const wrong=pickWrong(idx);
for(let k=0;k<4;k++){
  await p.locator('.dd-sudoku-cell').nth(idx).evaluate(el=>el.click());
  await p.waitForTimeout(250);
  if(await p.locator('.dd-sudoku-key:not([disabled])').count())break;
}
await p.locator('.dd-sudoku-key').nth(wrong-1).evaluate(el=>el.click());
await p.waitForTimeout(400);
const mistakes=await p.locator('.dd-sudoku-mistakes span').innerText();
console.log('after wrong:',mistakes);
assert.ok(/1 of 3/.test(mistakes),'a wrong number counts a mistake');
for(let k=0;k<4;k++){
  await p.locator('.dd-sudoku-cell').nth(idx).evaluate(el=>el.click());
  await p.waitForTimeout(250);
  if(await p.locator('.dd-sudoku-key:not([disabled])').count())break;
}
await p.locator('.dd-sudoku-key').nth(sol-1).evaluate(el=>el.click());
await p.waitForTimeout(400);
const cellText=await p.locator('.dd-sudoku-cell').nth(idx).innerText();
const mineCells=await p.locator('.dd-sudoku-cell.is-mine').count();
console.log('correct placement:',cellText,'mine cells',mineCells);
assert.equal(Number(cellText),sol,'the right number lands on the board');
assert.ok(mineCells>=1,'my placements are marked as mine');
// chat
await p.getByLabel('Match message').fill('row 2 e help lagbe');
await p.locator('.dd-sudoku-chat button[type="submit"]').evaluate(el=>el.click());
await p.waitForTimeout(400);
const chat=await p.locator('.dd-sudoku-messages').innerText();
console.log('chat:',JSON.stringify(chat.replace(/\n/g,' | ')));
assert.ok(chat.includes('row 2 e help lagbe'),'chat message appears');
// leave a cell selected so the pad shows as active, then frame pad + chat together
const nextEmpty=await p.evaluate(()=>{const els=[...document.querySelectorAll('.dd-sudoku-cell')];return els.findIndex(e=>!e.classList.contains('is-given')&&!e.textContent.trim());});
if(nextEmpty>=0){await p.locator('.dd-sudoku-cell').nth(nextEmpty).evaluate(el=>el.click());await p.waitForTimeout(250);}
await p.evaluate(()=>{const pad=document.querySelector('.dd-sudoku-pad');if(pad)window.scrollTo(0,pad.getBoundingClientRect().top+window.scrollY-8);});
await p.waitForTimeout(300);
await p.screenshot({path:'/downloads/shots-sudoku/3-board.png'});
await p.evaluate(()=>window.scrollTo(0,document.body.scrollHeight));
await p.waitForTimeout(300);
await p.screenshot({path:'/downloads/shots-sudoku/5-bottom.png'});
// two more mistakes end the match
for(let k=0;k<2;k++){
  const i=await p.evaluate(()=>{const els=[...document.querySelectorAll('.dd-sudoku-cell')];return els.findIndex(e=>!e.classList.contains('is-given')&&!e.textContent.trim());});
  const w=pickWrong(i);
  for(let k=0;k<4;k++){
    await p.locator('.dd-sudoku-cell').nth(i).evaluate(el=>el.click());
    await p.waitForTimeout(250);
    if(await p.locator('.dd-sudoku-key:not([disabled])').count())break;
  }
  await p.locator('.dd-sudoku-key').nth(w-1).evaluate(el=>el.click());
  await p.waitForTimeout(500);
}
await p.locator('.dd-sudoku-result').waitFor();
const result=await p.locator('.dd-sudoku-result').innerText();
console.log('result:',JSON.stringify(result.replace(/\n/g,' | ')));
assert.ok(/played better|Even match/.test(result),'result names the better player');
assert.ok(/accuracy/i.test(result),'result shows accuracy');
assert.ok(/mistakes/i.test(result),'result shows mistakes');
const chatGone=await p.locator('.dd-sudoku-chat').count();
console.log('chat box after finish:',chatGone);
assert.equal(chatGone,0,'chat is gone once the match ends');
await p.locator('.dd-sudoku-result').scrollIntoViewIfNeeded();
await p.waitForTimeout(300);
await p.screenshot({path:'/downloads/shots-sudoku/4-result.png'});
await p.evaluate(()=>window.scrollTo(0,document.body.scrollHeight));
await p.waitForTimeout(300);
await p.screenshot({path:'/downloads/shots-sudoku/6-result-bottom.png'});
// play again creates a fresh match
await p.locator('.dd-sudoku-result-actions .dd-btn-primary').scrollIntoViewIfNeeded();
await p.locator('.dd-sudoku-result-actions .dd-btn-primary').evaluate(el=>el.click());
await p.locator('.dd-sudoku-waiting').waitFor();
await p.getByRole('button',{name:'Start the match'}).click();
await p.locator('.dd-sudoku-board').waitFor();
await p.waitForTimeout(400);
console.log('fresh match mistakes:',await p.locator('.dd-sudoku-mistakes span').innerText());
console.log('errors:',errors.length?errors:'none');
await b.close();
console.log('PASS sudoku page');
