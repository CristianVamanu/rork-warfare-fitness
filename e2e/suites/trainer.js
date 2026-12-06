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
  const u=await mk({membership:member(),welcomeVideoSeenAt:new Date(),appTourSeenAt:new Date(),trainerId:'tr-abc',displayName:'Cristian'});
  const p=await open(b,u,null);
  await p.goto('http://localhost:3000/dashboard',{waitUntil:'domcontentloaded'});
  const add=p.locator('button[aria-label="Add water"]:visible').first(); await add.waitFor({timeout:120000});
  const evs=async()=>{ const q=await (await fetch(FS.replace('/documents','/documents:runQuery'),{method:'POST',headers:H,body:JSON.stringify({structuredQuery:{from:[{collectionId:'events'}],where:{fieldFilter:{field:{fieldPath:'userId'},op:'EQUAL',value:{stringValue:u.uid}}}}})})).json(); return q.filter(x=>x.document).map(x=>x.document.fields.trainerId?.stringValue); };
  await add.click(); for(let i=0;i<30&&(await evs()).length<1;i++) await p.waitForTimeout(500);
  let e=await evs();
  ok('a logged entry is filed under the member\'s trainer, read from the local profile', e.length===1 && e[0]==='tr-abc', JSON.stringify(e));
  // staff move the member to another trainer: the app's local copy follows the server, so the next entry does too
  await patch(`users/${u.uid}`,{trainerId:'tr-new'},['trainerId']);
  await p.waitForTimeout(2500); await add.click(); for(let i=0;i<30&&(await evs()).length<2;i++) await p.waitForTimeout(500);
  e=await evs();
  ok('after the profile changes on the server, the next entry uses the new value (the local copy is live, not a snapshot)', e.length===2 && e.includes('tr-new'), JSON.stringify(e));
  ok('no page errors', p.errs.length===0, p.errs.join(' | '));
  await b.close(); console.log(`\n${out.filter(Boolean).length}/${out.length} passed`); process.exit(out.every(Boolean)?0:1);
})().catch(e=>{ console.log('CRASH '+e.message); process.exit(1); });
