const { chromium, devices } = require('playwright');
const FS='http://127.0.0.1:8080/v1/projects/demo-warfare/databases/(default)/documents';
const out=[]; const ok=(n,c,x='')=>{out.push(`${c?'PASS':'FAIL'}  ${n}  ${x}`); console.log(out[out.length-1]);};
const put=(path,fields)=>fetch(`${FS}/${path}`,{method:'PATCH',headers:{'Content-Type':'application/json',Authorization:'Bearer owner'},body:JSON.stringify({fields})});
const del=(path)=>fetch(`${FS}/${path}`,{method:'DELETE',headers:{Authorization:'Bearer owner'}});
const V=(v)=> typeof v==='boolean'?{booleanValue:v}: typeof v==='number'?(Number.isInteger(v)?{integerValue:String(v)}:{doubleValue:v}): typeof v==='string'?{stringValue:v}: Array.isArray(v)?{arrayValue:{values:v.map(V)}}:{mapValue:{fields:Object.fromEntries(Object.entries(v).map(([k,x])=>[k,V(x)]))}};
const F=(o)=>Object.fromEntries(Object.entries(o).map(([k,x])=>[k,V(x)]));
async function run(label, withPlans){
  console.log('=== '+label+' ===');
  if(withPlans){
    await put('config/membership',F({enabled:true,trialDays:7,cardUpFrontTrial:true,fullLock:true}));
    await put('config/membershipPlans',F({plans:[{id:'vanguard',name:'Vanguard',active:true,priceMonthly:19.99,currency:'gbp',features:['Everything']},{id:'hero',name:'Hero',active:true,price12mo:119.99,currency:'gbp',features:['Everything']}]}));
  } else { await del('config/membership'); await del('config/membershipPlans'); }
  const email=`f${Date.now()}@example.com`;
  const b=await chromium.launch({args:['--no-proxy-server']});
  const ctx=await b.newContext({...devices['Pixel 7'],bypassCSP:true}); const p=await ctx.newPage();
  const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,160)));
  await p.addInitScript((email)=>{ if(!localStorage.getItem('seeded')){ localStorage.setItem('seeded','1'); localStorage.setItem('wf_onboarding_draft',JSON.stringify({step:12,goal:'lose-fat',experience:'beginner',trainingDays:3,equipment:'home',equipmentItems:[],limitations:'',sex:'male',age:'30',heightCm:'175',weightKg:'80',targetWeightKg:'75',weightUnit:'kg',heightUnit:'cm',medicalHistory:{},name:'Test Person',email,trainingFor:null,bodyType:null,problemAreas:[],blocker:null,priority:null,avoidAreas:[],sessionMinutes:60})); } },email);
  await p.goto('http://localhost:3000/onboarding',{waitUntil:'domcontentloaded'}); await p.waitForSelector('[data-testid=program-brief] h1',{timeout:60000}); await p.waitForTimeout(400); await p.locator('button:has-text("Continue")').last().click();  await p.waitForTimeout(9000);
  const cont=p.locator('button:has-text("Continue"), button:has-text("See my"), button:has-text("Show")').last(); if(await cont.count()) await cont.click().catch(()=>{});
  // The chosen program can be started as it is, or adjusted first ("Make it yours").
  await p.getByRole('button',{name:'Start as it is'}).click({timeout:20000}).catch(()=>{});
  await p.waitForSelector('#reveal-password',{timeout:60000});
  await p.waitForTimeout(3000);
  let txt=await p.evaluate(()=>document.body.innerText);
  ok('offer screen: password field and button on the same page', await p.locator('#reveal-password').count()===1 && await p.locator('#reveal-cta button').count()>=1);
  if(withPlans){ ok('offer screen: both plans shown with prices', /Vanguard/.test(txt)&&/Hero/.test(txt)&&/19\.99/.test(txt)&&/119\.99/.test(txt)); ok('button never says Loading plans on the web', !/Loading plans/.test(txt)); }
  // empty password: stops
  const btn=p.locator('#reveal-cta button[type=button]').filter({hasNotText:/^$/}).last();
  const main=p.locator('#reveal-cta > button').first();
  console.log('BTN', (await main.innerText()).replace(/\n/g,' '));
  await main.click(); await p.waitForTimeout(600);
  ok('empty password: nothing created, field asks for it', /Set a password first/.test(await p.evaluate(()=>document.body.innerText)));
  await p.fill('#reveal-password','MyPass12345'); await main.click();
  if(!withPlans){
    await p.waitForURL(u=>/\/dashboard/.test(String(u)),{timeout:90000}).catch(()=>{});
    ok('nothing to pay: straight into the app, no "Let\'s Go" screen', /\/dashboard/.test(p.url()), p.url());
  } else {
    await p.waitForURL(u=>/\/checkout/.test(String(u)),{timeout:90000}).catch(()=>{});
    ok('card plan: straight from the offer to the payment page, no "Let\'s Go" screen', /\/checkout\?plan=vanguard/.test(p.url()), p.url());
  }
  const q=await (await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/demo-warfare/accounts:batchGet?maxResults=1000',{headers:{Authorization:'Bearer owner'}})).json();
  const me=(q.users||[]).find(u=>u.email===email);
  const d=me? (await (await fetch(`${FS}/users/${me.localId}`,{headers:{Authorization:'Bearer owner'}})).json()).fields||{} : {};
  ok('account saved with onboarding complete and a program enrolled', d.onboardingComplete?.booleanValue===true && !!d.activeProgram, me?me.localId:'no account');
  ok('no leftover "set a password later" flag', d.passwordPending===undefined);
  const si=await (await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password:'MyPass12345',returnSecureToken:true})})).json();
  ok('the password typed on the offer screen signs in', !!si.localId, si.error?.message||'');
  ok('no page errors', errs.length===0, errs.join(' ; '));
  await p.screenshot({path:`flow-${withPlans?'plans':'free'}.png`});
  await b.close();
}
(async()=>{ await run('nothing to pay', false); await run('card plans, checkout unavailable', true); console.log('SUMMARY', out.filter(x=>x.startsWith('PASS')).length+'/'+out.length); })().catch(e=>{console.log('CRASH',e.message.slice(0,300));process.exit(1)});
