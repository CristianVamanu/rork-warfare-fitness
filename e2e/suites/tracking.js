// What Meta is told: signups, checkout starts, trials and real sales. The pixel is replaced with a recorder; nothing leaves the machine.
const { chromium } = require('playwright');
const FS='http://127.0.0.1:8080/v1/projects/demo-warfare/databases/(default)/documents';
const AUTH='http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1';
const H={Authorization:'Bearer owner','Content-Type':'application/json'};
const V=(v)=> v===null?{nullValue:null}: v instanceof Date?{timestampValue:v.toISOString()}: typeof v==='string'?{stringValue:v}: typeof v==='boolean'?{booleanValue:v}: typeof v==='number'?(Number.isInteger(v)?{integerValue:String(v)}:{doubleValue:v}): Array.isArray(v)?{arrayValue:{values:v.map(V)}}:{mapValue:{fields:Object.fromEntries(Object.entries(v).map(([k,x])=>[k,V(x)]))}};
const F=(o)=>({fields:Object.fromEntries(Object.entries(o).map(([k,x])=>[k,V(x)]))});
const patch=(path,o,mask)=>fetch(`${FS}/${path}${mask?'?'+mask.map(m=>'updateMask.fieldPaths='+m).join('&'):''}`,{method:'PATCH',headers:H,body:JSON.stringify(F(o))});
const out=[]; const ok=(n,c,x='')=>{out.push(c); console.log(`${c?'PASS':'FAIL'}  ${n}  ${x}`);};
const REC="window.fbq=function(){const a=JSON.parse(sessionStorage.getItem('rec')||'[]');a.push([].slice.call(arguments));sessionStorage.setItem('rec',JSON.stringify(a))};";
async function ctx(b,accept=true){ const c=await b.newContext({viewport:{width:393,height:800},bypassCSP:true});
  await c.addInitScript((v)=>{ try{ localStorage.setItem('cookieConsent',v); localStorage.setItem('wf:tour-done:v1','1'); }catch{} },accept?'accepted':'rejected');
  // The inline pixel snippet queues until this "script" loads, which then records each call, late, as on a real phone.
  await c.route(/connect\.facebook\.net/,async r=>{ await new Promise(x=>setTimeout(x,1200)); r.fulfill({status:200,contentType:'application/javascript',body:`(()=>{const q=(window.fbq&&window.fbq.queue)||[];const old=[...q].map(a=>[].slice.call(a));${REC}old.forEach(a=>window.fbq.apply(null,a));})()`}); });
  await c.route(/googletagmanager|google-analytics|www\.facebook\.com/,r=>r.abort());
  const p=await c.newPage(); p.errs=[]; p.on('pageerror',e=>p.errs.push(String(e).slice(0,160))); return p; }
const seen=(p,n)=>p.evaluate((n)=>JSON.parse(sessionStorage.getItem('rec')||'[]').filter(a=>a[1]===n).map(a=>a[2]||null),n).catch(()=>[]);
async function waitSeen(p,n,ms=25000){ const end=Date.now()+ms; while(Date.now()<end){ const s=await seen(p,n); if(s.length) return s; await p.waitForTimeout(300);} return []; }
async function member(){ const email=`t${Date.now()}${Math.floor(Math.random()*1e4)}@example.com`, password='ShotPass12345';
  const su=await (await fetch(`${AUTH}/accounts:signUp?key=demo-key`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password,returnSecureToken:true})})).json();
  await patch(`users/${su.localId}`,{uid:su.localId,email,displayName:'Test',role:'user',onboardingComplete:true,createdAt:new Date(Date.now()-30*86400000),welcomeVideoSeenAt:new Date(),membership:{status:'active',expiresAt:new Date(Date.now()+20*86400000),source:'stripe'}});
  return {email,password}; }
async function login(p,u){ await p.goto('http://localhost:3000/login',{waitUntil:'domcontentloaded'}); await p.waitForSelector('input[type=email]',{timeout:120000});
  await p.fill('input[type=email]',u.email); await p.fill('input[type=password]',u.password); await p.locator('button[type=submit]').click(); await p.waitForURL(x=>/dashboard/.test(String(x)),{timeout:120000}); }
