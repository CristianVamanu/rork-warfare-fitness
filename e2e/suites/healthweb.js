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
  const u=await mk({membership:member(),welcomeVideoSeenAt:new Date(),appTourSeenAt:new Date()});
  const d=new Date(); const key=(x)=>`${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,'0')}-${String(x.getDate()).padStart(2,'0')}`;
  await patch(`healthDays/${u.uid}_${key(d)}`,{date:key(d),source:'healthkit',steps:4321,sleepMinutes:400,weightKg:81.5,userId:u.uid});
  const p=await open(b,u,null);
  const calls=[]; p.on('request',q=>{ const m=/api\/health\/days\?dates=([^&]+)/.exec(q.url()); if(m) calls.push(decodeURIComponent(m[1]).split(',').length); });
  const go=async(path)=>{ await p.evaluate((x)=>window.next.router.push(x),path); await p.waitForURL(x=>String(x).includes(path),{timeout:60000}); await p.waitForTimeout(3500); };
  await p.goto('http://localhost:3000/dashboard',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(6000);
  const home=[...calls];
  await go('/body'); const body1=[...calls];
  const t=await p.evaluate(()=>document.body.innerText);
  await go('/dashboard'); await go('/body'); await go('/dashboard');
  console.log('RESULT '+JSON.stringify({homeLoad:home, afterBody:body1.slice(home.length), afterThreeMoreVisits:calls.slice(body1.length), totalRequests:calls.length, totalDocsRead:calls.reduce((a,x)=>a+x,0), bodyShowsWeight:/81\.5/.test(t)}));
  ok('Body screen shows the stored weight', /81\.5/.test(t));
  ok('no page errors', p.errs.length===0, p.errs.join(' | '));
  await b.close(); process.exit(out.every(Boolean)?0:1);
})();
