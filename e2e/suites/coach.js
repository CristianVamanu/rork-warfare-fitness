// The coach's side of 1:1 coaching: what a trainer can do for their own clients, what they cannot do for anyone
// else, and how a coaching client reaches their coach. Everything a trainer changes goes through /api/coach/*.
const { chromium } = require('playwright');
const FS='http://127.0.0.1:8080/v1/projects/demo-warfare/databases/(default)/documents';
const AUTH='http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1';
const APP='http://localhost:3000';
const H={Authorization:'Bearer owner','Content-Type':'application/json'};
const V=(v)=> v===null?{nullValue:null}: v instanceof Date?{timestampValue:v.toISOString()}: typeof v==='string'?{stringValue:v}: typeof v==='boolean'?{booleanValue:v}: typeof v==='number'?(Number.isInteger(v)?{integerValue:String(v)}:{doubleValue:v}): Array.isArray(v)?{arrayValue:{values:v.map(V)}}: {mapValue:{fields:Object.fromEntries(Object.entries(v).map(([k,x])=>[k,V(x)]))}};
const F=(o)=>({fields:Object.fromEntries(Object.entries(o).map(([k,x])=>[k,V(x)]))});
const patch=(path,o,mask)=>fetch(`${FS}/${path}${mask?'?'+mask.map(m=>'updateMask.fieldPaths='+m).join('&'):''}`,{method:'PATCH',headers:H,body:JSON.stringify(F(o))});
const get=async(path)=>{ const r=await fetch(`${FS}/${path}`,{headers:H}); return r.ok?(await r.json()).fields:null; };
const list=async(coll,field,val)=>{ const q=await (await fetch(FS+':runQuery',{method:'POST',headers:H,body:JSON.stringify({structuredQuery:{from:[{collectionId:coll}],where:{fieldFilter:{field:{fieldPath:field},op:'EQUAL',value:{stringValue:val}}}}})})).json(); return q.filter(x=>x.document).map(x=>x.document.fields); };
const out=[]; const ok=(n,c,x='')=>{out.push(c); console.log(`${c?'PASS':'FAIL'}  ${n}  ${x}`);};
async function mk(extra){ const email=`c${Date.now()}${Math.floor(Math.random()*1e4)}@example.com`, password='ShotPass12345';
  const su=await (await fetch(`${AUTH}/accounts:signUp?key=demo-key`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password,returnSecureToken:true})})).json();
  await patch(`users/${su.localId}`,{uid:su.localId,email,displayName:'Member',role:'user',onboardingComplete:true,createdAt:new Date(Date.now()-30*86400000),welcomeVideoSeenAt:new Date(),appTourSeenAt:new Date(),membership:{status:'active',expiresAt:new Date(Date.now()+20*86400000),source:'stripe'},...extra});
  await patch(`userPreferences/${su.localId}`,{theme:'signature'});
  return {email,password,uid:su.localId,token:su.idToken}; }
const api=async(u,path,body)=>{ const r=await fetch(APP+path,{method:body===undefined?'GET':'POST',headers:{Authorization:'Bearer '+u.token,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})}); let j={}; try{ j=await r.json(); }catch{} return {s:r.status,j}; };
const asUser=(u)=>({Authorization:'Bearer '+u.token,'Content-Type':'application/json'});
async function open(b,u){ const c=await b.newContext({viewport:{width:393,height:800},isMobile:true,hasTouch:true,bypassCSP:true}); const p=await c.newPage(); p.errs=[]; p.on('pageerror',e=>p.errs.push(String(e).slice(0,160)));
  await p.goto(APP+'/login',{waitUntil:'domcontentloaded',timeout:240000}); await p.waitForSelector('input[type=email]',{timeout:120000});
  await p.fill('input[type=email]',u.email); await p.fill('input[type=password]',u.password); await p.locator('button[type=submit]').click();
  await p.waitForURL(x=>/dashboard/.test(String(x)),{timeout:120000});
  await p.addStyleTag({content:'nextjs-portal,[data-cookie-bar]{display:none!important}'}).catch(()=>{});
  return p; }

