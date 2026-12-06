const { chromium } = require('playwright');
const FS='http://127.0.0.1:8080/v1/projects/demo-warfare/databases/(default)/documents';
const AUTH='http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1';
const H={Authorization:'Bearer owner','Content-Type':'application/json'};
const V=(v)=> v===null?{nullValue:null}: v instanceof Date?{timestampValue:v.toISOString()}: typeof v==='string'?{stringValue:v}: typeof v==='boolean'?{booleanValue:v}: typeof v==='number'?(Number.isInteger(v)?{integerValue:String(v)}:{doubleValue:v}): Array.isArray(v)?{arrayValue:{values:v.map(V)}}:{mapValue:{fields:Object.fromEntries(Object.entries(v).map(([k,x])=>[k,V(x)]))}};
const F=(o)=>({fields:Object.fromEntries(Object.entries(o).map(([k,x])=>[k,V(x)]))});
const patch=(path,o,mask)=>fetch(`${FS}/${path}${mask?'?'+mask.map(m=>'updateMask.fieldPaths='+m).join('&'):''}`,{method:'PATCH',headers:H,body:JSON.stringify(F(o))});
const out=[]; const ok=(n,c,x='')=>{out.push(c); console.log(`${c?'PASS':'FAIL'}  ${n}  ${x}`);};
const UAS={ web:null,
  android:'Mozilla/5.0 (Linux; Android 14; SM-S911B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36 WarfareFitnessNative',
  ios:'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 WarfareFitnessNative' };
const member=()=>({status:'active',expiresAt:new Date(Date.now()+20*86400000),source:'stripe'});
async function mk(extra){ const email=`t${Date.now()}${Math.floor(Math.random()*1e4)}@example.com`, password='ShotPass12345';
  const su=await (await fetch(`${AUTH}/accounts:signUp?key=demo-key`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password,returnSecureToken:true})})).json();
  await patch(`users/${su.localId}`,{uid:su.localId,email,displayName:'Cristian',role:'user',onboardingComplete:true,createdAt:new Date(Date.now()-30*86400000),...extra});
  await patch(`userPreferences/${su.localId}`,{theme:'signature'});
  return {email,password,uid:su.localId}; }
async function open(b,u,ua,init){ const c=await b.newContext({viewport:{width:393,height:800},isMobile:true,hasTouch:true,bypassCSP:true,...(ua?{userAgent:ua}:{})});
  if(init) await c.addInitScript(init);
  const p=await c.newPage(); p.errs=[]; p.on('pageerror',e=>p.errs.push(String(e).slice(0,160)));
  await p.goto('http://localhost:3000/login',{waitUntil:'domcontentloaded'}); await p.waitForSelector('input[type=email]',{timeout:120000});
  await p.fill('input[type=email]',u.email); await p.fill('input[type=password]',u.password); await p.locator('button[type=submit]').click();
  await p.waitForURL(x=>/dashboard/.test(String(x)),{timeout:120000});
  await p.addStyleTag({content:'nextjs-portal,[data-cookie-bar]{display:none!important}'}).catch(()=>{});
  return p; }
const video=(p)=>p.locator('[role=dialog]:has-text("Welcome to the Team")');
const tour=(p)=>p.locator('.wf-tour');
/** Samples for ms: true if the two were ever on screen together. */
async function overlap(p,ms){ const end=Date.now()+ms; let both=false, sawV=false, sawT=false; while(Date.now()<end){ const v=await video(p).count()>0, t=await tour(p).count()>0; sawV=sawV||v; sawT=sawT||t; if(v&&t) both=true; await p.waitForTimeout(150);} return {both,sawV,sawT}; }

