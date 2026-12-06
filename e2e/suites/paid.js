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
  await fetch(`${FS}/system/config?updateMask.fieldPaths=videoGreetingUrl`,{method:'PATCH',headers:H,body:JSON.stringify({fields:{}})});
  const b=await chromium.launch({args:['--no-proxy-server']});
  const rec=()=>({status:'active',expiresAtMs:Date.now()+7*86400000,source:'google_play',store:'app_store',inStoreTrial:true});
  for (const plat of ['ios','android']) {
    // The store purchase: paid, the app is waiting, and its database connection is dead (as after the payment sheet).
    const u=await mk({welcomeVideoSeenAt:new Date(),signupPlatform:plat});
    const p=await open(b,u,UAS[plat],()=>{ try{ sessionStorage.setItem('wf:justPaidAt', String(Date.now())); localStorage.setItem('wf:tour-done:v1','1'); }catch{} });
    let syncCalls=0, answer='none';
    await p.route('**/api/revenuecat/sync',r=>{ syncCalls++; r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(answer==='active'?{status:'active',access:true,changed:true,membership:rec()}:{status:'none',access:false,changed:false})}); });
    await p.waitForSelector('text=setting up your access',{timeout:60000});
    ok(`${plat}: waiting screen shows while the server has not confirmed`, true);
    const cdp=await p.context().newCDPSession(p);
    await p.context().route(/127\.0\.0\.1:8080|localhost:8080/, ()=>{ /* never answered: a dead connection */ });
    await cdp.send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:-1,uploadThroughput:-1}); await p.waitForTimeout(400);
    await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
    const before=syncCalls; await p.waitForTimeout(9000);
    ok(`${plat}: the app keeps asking the server while it waits`, syncCalls-before>=1, `calls ${syncCalls}`);
    answer='active'; const t0=Date.now();
    await p.waitForSelector('text=setting up your access',{state:'detached',timeout:20000}).catch(()=>{});
    const took=Date.now()-t0;
    ok(`${plat}: the waiting screen is gone within seconds of the server's answer, with the database connection dead`, await p.locator('text=setting up your access').count()===0 && took<5000, `${took}ms`);
    await p.waitForTimeout(4000);
    ok(`${plat}: stays open (no paywall, no waiting card) while the connection is still dead`, await p.locator('text=setting up your access').count()===0 && await p.locator('text=Choose a Plan').count()===0 && await p.locator('text=still confirming').count()===0);
    // The connection comes back and the real document arrives.
    await p.context().unroute(/127\.0\.0\.1:8080|localhost:8080/);
    await patch(`users/${u.uid}`,{membership:{status:'active',expiresAt:new Date(Date.now()+7*86400000),source:'google_play',store:'app_store'}},['membership']);
    await p.waitForTimeout(6000);
    await p.waitForSelector('[data-tour="week"]',{timeout:30000}).catch(()=>{});
    ok(`${plat}: Home shows and stays open after the live profile catches up`, await p.locator('[data-tour="week"]').count()>0 && await p.locator('text=Choose a Plan').count()===0);
    await p.goto('http://localhost:3000/training',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(6000);
    ok(`${plat}: other member pages open too`, await p.locator('text=Choose a Plan').count()===0 && await p.locator('text=Membership required').count()===0);
    ok(`${plat}: no page errors`, p.errs.length===0, p.errs.join(' | '));
    await p.context().close();
  }
  // Website: back from card checkout, the server says complete and returns the record; the document has not reached the page.
  { const u=await mk({welcomeVideoSeenAt:new Date()});
    const p=await open(b,u,null,()=>{ try{ localStorage.setItem('wf:tour-done:v1','1'); }catch{} });
    await p.waitForSelector('text=Choose a Plan',{timeout:60000});
    await p.route('**/api/stripe/checkout-session**',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({status:'complete',paymentStatus:'paid',kind:'membership',granted:true,confirmed:{field:'membership',record:{status:'active',expiresAtMs:Date.now()+30*86400000,source:'stripe',planId:'vanguard'}}})}));
    await p.context().route(/127\.0\.0\.1:8080|localhost:8080/, ()=>{});
    const t0=Date.now();
    await p.goto('http://localhost:3000/checkout/complete?session_id=cs_test_abcdefgh1234',{waitUntil:'domcontentloaded'});
    await p.waitForURL(x=>/dashboard/.test(String(x)),{timeout:30000}).catch(()=>{});
    let sawWait=false, sawPlans=false; const end=Date.now()+7000;
    while(Date.now()<end){ sawWait=sawWait||await p.locator('text=setting up your access').count()>0; sawPlans=sawPlans||await p.locator('text=Choose a Plan').count()>0; await p.waitForTimeout(200); }
    ok('web: back from checkout with the database dead: on Home, never the waiting card or the plans', /dashboard/.test(p.url()) && !sawWait && !sawPlans, `${Date.now()-t0}ms ${p.url()} wait=${sawWait} plans=${sawPlans}`);
    await p.context().unroute(/127\.0\.0\.1:8080|localhost:8080/);
    await patch(`users/${u.uid}`,{membership:{status:'active',expiresAt:new Date(Date.now()+30*86400000),source:'stripe'}},['membership']);
    await p.waitForSelector('[data-tour="week"]',{timeout:30000}).catch(()=>{});
    ok('web: Home content shows once the connection is back', await p.locator('[data-tour="week"]').count()>0);
    await p.context().close(); }
  // A server answer without access must unlock nothing.
  { const u=await mk({welcomeVideoSeenAt:new Date()});
    const p=await open(b,u,UAS.ios,()=>{ try{ sessionStorage.setItem('wf:justPaidAt', String(Date.now())); }catch{} });
    await p.route('**/api/revenuecat/sync',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({status:'none',access:false,changed:false,membership:{status:'active'}})}));
    await p.waitForSelector('text=setting up your access',{timeout:60000}); await p.waitForTimeout(7000);
    ok('an answer without access unlocks nothing', await p.locator('[data-tour="week"]').count()===0);
    await p.context().close(); }
  console.log(`SUMMARY ${out.filter(Boolean).length}/${out.length}`);
  await b.close();
})().catch(e=>{ console.log('CRASH',String(e).slice(0,400)); process.exit(1); });
