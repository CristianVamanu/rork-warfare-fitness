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
  await patch('config/membership',{enabled:true,fullLock:true,trialDays:7,cardUpFrontTrial:true,paidTrialEnabled:false},['enabled','fullLock','trialDays','cardUpFrontTrial','paidTrialEnabled']);
  const b=await chromium.launch({args:['--no-proxy-server']});
  const u=await mk({membership:member(),welcomeVideoSeenAt:new Date(),appTourSeenAt:new Date()});
  const sched=[{label:'Push',isRest:false,exercises:[{id:'d0e0',name:'Push Up',sets:3,reps:10,restSeconds:60}]},...Array(6).fill({label:'Rest',isRest:true,exercises:[]})];
  const prog=(name,owner)=>({name,description:'Built by you.',level:'intermediate',goal:'general',weeks:8,daysPerWeek:1,schedule:sched,exercises:sched[0].exercises,createdBy:owner,ownerId:owner,visibility:'personal',isPublic:false});
  const A=`pa${Date.now()}`, B=`pb${Date.now()}`, T=`pt${Date.now()}`;
  await patch(`programs/${A}`,prog('My Fat Loss Plan',u.uid)); await patch(`programs/${B}`,prog('My Current Plan',u.uid)); await patch(`programs/${T}`,prog('Someone Elses Plan','other-user'));
  await patch(`users/${u.uid}`,{activeProgram:{programId:B,startDate:new Date().toISOString(),currentWeek:1,completedDays:[]}},['activeProgram']);
  const exists=async(id)=>(await fetch(`${FS}/programs/${id}`,{headers:H})).status===200;
  const p=await open(b,u,null);
  await p.goto('http://localhost:3000/training',{waitUntil:'domcontentloaded'});
  await p.waitForSelector('text=My built programs',{timeout:90000}); await p.waitForTimeout(2500);
  await p.addStyleTag({content:'nextjs-portal,[data-cookie-bar]{display:none!important}'});
  let t=await p.evaluate(()=>document.body.innerText);
  ok('list shows only this account\'s built programs, each with Delete', /My Fat Loss Plan/.test(t) && /My Current Plan/.test(t) && !/Someone Elses Plan/.test(t) && await p.locator('[data-testid=delete-built]').count()===2);
  await p.screenshot({path:'built-delete.png'});
  let asked=''; p.on('dialog',d=>{ asked=d.message(); d.accept(); });
  // the current program: refused with a reason, nothing deleted
  await p.locator('div:has(> a[href="/training/build?id='+B+'"]) [data-testid=delete-built]').click(); await p.waitForTimeout(1500);
  ok('current program: not deleted, told to switch first', await exists(B) && /current program/i.test(await p.evaluate(()=>document.body.innerText)));
  await p.locator('div:has(> a[href="/training/build?id='+A+'"]) [data-testid=delete-built]').click();
  let parts={}, took=0;
  for(let k=0;k<30;k++){ await p.waitForTimeout(1000); took=k+1; t=await p.evaluate(()=>document.body.innerText);
    parts={asked:/Delete "My Fat Loss Plan"/.test(asked), goneFromDb:!(await exists(A)), goneFromList:!/My Fat Loss Plan/.test(t), currentKept:/My Current Plan/.test(t)};
    if(Object.values(parts).every(Boolean)) break; }
  ok('other built program: asks first, then deleted and gone from the list', Object.values(parts).every(Boolean), JSON.stringify(parts)+` after ${took}s`);
  ok('the other member\'s program is untouched', await exists(T));
  const r=await fetch(`http://localhost:3000/api/programs/custom?id=${T}`,{method:'DELETE',headers:{Authorization:`Bearer ${await p.evaluate(async()=>{ const dbs=await indexedDB.databases(); return ''; })}`}});
  ok('no page errors', p.errs.length===0, p.errs.join(' | '));
  await p.context().close();
  console.log(`SUMMARY ${out.filter(Boolean).length}/${out.length}`);
  await b.close();
})().catch(e=>{ console.log('CRASH',String(e).slice(0,400)); process.exit(1); });