const returned=(p,sale)=>p.route('**/api/stripe/checkout-session**',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({status:'complete',paymentStatus:'paid',kind:'membership',granted:true,sale})}));
(async()=>{
  const b=await chromium.launch({args:['--no-proxy-server']});
  { const p=await ctx(b); await p.goto('http://localhost:3000/register',{waitUntil:'networkidle',timeout:120000});
    await p.fill('input[name=name]','Test Person'); await p.fill('input[name=email]',`r${Date.now()}@example.com`);
    for(const i of await p.locator('input[type=password]').all()) await i.fill('ShotPass12345');
    await p.fill('input[name=age]','30').catch(()=>{});
    const male=p.locator('button:text-is("Male"),label:has-text("Male")').first(); if(await male.count()) await male.click(); else await p.selectOption('select[name=sex]','male').catch(()=>{});
    await p.locator('input[type=checkbox]').first().check({force:true}).catch(()=>{});
    await p.locator('button[type=submit]').click();
    const s=await waitSeen(p,'CompleteRegistration',60000);
    ok('register page: the signup is reported', s.length===1, `n=${s.length} ${p.url()}`);
    ok('register page: still goes on to the quiz', /onboarding/.test(p.url()) || await p.waitForURL(/onboarding/,{timeout:60000}).then(()=>true,()=>false), p.url());
    await p.context().close(); }
  const u=await member();
  for(const [n,sale,ev,other,want] of [['free trial',{trial:true,value:0,currency:'GBP'},'StartTrial','Purchase',{value:0,currency:'GBP'}],['real payment',{trial:false,value:19.99,currency:'GBP'},'Purchase','StartTrial',{value:19.99,currency:'GBP'}]]){
    const p=await ctx(b); await login(p,u); await returned(p,sale);
    await p.goto('http://localhost:3000/checkout/complete?session_id=cs_test_abcdefgh1234',{waitUntil:'domcontentloaded'});
    await p.waitForURL(/dashboard/,{timeout:60000});
    const s=await waitSeen(p,ev); ok(`${n}: reported as ${ev} with the amount`, s.length===1 && JSON.stringify(s[0])===JSON.stringify(want), JSON.stringify(s));
    await p.reload({waitUntil:'domcontentloaded'}); await p.waitForTimeout(5000);
    ok(`${n}: never as ${other}, and not again after a reload`, (await seen(p,other)).length===0 && (await seen(p,ev)).length===1);
    ok(`${n}: no page errors`, p.errs.length===0, p.errs.join(' | '));
    await p.context().close(); }
  { const p=await ctx(b); await login(p,u); await p.route('**/api/stripe/plan-checkout',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({clientSecret:'cs_test_x_secret_y'})}));
    await p.route('**/api/stripe/publishable-key',r=>r.fulfill({status:200,contentType:'application/json',body:'{"key":"pk_test_x"}'})); await p.route(/js\.stripe\.com/,()=>{});
    await p.goto('http://localhost:3000/checkout?plan=vanguard&months=1',{waitUntil:'domcontentloaded'});
    const s=await waitSeen(p,'InitiateCheckout',60000); await p.waitForTimeout(3000);
    ok('opening checkout is reported once', s.length===1 && (await seen(p,'InitiateCheckout')).length===1);
    await p.context().close(); }
  { const p=await ctx(b); await login(p,u); await p.route('**/api/stripe/plan-checkout',r=>r.fulfill({status:400,contentType:'application/json',body:'{"error":"You already have an active membership."}'})); await p.route(/js\.stripe\.com/,()=>{});
    await p.goto('http://localhost:3000/checkout?plan=vanguard&months=1',{waitUntil:'domcontentloaded'}); await p.waitForSelector('text=already have an active',{timeout:60000}); await p.waitForTimeout(3000);
    ok('a refused checkout is not reported', (await seen(p,'InitiateCheckout')).length===0);
    await p.context().close(); }
  { const p=await ctx(b,false); await login(p,u); await returned(p,{trial:false,value:19.99,currency:'GBP'});
    await p.goto('http://localhost:3000/checkout/complete?session_id=cs_test_abcdefgh1234',{waitUntil:'domcontentloaded'}); await p.waitForURL(/dashboard/,{timeout:60000}); await p.waitForTimeout(5000);
    ok('cookies rejected: nothing is sent to Meta', await p.evaluate(()=>typeof window.fbq)==='undefined' && !(await p.evaluate(()=>sessionStorage.getItem('rec'))));
    await p.context().close(); }
  console.log(`SUMMARY ${out.filter(Boolean).length}/${out.length}`); await b.close(); process.exit(out.every(Boolean)?0:1);
})().catch(e=>{console.log('CRASH',e);process.exit(1)});
