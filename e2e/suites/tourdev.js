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
  await patch('system/config',{videoGreetingUrl:'http://localhost:3000/landing/none.mp4'},['videoGreetingUrl']);
  const b=await chromium.launch({args:['--no-proxy-server']});
  const usedDevice=()=>{ try{ localStorage.setItem('wf:tour-done:v1','1'); }catch{} };
  const field=async(uid,f)=>((await (await fetch(`${FS}/users/${uid}`,{headers:H})).json()).fields||{})[f];
  for (const plat of ['web','ios','android']) {
    // A NEW account on a phone/browser where the tour was already finished once (by anyone).
    let u=await mk({membership:member(),createdAt:new Date()}); let p=await open(b,u,UAS[plat],usedDevice);
    await video(p).waitFor({timeout:60000});
    await p.locator('button:has-text("Let\'s Go")').click();
    await tour(p).waitFor({timeout:15000}).catch(()=>{});
    ok(`${plat}: new account on a device that has seen the tour before: tour still starts after the video`, await tour(p).count()===1);
    if (await tour(p).count()) { await p.locator('.wf-tour-skip').first().click(); await p.waitForTimeout(2500); }
    ok(`${plat}: finishing or skipping is saved on the account`, !!(await field(u.uid,'appTourSeenAt')), JSON.stringify(await field(u.uid,'appTourSeenAt')||null));
    await p.context().close();
    // Same account, a different clean device: it does not play again.
    p=await open(b,u,UAS[plat]); await p.waitForSelector('[data-tour="week"]:visible',{timeout:60000}); await p.waitForTimeout(6000);
    ok(`${plat}: same account on another device: not shown again`, await tour(p).count()===0);
    await p.context().close();
  }
  // An existing member (account from before this change) on a device that has done the tour: left alone.
  let u=await mk({membership:member(),welcomeVideoSeenAt:new Date()}); let p=await open(b,u,null,usedDevice);
  await p.waitForSelector('[data-tour="week"]:visible',{timeout:60000}); await p.waitForTimeout(6000);
  ok('existing member, device already did the tour: not shown again', await tour(p).count()===0);
  await p.context().close();
  // Profile > Take the tour still works for an account that has seen it.
  u=await mk({membership:member(),welcomeVideoSeenAt:new Date(),appTourSeenAt:new Date(),createdAt:new Date()}); p=await open(b,u,null);
  await p.waitForSelector('[data-tour="week"]:visible',{timeout:60000}); await p.waitForTimeout(4000);
  const quiet=await tour(p).count()===0;
  await p.evaluate(()=>{ sessionStorage.setItem('wf:tour-start','1'); window.dispatchEvent(new Event('wf:tour-start')); });
  await tour(p).waitFor({timeout:10000}).catch(()=>{});
  ok('"Take the tour" from Profile still starts it on request', quiet && await tour(p).count()===1);
  ok('Home no longer shows the "Sharpen your plan" card', await p.locator('text=Sharpen your plan').count()===0);
  await p.context().close();
  await fetch(`${FS}/system/config?updateMask.fieldPaths=videoGreetingUrl`,{method:'PATCH',headers:H,body:JSON.stringify({fields:{}})});
  console.log(`SUMMARY ${out.filter(Boolean).length}/${out.length}`);
  await b.close();
})().catch(e=>{ console.log('CRASH',String(e).slice(0,400)); process.exit(1); });