(async()=>{
  const b=await chromium.launch();
  const u=await mk({membership:member(),welcomeVideoSeenAt:new Date(),appTourSeenAt:new Date(),stats:{streak:0,powerLevel:1,totalWorkouts:0,totalWeightLifted:0}});
  // two workouts in the history, so the full derivation has something to count
  for (const [i,ago] of [[1,2],[2,1]]) await patch(`events/st-w${i}-${u.uid}`,{userId:u.uid,type:'WORKOUT_COMPLETED',trainerId:'unknown',createdAt:new Date(Date.now()-ago*86400000),payload:{}});
  const p=await open(b,u,null);
  await p.goto('http://localhost:3000/dashboard',{waitUntil:'domcontentloaded'});
  const add=p.locator('button[aria-label="Add water"]:visible').first(); await add.waitFor({timeout:120000});
  const sc=async()=>{ const f=(await (await fetch(`${FS}/users/${u.uid}`,{headers:H})).json()).fields?.statsCache?.mapValue?.fields||{}; return Object.fromEntries(Object.entries(f).map(([k,v])=>[k,v.integerValue!==undefined?Number(v.integerValue):v.doubleValue!==undefined?Number(v.doubleValue):v.stringValue??'<t>'])); };
  const waterEvents=async()=>{ const q=await (await fetch(FS.replace('/documents','/documents:runQuery'),{method:'POST',headers:H,body:JSON.stringify({structuredQuery:{from:[{collectionId:'events'}],where:{fieldFilter:{field:{fieldPath:'userId'},op:'EQUAL',value:{stringValue:u.uid}}}}})})).json(); return q.filter(x=>x.document&&x.document.fields.type.stringValue==='WATER_LOGGED').map(x=>({name:x.document.name,ml:Number(x.document.fields.payload.mapValue.fields.amountMl.integerValue)})); };
  const settle=async(want)=>{ for(let i=0;i<40;i++){ const c=await sc(); if(c.waterToday===want) return c; await p.waitForTimeout(500);} return await sc(); };
  const today=await p.evaluate(()=>new Date().toLocaleDateString('sv-SE'));
  // first event of the day: full derivation
  await add.click(); let c=await settle(250);
  ok('first water entry today: everything derived (workout count, streak, water), and marked as fully derived today', c.waterToday===250 && c.totalWorkouts===2 && c.fullDate===today && c.cacheDate===today, JSON.stringify(c));
  const streakAfterFull=c.streak;
  // more entries: narrow path
  for(let i=0;i<3;i++){ await add.click(); await p.waitForTimeout(900); }
  c=await settle(1000); let ev=await waterEvents();
  ok('three more entries: the cached water equals the sum of the stored entries', c.waterToday===1000 && ev.reduce((a,x)=>a+x.ml,0)===1000, `cache=${c.waterToday} events=${ev.length}`);
  ok('the rest of the cache is untouched by a water entry (workouts, streak, calories, dates)', c.totalWorkouts===2 && c.streak===streakAfterFull && c.caloriesToday===0 && c.fullDate===today, JSON.stringify(c));
  // a burst
  await add.click({noWaitAfter:true}); await p.waitForTimeout(150);
  for(let i=0;i<4;i++){ await add.click({force:true,noWaitAfter:true}).catch(()=>{}); await p.waitForTimeout(350); }
  await p.waitForTimeout(4000); ev=await waterEvents(); const sum=ev.reduce((a,x)=>a+x.ml,0); c=await settle(sum);
  ok('after a quick burst of taps the cache still equals the stored entries', c.waterToday===sum && sum>=1250, `cache=${c.waterToday} sum=${sum} entries=${ev.length}`);
  // delete through the app: the cached total follows at once
  const rm=p.locator('button[aria-label="Remove water"]:visible').first();
  await rm.click(); let want=sum-250; c=await settle(want); ev=await waterEvents();
  ok('one entry deleted in the app: the cached total drops at once and equals what is stored', c.waterToday===want && ev.reduce((a,x)=>a+x.ml,0)===want, `cache=${c.waterToday} stored=${ev.reduce((a,x)=>a+x.ml,0)} entries=${ev.length}`);
  for(let i=0;i<2;i++){ await p.waitForTimeout(1200); await rm.click(); }
  want-=500; c=await settle(want); ev=await waterEvents();
  ok('two more deleted one after another: still equal to what is stored', c.waterToday===want && ev.reduce((a,x)=>a+x.ml,0)===want, `cache=${c.waterToday} stored=${ev.reduce((a,x)=>a+x.ml,0)} entries=${ev.length}`);
  ok('deleting changed nothing else in the cache (workouts, streak, calories, dates)', c.totalWorkouts===2 && c.streak===streakAfterFull && c.caloriesToday===0 && c.fullDate===today, JSON.stringify(c));
  // an entry deleted on another device (straight in the database), then one logged here
  await fetch(ev[0].name.replace(/^projects/,'http://127.0.0.1:8080/v1/projects'),{method:'DELETE',headers:H});
  await add.click(); want=want-ev[0].ml+250; c=await settle(want);
  ok('an entry removed elsewhere, then one logged here: the cache is the sum of what remains', c.waterToday===want, `cache=${c.waterToday} want=${want}`);
  // a meal stored today, deleted the way the app deletes it is covered by the unit tests; here: a stored meal counts, and removing water leaves it alone
  await patch(`events/st-meal-${u.uid}`,{userId:u.uid,type:'MEAL_LOGGED',trainerId:'unknown',createdAt:new Date(),payload:{calories:600,name:'Test meal'}});
  await rm.click(); want-=250; c=await settle(want);
  ok('removing water does not touch the calorie total', c.waterToday===want && c.caloriesToday===0, JSON.stringify(c));
  // a cache from before this change (no fullDate): next entry derives in full
  await patch(`users/${u.uid}`,{statsCache:{totalWorkouts:99,caloriesToday:5,waterToday:1,streak:42,cacheDate:today}},['statsCache']);
  await p.waitForTimeout(1500); await add.click(); c=await settle(want+250);
  ok('a cache without the "fully derived" mark is rebuilt in full: wrong values replaced, and the stored 600 kcal meal counted', c.waterToday===want+250 && c.totalWorkouts===2 && c.caloriesToday===600 && c.streak===2 && c.fullDate===today, JSON.stringify(c));
  ok('no page errors', p.errs.length===0, p.errs.join(' | '));
  await b.close(); console.log(`\n${out.filter(Boolean).length}/${out.length} passed`); process.exit(out.every(Boolean)?0:1);
})().catch(e=>{ console.log('CRASH '+e.message); process.exit(1); });