(async()=>{
  const owner=await mk({role:'admin',displayName:'Owner O'});
  await patch('system/config',{trainerId:owner.uid,installed:true},['trainerId','installed']);
  const trainer=await mk({role:'trainer',displayName:'Coach T'});
  const client=await mk({trainerId:trainer.uid,displayName:'Client C',coaching:{status:'active',planId:'p1',planName:'1:1'},activeProgram:{programId:'old-prog',programName:'Old',completedWorkouts:5,totalWorkouts:30,lastCompletedDayIndex:2}});
  const stranger=await mk({displayName:'Stranger S'});
  await patch('programs/coach-prog',{name:'Client Build',weeks:4,daysPerWeek:3,isPublic:false,visibility:'coaching'});
  await patch('programs/member-own',{name:'Stranger private plan',weeks:4,daysPerWeek:3,isPublic:false,visibility:'personal',ownerId:stranger.uid});
  await patch('config/coachingPlans',{plans:[{id:'p1',name:'1:1',priceMonthly:99,active:true,features:[]}]});

  // ── chat
  let r=await api(trainer,'/api/coach/conversation',{clientId:client.uid});
  ok('a trainer can open a chat with their own client', r.s===200 && !!r.j.conversationId, 'HTTP '+r.s);
  const conv=r.j.conversationId;
  r=await api(trainer,'/api/coach/conversation',{clientId:client.uid});
  ok('opening it again returns the same chat, not a second one', r.j.conversationId===conv);
  r=await api(trainer,'/api/coach/conversation',{clientId:stranger.uid});
  ok('but not with a member who is not their client', r.s===403, 'HTTP '+r.s);
  r=await api(trainer,'/api/coach/message',{conversationId:conv,text:'Welcome aboard'});
  const c1=await get(`conversations/${conv}`);
  ok('the trainer\'s message is saved and marked unread for the client', r.s===200 && c1.lastMessage.stringValue==='Welcome aboard' && c1.unreadByUser.booleanValue===true, 'HTTP '+r.s);
  r=await api(stranger,'/api/coach/message',{conversationId:conv,text:'hi'});
  ok('a member cannot send through the staff route', r.s===403, 'HTTP '+r.s);
  r=await api(client,'/api/coach/conversation',{});
  ok('a coaching client starting the chat lands in the chat with their own trainer', r.s===200 && r.j.conversationId===conv, 'HTTP '+r.s);
  r=await api(stranger,'/api/coach/conversation',{});
  ok('a member without coaching cannot start one', r.s===403, 'HTTP '+r.s);
  r=await fetch(`${FS}/conversations/${conv}/messages`,{method:'POST',headers:asUser(client),body:JSON.stringify(F({senderId:client.uid,senderName:'Client C',content:'Thanks coach',isFromAdmin:false,createdAt:new Date()}))});
  ok('the client can reply in it', r.status===200, 'HTTP '+r.status);

  // ── who is my coach
  r=await api(client,'/api/coach/mine');
  ok('the client is told who their coach is and can message them', r.j.coach?.name==='Coach T' && r.j.canMessage===true, JSON.stringify(r.j));
  r=await api(stranger,'/api/coach/mine');
  ok('a member with no coach is shown none', r.j.coach===null, JSON.stringify(r.j));
  const solo=await mk({displayName:'Solo',coaching:{status:'active',planId:'p1',planName:'1:1'}});
  r=await api(solo,'/api/coach/mine');
  ok('a coaching client with no trainer assigned gets the owner as coach', r.j.coach?.name==='Owner O', JSON.stringify(r.j));

  // ── program, nutrition, goal
  r=await api(trainer,'/api/coach/client');
  ok('the trainer gets the programs they can assign', r.s===200 && r.j.programs.some(p=>p.id==='coach-prog' && p.oneToOne), 'HTTP '+r.s);
  ok('a program a member built for themselves is not offered to the coach', !r.j.programs.some(p=>p.id==='member-own'));
  r=await api(trainer,'/api/coach/client',{clientId:client.uid,action:'program',programId:'member-own'});
  ok('and cannot be assigned to someone else', r.s===404, 'HTTP '+r.s);
  r=await api(trainer,'/api/coach/client',{clientId:client.uid,action:'program',programId:'coach-prog'});
  let u=await get(`users/${client.uid}`);
  const ap=u.activeProgram.mapValue.fields, saved=u.programProgress?.mapValue.fields['old-prog']?.mapValue.fields;
  ok('setting a program moves the client onto it from the start', r.s===200 && ap.programId.stringValue==='coach-prog' && ap.completedWorkouts.integerValue==='0' && ap.totalWorkouts.integerValue==='12', JSON.stringify({s:r.s,tot:ap.totalWorkouts}));
  ok('and keeps their place in the program they left', saved && saved.completedWorkouts.integerValue==='5' && saved.lastCompletedDayIndex.integerValue==='2');
  r=await api(trainer,'/api/coach/client',{clientId:client.uid,action:'program',programId:'coach-prog'});
  ok('setting the same program again is refused, so progress is not reset', r.s===409, 'HTTP '+r.s);
  r=await api(trainer,'/api/coach/client',{clientId:client.uid,action:'nutrition',calories:2200,protein:160,carbs:230,fat:70,coachNotes:'Protein first'});
  u=await get(`users/${client.uid}`);
  ok('a nutrition plan is saved and becomes the daily targets', r.s===200 && u.assignedNutritionPlan.mapValue.fields.calories.integerValue==='2200' && u.goals.mapValue.fields.protein.integerValue==='160', 'HTTP '+r.s);
  r=await api(trainer,'/api/coach/client',{clientId:client.uid,action:'nutrition',calories:100,protein:1,carbs:1,fat:1});
  ok('a nonsense nutrition plan is refused', r.s===400, 'HTTP '+r.s);
  r=await api(trainer,'/api/coach/client',{clientId:client.uid,action:'goal',title:'Squat 100 kg',targetValue:100,unit:'kg'});
  const goals=await list('goals','userId',client.uid);
  ok('a goal is created for the client', r.s===200 && goals.length===1 && goals[0].title.stringValue==='Squat 100 kg' && goals[0].status.stringValue==='active', 'HTTP '+r.s);
  const notes=await list('notifications','userId',client.uid);
  ok('the client is told about each change', notes.length>=3, notes.map(n=>n.title.stringValue).join(' | '));
  for (const [name,body] of [['program',{action:'program',programId:'coach-prog'}],['nutrition',{action:'nutrition',calories:2000,protein:150,carbs:200,fat:60}],['goal',{action:'goal',title:'Do not allow'}]]) {
    r=await api(trainer,'/api/coach/client',{clientId:stranger.uid,...body});
    ok(`a trainer cannot set a ${name} for someone who is not their client`, r.s===403, 'HTTP '+r.s);
  }
  r=await api(stranger,'/api/coach/client',{clientId:client.uid,action:'goal',title:'Member tries'});
  ok('a member cannot use the coach actions at all', r.s===403, 'HTTP '+r.s);
  r=await api(owner,'/api/coach/client',{clientId:stranger.uid,action:'goal',title:'Owner sets a goal'});
  ok('the admin can act for any member', r.s===200, 'HTTP '+r.s);

  // ── the application review cannot be skipped
  r=await fetch(`${FS}/coachingApplications`,{method:'POST',headers:asUser(stranger),body:JSON.stringify(F({userId:stranger.uid,userName:'Stranger S',userEmail:stranger.email,planId:'p1',planName:'1:1',status:'approved'}))});
  ok('a member cannot create an application that is already approved', r.status===403, 'HTTP '+r.status);
  await patch(`coachingApplications/forged-${stranger.uid}`,{userId:stranger.uid,planId:'p1',planName:'1:1',status:'approved'});   // as if it had got in anyway
  r=await api(stranger,'/api/stripe/coaching-checkout',{userEmail:stranger.email,planId:'p1'});
  ok('and checkout refuses an approval that staff never made', r.s===403, 'HTTP '+r.s+' '+(r.j.error||''));
  r=await fetch(`${FS}/coachingApplications?documentId=real-${stranger.uid}`,{method:'POST',headers:asUser(stranger),body:JSON.stringify(F({userId:stranger.uid,userName:'Stranger S',userEmail:stranger.email,planId:'p1',planName:'1:1',status:'pending'}))});
  ok('a normal pending application is accepted', r.status===200, 'HTTP '+r.status);
  await new Promise(x=>setTimeout(x,1100));
  await patch(`coachingApplications/real-${stranger.uid}`,{status:'approved',reviewedBy:owner.uid},['status','reviewedBy']);
  r=await api(stranger,'/api/stripe/coaching-checkout',{userEmail:stranger.email,planId:'p1'});
  ok('and once staff approve it, checkout no longer blocks on the application', r.s!==403, 'HTTP '+r.s+' '+(r.j.error||''));

  // ── on screen
  const b=await chromium.launch();
  const p=await open(b,trainer);
  await p.goto(APP+'/coach',{waitUntil:'domcontentloaded',timeout:240000});
  await p.locator('button:has-text("Client C")').first().waitFor({timeout:180000});
  let t=await p.evaluate(()=>document.body.innerText);
  ok('the Coach tab lists the client, marked as 1:1 coaching, and not the stranger', /Client C/.test(t) && /1:1 coaching/.test(t) && !/Stranger S/.test(t));
  await p.locator('button:has-text("Client C")').first().click();
  await p.locator('[data-testid=client-actions]').waitFor({timeout:30000});
  t=await p.locator('[data-testid=client-actions]').innerText();
  ok('opening a client offers Message, Program, Nutrition and Goal', /Message/.test(t) && /Program/.test(t) && /Nutrition/.test(t) && /Goal/.test(t), t.replace(/\n/g,' '));
  await p.locator('[data-testid=client-actions] button:has-text("Message")').click();
  await p.locator('text=Welcome aboard').first().waitFor({timeout:60000}).catch(()=>{});
  t=await p.evaluate(()=>document.body.innerText);
  ok('Message opens the chat with that client, with the earlier messages', /Welcome aboard/.test(t) && /Thanks coach/.test(t));
  const box=p.locator('[role=dialog] input').last(); await box.fill('See you Monday'); await box.press('Enter');
  let sent=false; for(let i=0;i<30&&!sent;i++){ await p.waitForTimeout(500); sent=(await get(`conversations/${conv}`)).lastMessage.stringValue==='See you Monday'; }
  ok('a message typed by the trainer in the panel is delivered', sent);
  await p.screenshot({path:(process.argv[2]||'.')+'/coach-chat.png'});
  ok('no page errors for the trainer', p.errs.length===0, p.errs.join(' | '));

  const c=await open(b,client);
  await c.goto(APP+'/profile',{waitUntil:'domcontentloaded',timeout:240000});
  await c.locator('[data-testid=your-coach]').waitFor({timeout:180000});
  t=await c.locator('[data-testid=your-coach]').innerText();
  ok('the client\'s profile shows their coach by name with a Message button', /Coach T/.test(t) && /Message/.test(t), t.replace(/\n/g,' '));
  await c.locator('[data-testid=your-coach] button').click(); await c.waitForTimeout(4000);
  t=await c.evaluate(()=>document.body.innerText);
  ok('and Message opens the chat, showing the trainer\'s latest message', /See you Monday/.test(t));
  await c.screenshot({path:(process.argv[2]||'.')+'/coach-client.png'});
  ok('no page errors for the client', c.errs.length===0, c.errs.join(' | '));
  await b.close(); console.log(`\n${out.filter(Boolean).length}/${out.length} passed`); process.exit(out.every(Boolean)?0:1);
})().catch(e=>{ console.log('CRASH '+e.message); process.exit(1); });
