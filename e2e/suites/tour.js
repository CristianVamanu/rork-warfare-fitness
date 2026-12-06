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
  for (const plat of ['web','android','ios']) {
    // A: a new member lands on Home with the video unseen.
    let u=await mk({membership:member()}); let p=await open(b,u,UAS[plat]);
    await video(p).waitFor({timeout:60000});
    let o=await overlap(p,7000);
    ok(`${plat} A: video opens first and the tour stays away while it is open`, o.sawV && !o.sawT, JSON.stringify(o));
    await p.locator('button:has-text("Let\'s Go")').click();
    await tour(p).waitFor({timeout:20000}).catch(()=>{});
    ok(`${plat} A: tour starts after Let's Go, video gone`, await tour(p).count()===1 && await video(p).count()===0 && /Welcome to Warfare Fitness/.test(await tour(p).innerText()));
    await p.screenshot({path:`tour-${plat}-after.png`});
    await p.locator('.wf-tour-next').click(); await p.waitForTimeout(600);
    ok(`${plat} A: tour moves on (step 2)`, /2 \/ 11/.test(await tour(p).innerText()));
    ok(`${plat} A: no page errors`, p.errs.length===0, p.errs.join(' | '));
    await p.context().close();
    // B: the reported case. Just paid; the membership arrives a few seconds after Home is up.
    u=await mk({}); p=await open(b,u,UAS[plat],()=>{ try{ sessionStorage.setItem('wf:justPaidAt', String(Date.now())); }catch{} });
    const sampler=overlap(p,16000);
    await p.waitForTimeout(4000);
    await patch(`users/${u.uid}`,{membership:member()},['membership']);
    o=await sampler;
    ok(`${plat} B: paid, membership lands late: video shows, never together with the tour`, o.sawV && !o.both && !o.sawT, JSON.stringify(o));
    await p.locator('button:has-text("Let\'s Go")').click();
    await tour(p).waitFor({timeout:20000}).catch(()=>{});
    ok(`${plat} B: tour starts after Let's Go`, await tour(p).count()===1 && await video(p).count()===0);
    await p.context().close();
  }
  // C: the tour was already running when the video opened (membership granted mid-tour): it steps aside and comes back.
  await patch('config/membership',{enabled:false},['enabled']);
  let u=await mk({welcomeVideoSeenAt:new Date()}); let p=await open(b,u,null);
  await tour(p).waitFor({timeout:60000}).catch(()=>{});
  ok('C: seen the video already: tour starts by itself', await tour(p).count()===1);
  await p.context().close();
  // D: no video configured at all.
  await fetch(`${FS}/system/config?updateMask.fieldPaths=videoGreetingUrl`,{method:'PATCH',headers:H,body:JSON.stringify({fields:{}})});
  u=await mk({membership:member()}); p=await open(b,u,null);
  await tour(p).waitFor({timeout:60000}).catch(()=>{});
  ok('D: no welcome video set: tour starts by itself, no video', await tour(p).count()===1 && await video(p).count()===0);
  await p.context().close();
  await patch('config/membership',{enabled:true},['enabled']);
  console.log(`SUMMARY ${out.filter(Boolean).length}/${out.length}`);
  await b.close();
})().catch(e=>{ console.log('CRASH',String(e).slice(0,400)); process.exit(1); });
