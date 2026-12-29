const { chromium } = require('playwright');
const FS='http://127.0.0.1:8080/v1/projects/demo-warfare/databases/(default)/documents';
const AUTH='http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1';
const H={Authorization:'Bearer owner','Content-Type':'application/json'};
const V=(v)=> v===null?{nullValue:null}: typeof v==='string'?{stringValue:v}: typeof v==='boolean'?{booleanValue:v}: typeof v==='number'?(Number.isInteger(v)?{integerValue:String(v)}:{doubleValue:v}): Array.isArray(v)?{arrayValue:{values:v.map(V)}}:{mapValue:{fields:Object.fromEntries(Object.entries(v).map(([k,x])=>[k,V(x)]))}};
const F=(o)=>({fields:Object.fromEntries(Object.entries(o).map(([k,x])=>[k,V(x)]))});
const out=[]; const ok=(n,c,x='')=>{out.push(`${c?'PASS':'FAIL'}  ${n}  ${x}`); console.log(out[out.length-1]);};
// Playing a daily challenge: the timer on a pack counted in time (get ready, hold, pause, finish),
// the 3D demo on every exercise, and the celebration. env THEMES=a,b takes pictures only in those themes.
const DIR=process.argv[2]||'.';
const API=(u)=>`${FS}/${u}`;
(async()=>{
  const email=`cp${Date.now()}@example.com`, password='ShotPass12345';
  const su=await (await fetch(`${AUTH}/accounts:signUp?key=demo-key`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password,returnSecureToken:true})})).json();
  const uid=su.localId;
  await fetch(`${AUTH.replace('/v1','/v1/projects/demo-warfare')}/accounts:update`,{method:'POST',headers:H,body:JSON.stringify({localId:uid,emailVerified:true})});
  const TH=(process.env.THEMES||'obsidian').split(',');
  await fetch(API(`users/${uid}`),{method:'PATCH',headers:H,body:JSON.stringify(F({uid,email,displayName:'Tester',role:'member',onboardingComplete:true,emailVerified:true,welcomeVideoSeenAt:'x',appTourSeenAt:'x',membership:{status:'active'},createdAt:new Date().toISOString()}))});
  const mk=async(id,o)=>{ await fetch(API(`challenges/${id}`),{method:'PATCH',headers:H,body:JSON.stringify(F({status:'live',kind:'daily',days:30,restPasses:2,taskMode:'all',category:'Core',difficulty:'standard',resultType:'done',entryCount:1,xpReward:500,brief:'x',media:[],...o}))}); };
  const day=(n)=>new Date(Date.now()-n*864e5).toLocaleDateString('sv-SE');
  const join=async(id,daily)=>{ await fetch(API(`challenges/${id}/entries/${uid}`),{method:'PATCH',headers:H,body:JSON.stringify(F({challengeId:id,userId:uid,displayName:'Tester',status:'entered',enteredAt:new Date().toISOString(),daily}))}); };
  const T=Date.now(), P='p'+T, S='s'+T, A='a'+T, L='l'+T, C='c'+T;
  const pl=(sec)=>({id:'pl',title:'Plank',color:'teal',unit:'seconds',startMin:sec,startMax:sec,endMin:sec,endMax:sec});
  await mk(P,{title:'30-Day Plank',tasks:[pl(9)]}); await join(P,{startedOn:day(0),log:{}});
  await mk(S,{title:'Squat 90',tasks:[{id:'sq',title:'Squats',color:'red',unit:'reps',startMin:50,startMax:50,endMin:50,endMax:50}]}); await join(S,{startedOn:day(0),log:{}});
  await mk(A,{title:'Two a Day',tasks:[pl(4),{id:'pu',title:'Push-ups',color:'gold',unit:'reps',startMin:20,startMax:20,endMin:20,endMax:20}]}); await join(A,{startedOn:day(0),log:{}});
  await mk(L,{title:'Last Day',days:2,tasks:[pl(4)]}); await join(L,{startedOn:day(1),log:{1:{date:day(1),done:{pl:4}}}});
  await mk(C,{title:'75 Cold',tasks:[{id:'co',title:'Cold water',color:'blue',unit:'minutes',startMin:2,startMax:2,endMin:2,endMax:2}]}); await join(C,{startedOn:day(0),log:{}});
  const log=async(id,d,t)=>{ const e=(await (await fetch(API(`challenges/${id}/entries/${uid}`),{headers:H})).json()).fields; return e?.daily?.mapValue?.fields?.log?.mapValue?.fields?.[d]?.mapValue?.fields?.done?.mapValue?.fields?.[t]?.integerValue; };

  const b=await chromium.launch({args:['--no-proxy-server','--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
  const c=await b.newContext({viewport:{width:393,height:852},deviceScaleFactor:2,isMobile:true,hasTouch:true,bypassCSP:true});
  await c.addInitScript((ids)=>{try{ localStorage.setItem('wf:appTourDone','1'); localStorage.setItem('cookieConsent','accepted'); if(!localStorage.getItem('theme')) localStorage.setItem('theme','obsidian');
    for(const [id,start,d,t] of ids) localStorage.setItem(`wf.ch.open.${id}.${start}.${d}`,JSON.stringify(t)); }catch(e){}},[[P,day(0),1,['pl']],[S,day(0),1,['sq']],[A,day(0),1,['pl','pu']],[L,day(1),2,['pl']],[C,day(0),1,['co']]]);
  const p=await c.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,200)));
  const shot=(n)=>p.screenshot({path:`${DIR}/cp-${n}.png`});
  const go=async(id)=>{ await p.goto(`http://localhost:3000/community/challenges/${id}`,{waitUntil:'domcontentloaded'}); await p.waitForSelector('text=Leave challenge',{timeout:90000}); await p.addStyleTag({content:'nextjs-portal,[data-cookie-bar]{display:none!important}'}); await p.waitForTimeout(600); };
  const demo=()=>p.waitForFunction(()=>{const d=document.querySelector('[data-testid=pack-demo] .d3-canvas');return d&&getComputedStyle(d).opacity==='1'?d.getAttribute('aria-label'):null;},null,{timeout:45000}).then(h=>h.jsonValue(),()=>'no 3D');
  const phase=(x,ms=20000)=>p.waitForSelector(`[role=dialog][data-phase=${x}]`,{timeout:ms}).then(()=>true,()=>false);
  await p.goto('http://localhost:3000/login',{waitUntil:'domcontentloaded'}); await p.waitForSelector('input[type=email]',{timeout:90000});
  await p.fill('input[type=email]',email); await p.fill('input[type=password]',password); await p.locator('button[type=submit]').click(); await p.waitForURL(u=>/dashboard/.test(String(u)),{timeout:90000});

  for(const th of TH){
    await fetch(API(`userPreferences/${uid}`),{method:'PATCH',headers:H,body:JSON.stringify(F({theme:th}))}); await p.evaluate(t=>localStorage.setItem('theme',t),th);
    if(process.env.THEMES){ // pictures only
      await fetch(API(`challenges/${P}/entries/${uid}`),{method:'DELETE',headers:H}); await join(P,{startedOn:day(0),log:{}}); await go(P); await demo(); await shot(`${th}-card`);
      await p.getByRole('button',{name:'Start the timer'}).click(); await p.waitForTimeout(500); await p.getByRole('button',{name:'Start now'}).click(); await p.waitForTimeout(2300); await shot(`${th}-hold`);
      await p.getByRole('dialog',{name:'Day 1 done'}).waitFor({timeout:25000}); await p.waitForTimeout(700); await shot(`${th}-party`); ok(`${th}: pictures`,true); }
  }
  if(!process.env.THEMES){
    await go(P); let d=await demo(); ok('plank: the 3D demo is on the pack', /Plank/.test(d), d); await p.locator('[data-testid=pack-demo]').scrollIntoViewIfNeeded(); await shot('card');
    await p.evaluate(()=>scrollTo(0,0)); ok('plank: the timer button is on screen without scrolling', await p.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>/Start the timer/.test(x.textContent)).getBoundingClientRect();return b.bottom<innerHeight-110;}));
    ok('plank: the way in is the timer', await p.getByRole('button',{name:'Start the timer'}).count()===1 && await p.locator('button:has-text("Mark day")').count()===0);
    const t0=Date.now(); await p.getByRole('button',{name:'Start the timer'}).click();
    ok('timer: get ready comes first, from 10', await phase('ready') && ['10','9'].includes((await p.locator('[role=timer]').innerText()).trim())); await p.waitForTimeout(2450); await shot('ready');
    ok('timer: the hold starts by itself after 10 seconds', await phase('run') && Date.now()-t0>9000 && Date.now()-t0<16000, `${Date.now()-t0}ms`); await p.waitForTimeout(1500); await shot('hold');
    await p.getByRole('button',{name:/I dropped/}).click(); await phase('paused'); const a=await p.locator('[role=timer]').innerText(); await p.waitForTimeout(2200);
    ok('timer: a pause keeps the time left', a===await p.locator('[role=timer]').innerText() && Number(a)>0 && Number(a)<9, a); ok('timer: nothing is logged before the end', (await log(P,1,'pl'))===undefined);
    await p.getByRole('button',{name:/Carry on/}).click(); ok('timer: carrying on counts in from 3', await phase('ready') && Number(await p.locator('[role=timer]').innerText())<=3);
    await p.route('**/api/challenges/daily',r=>r.abort()); await phase('done',25000); await p.getByRole('button',{name:'Save it again'}).waitFor({timeout:15000}).catch(()=>{});
    ok('timer: a failed save can be tried again without a second plank', await p.getByRole('button',{name:'Save it again'}).count()===1 && (await log(P,1,'pl'))===undefined); await p.unroute('**/api/challenges/daily'); await p.getByRole('button',{name:'Save it again'}).click();
    const party=p.getByRole('dialog',{name:'Day 1 done'}); await party.waitFor({timeout:20000}).catch(()=>{}); await p.waitForTimeout(650); await shot('party'); const pt=(await party.innerText().catch(()=>'')).replace(/\s+/g,' ');
    ok('celebration: the day, what was done and how far along', /Day 1 done/i.test(pt) && /9 sec · Plank/.test(pt) && /1 of 30 days done/.test(pt) && /Day 2 opens tomorrow/.test(pt), pt); ok('the day is logged with the full time', (await log(P,1,'pl'))==='9');
    await party.getByRole('button',{name:'Done'}).click(); await p.waitForTimeout(700); ok('closing it leaves the finished day on screen', /Day 1 complete/i.test(await p.evaluate(()=>document.body.innerText)) && await p.getByRole('dialog').count()===0);
    await go(S); d=await demo(); ok('squats: the bodyweight squat is shown', /Bodyweight Squat/.test(d), d); await p.locator('[data-testid=pack-demo]').scrollIntoViewIfNeeded(); await shot('squat');
    ok('squats: no timer', await p.getByRole('button',{name:'Start the timer'}).count()===0); await p.getByRole('button',{name:'Mark day 1 done'}).click(); await p.getByRole('dialog',{name:'Day 1 done'}).waitFor({timeout:20000}); ok('squats: marking it done celebrates too', /50 squats/.test(await p.getByRole('dialog').innerText())); await p.keyboard.press('Escape'); await p.waitForTimeout(400); ok('Escape closes the celebration', await p.getByRole('dialog').count()===0);
    await go(A); await p.getByRole('button',{name:'Choose Plank'}).first().click(); await p.getByRole('button',{name:'Start the timer'}).click(); await p.getByRole('button',{name:'Start now'}).click();
    const pd=p.getByRole('dialog',{name:'Pack done'}); await pd.waitFor({timeout:20000}).catch(()=>{}); ok('two packs a day: the first says one is left', /1 more pack to finish day 1/.test(await pd.innerText().catch(()=>''))); await pd.getByRole('button',{name:'Next pack'}).click();
    await p.waitForTimeout(900); await p.getByRole('button',{name:'Next pack'}).click(); await p.waitForTimeout(600); await p.getByRole('button',{name:'Choose Push-ups'}).first().click(); await p.getByRole('button',{name:'Mark it done',exact:true}).click(); ok('two packs a day: the second finishes the day', await p.getByRole('dialog',{name:'Day 1 done'}).waitFor({timeout:20000}).then(()=>true,()=>false));
    await go(L); await p.getByRole('button',{name:'Start the timer'}).click(); await p.getByRole('button',{name:'Start now'}).click(); const fin=p.getByRole('dialog',{name:'Challenge complete'}); await fin.waitFor({timeout:20000}).catch(()=>{}); await p.waitForTimeout(700); await shot('finish'); const ft=(await fin.innerText().catch(()=>'')).replace(/\s+/g,' '); ok('last day: the whole challenge is celebrated with its XP', /Challenge complete/i.test(ft) && /\+500 XP/.test(ft) && /2 of 2/.test(ft), ft);
    await go(C); ok('cold water: a timer, no demo', await p.locator('[data-testid=pack-demo]').count()===0 && await p.getByRole('button',{name:'Start the timer'}).count()===1); await p.getByRole('button',{name:'Start the timer'}).click(); await p.getByRole('button',{name:'Start now'}).click(); await p.waitForTimeout(500); ok('cold water: counts down from 2 minutes', /^(2:00|1:5\d)$/.test((await p.locator('[role=timer]').innerText()).trim())); await p.getByRole('button',{name:'Stop the timer'}).click(); await p.waitForTimeout(600); ok('stopping logs nothing', (await log(C,1,'co'))===undefined && await p.getByRole('dialog').count()===0);
  }
  ok('no page errors', errs.length===0, errs.join(' ; '));
  await b.close(); const f=out.filter(x=>x.startsWith('FAIL')).length; console.log(f?`\n${f} FAILED`:`\nALL ${out.length} PASS`); process.exit(f?1:0);
})().catch(e=>{console.log('CRASH',e.message.slice(0,400));process.exit(1)});
