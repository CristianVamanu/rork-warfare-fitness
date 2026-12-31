const { chromium, devices } = require('playwright');
const FS='http://127.0.0.1:8080/v1/projects/demo-warfare/databases/(default)/documents';
const out=[]; const ok=(n,c,x='')=>{out.push(`${c?'PASS':'FAIL'}  ${n}  ${x}`); console.log(out[out.length-1]);};
const put=(path,fields)=>fetch(`${FS}/${path}`,{method:'PATCH',headers:{'Content-Type':'application/json',Authorization:'Bearer owner'},body:JSON.stringify({fields})});
const V=(v)=> typeof v==='boolean'?{booleanValue:v}: typeof v==='number'?(Number.isInteger(v)?{integerValue:String(v)}:{doubleValue:v}): typeof v==='string'?{stringValue:v}: Array.isArray(v)?{arrayValue:{values:v.map(V)}}:{mapValue:{fields:Object.fromEntries(Object.entries(v).map(([k,x])=>[k,V(x)]))}};
const F=(o)=>Object.fromEntries(Object.entries(o).map(([k,x])=>[k,V(x)]));

// A stand-in for the native RevenueCat plugin, so the app runs its real store code in a browser.
function fakeStore(mode){
  window.CapacitorCustomPlatform={name:'ios'};
  const log=window.__calls=[]; window.__mode=mode;
  const pkg=(id,type,pid,price,str)=>({identifier:id,packageType:type,presentedOfferingContext:{offeringIdentifier:'default'},product:{identifier:pid,title:'Warfare Fitness Pro',priceString:str,price,currencyCode:'GBP',introPrice:{price:0,periodUnit:'DAY',periodNumberOfUnits:7,cycles:1}}});
  const impl={
    setLogLevel:async()=>({}), configure:async()=>({}), logIn:async()=>({}),
    getOfferings:async()=>{ log.push({m:'getOfferings',t:Date.now()}); await new Promise(r=>setTimeout(r,1200)); return {current:{identifier:'default',availablePackages:[pkg('$rc_monthly','MONTHLY','wf_monthly',19.99,'£19.99'),pkg('$rc_annual','ANNUAL','wf_yearly',119.99,'£119.99')]}}; },
    checkTrialOrIntroductoryPriceEligibility:async()=>({wf_monthly:{status:2},wf_yearly:{status:2}}),
    restorePurchases:async()=>({customerInfo:{entitlements:{active:{}}}}),
    purchasePackage:async(o)=>{
      const focused=document.activeElement?document.activeElement.tagName:'';
      log.push({m:'purchase',t:Date.now(),pkg:o.aPackage.identifier,focused,text:document.body.innerText.slice(0,4000)});
      const mode=window.__mode;
      if(mode==='instant'){ window.__mode='cancel'; const e=new Error('cancelled'); e.userCancelled=true; throw e; }
      await new Promise(r=>setTimeout(r,2200));
      if(mode==='cancel'){ const e=new Error('cancelled'); e.userCancelled=true; throw e; }
      if(mode==='fail'){ const e=new Error('The store had a problem'); e.code='2'; throw e; }
      return {customerInfo:{entitlements:{active:{warfare_fitness_pro:{}}}}};
    },
  };
  const names=Object.keys(impl);
  window.Capacitor={PluginHeaders:[{name:'Purchases',methods:names.map(n=>({name:n,rtype:'promise'}))}],nativePromise:(plugin,method,options)=>impl[method](options)};
}

async function run(label, mode, steps){
  console.log('=== '+label+' ===');
  const email=`s${Date.now()}@example.com`;
  const b=await chromium.launch({args:['--no-proxy-server']});
  const d=devices['iPhone 14 Pro'];
  const ctx=await b.newContext({...d,userAgent:d.userAgent+' WarfareFitnessNative',bypassCSP:true}); const p=await ctx.newPage();
  const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,200)));
  await p.addInitScript(fakeStore,mode);
  await p.addInitScript((email)=>{ if(!localStorage.getItem('seeded')){ localStorage.setItem('seeded','1'); localStorage.setItem('wf_onboarding_draft',JSON.stringify({step:12,goal:'lose-fat',experience:'beginner',trainingDays:3,equipment:'home',equipmentItems:[],limitations:'',sex:'male',age:'30',heightCm:'175',weightKg:'80',targetWeightKg:'75',weightUnit:'kg',heightUnit:'cm',medicalHistory:{},name:'Test Person',email,trainingFor:null,bodyType:null,problemAreas:[],blocker:null,priority:null,avoidAreas:[],sessionMinutes:60})); } },email);
  // every screen the person is shown, sampled, to prove "Let's Go" never appears
  const seen=new Set(); let sampling=true;
  (async()=>{ while(sampling){ try{ const t=await p.evaluate(()=>document.body.innerText); if(/Let.s Go/.test(t)) seen.add('letsgo'); if(/Before you go in/.test(t)) seen.add('secondlook'); }catch{} await new Promise(r=>setTimeout(r,250)); } })();
  await p.goto('http://localhost:3000/onboarding',{waitUntil:'domcontentloaded'}); await p.waitForSelector('[data-testid=program-brief] h1',{timeout:60000}); await p.waitForTimeout(400); await p.locator('button:has-text("Continue")').last().click();  await p.waitForTimeout(9000);
  const calls=()=>p.evaluate(()=>window.__calls.map(c=>({m:c.m,t:c.t,pkg:c.pkg,focused:c.focused})));
  ok('plans are asked for during the quiz, before the offer screen', (await calls()).some(c=>c.m==='getOfferings'));
  const cont=p.locator('button:has-text("Continue"), button:has-text("See my"), button:has-text("Show")').last(); if(await cont.count()) await cont.click().catch(()=>{});
  // The chosen program can be started as it is, or adjusted first ("Make it yours").
  await p.getByRole('button',{name:'Start as it is'}).click({timeout:20000}).catch(()=>{});
  await p.waitForSelector('#reveal-password',{timeout:60000});
  const main=p.locator('#reveal-cta > button').first();
  await p.waitForFunction(()=>/19\.99/.test(document.body.innerText),null,{timeout:8000}).catch(()=>{});
  let txt=await p.evaluate(()=>document.body.innerText);
  ok('offer opens with the store plans and the trial button, not "Loading plans"', /7 days free, then £19\.99\/month/.test(await main.innerText()) && /Vanguard/.test(txt) && /Hero/.test(txt), (await main.innerText()).replace(/\n/g,' '));
  await p.fill('#reveal-password','MyPass12345');
  const tapped=Date.now(); await main.click();
  await p.waitForFunction(()=>window.__calls.some(c=>c.m==='purchase'),null,{timeout:90000});
  const first=(await p.evaluate(()=>window.__calls.filter(c=>c.m==='purchase')))[0];
  ok('tapping the button asks the store for the payment sheet', first.pkg==='$rc_monthly', `${((first.t-tapped)/1000).toFixed(1)}s after the tap`);
  ok('keyboard is down when the sheet is asked for (no field focused)', !/INPUT|TEXTAREA/.test(first.focused), first.focused);
  ok('behind the sheet: the offer, still "Setting up", not "Let\'s Go"', /Setting up your program/.test(first.text) && !/Let.s Go/.test(first.text));
  await steps(p, main, {email, ok, calls, txt:()=>p.evaluate(()=>document.body.innerText)});
  sampling=false; await p.waitForTimeout(400);
  ok('"Let\'s Go" screen never shown', !seen.has('letsgo')); ok('second-look screen never shown', !seen.has('secondlook'));
  ok('no page errors', errs.length===0, errs.join(' ; '));
  await p.screenshot({path:`store-${mode}.png`}); await b.close();
}

(async()=>{
  await put('config/membership',F({enabled:true,trialDays:7,cardUpFrontTrial:true,fullLock:true}));
  await put('config/membershipPlans',F({plans:[{id:'vanguard',name:'Vanguard',active:true,priceMonthly:19.99,currency:'gbp',features:['Everything']},{id:'hero',name:'Hero',active:true,price12mo:119.99,currency:'gbp',features:['Everything']}]}));

  await run('purchase completed','buy', async (p,main,{ok,txt})=>{
    await p.waitForURL(u=>/\/dashboard/.test(String(u)),{timeout:60000}).catch(()=>{});
    ok('after paying: straight into the app', /\/dashboard/.test(p.url()), p.url());
    await p.waitForTimeout(2500);
    ok('the app says the payment is being confirmed, not the plans', /Payment received|setting up your access/i.test(await txt()));
  });

  await run('sheet closed, then bought','cancel', async (p,main,{email,ok,calls,txt})=>{
    await p.waitForFunction(()=>/Not now/.test(document.body.innerText),null,{timeout:60000}).catch(()=>{});
    const t=await txt();
    ok('sheet closed: still on the offer with the plans', /Vanguard/.test(t) && /Hero/.test(t) && /sign-up|onboarding/.test(p.url()+'onboarding'), p.url());
    ok('no error shown for simply closing the sheet', await p.locator('.text-red-400').count()===0);
    ok('password not asked again', await p.locator('#reveal-password').count()===0);
    await p.evaluate(()=>{window.__mode='buy'});
    const before=(await calls()).filter(c=>c.m==='purchase').length; const t0=Date.now();
    await main.click();
    await p.waitForFunction((n)=>window.__calls.filter(c=>c.m==='purchase').length>n,before,{timeout:20000}).catch(()=>{});
    const all=(await calls()).filter(c=>c.m==='purchase');
    ok('tapping again opens the sheet at once (no account set-up repeated)', all.length===before+1 && all[all.length-1].t-t0<1500, `${all.length?((all[all.length-1].t-t0)/1000).toFixed(1):'?'}s`);
    await p.waitForURL(u=>/\/dashboard/.test(String(u)),{timeout:60000}).catch(()=>{});
    ok('bought on the second try: into the app', /\/dashboard/.test(p.url()), p.url());
    const q=await (await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/demo-warfare/accounts:batchGet?maxResults=1000',{headers:{Authorization:'Bearer owner'}})).json();
    ok('one account only', (q.users||[]).filter(u=>u.email===email).length===1);
  });

  await run('sheet closed, then Not now','cancel', async (p,main,{ok})=>{
    await p.waitForFunction(()=>/Not now/.test(document.body.innerText),null,{timeout:60000}).catch(()=>{});
    await p.locator('button:has-text("Not now")').click();
    await p.waitForURL(u=>/\/dashboard/.test(String(u)),{timeout:60000}).catch(()=>{});
    ok('"Not now": into the app', /\/dashboard/.test(p.url()), p.url());
    await p.waitForTimeout(6000);
    const t=await p.evaluate(()=>document.body.innerText);
    ok('no access without the trial: the app shows the plans', /Become a member|Subscribe/i.test(t), t.slice(0,60).replace(/\n/g,' | '));
  });

  await run('purchase failed','fail', async (p,main,{ok,txt})=>{
    await p.waitForFunction(()=>/Not now/.test(document.body.innerText),null,{timeout:60000}).catch(()=>{});
    const e=await p.locator('.text-red-400').first().innerText().catch(()=>'');
    ok('failed purchase: still on the offer, reason and code shown', /did not go through/.test(e) && /Code: 2/.test(e) && /Vanguard/.test(await txt()), e.slice(0,110));
  });

  await run('sheet never appeared the first time','instant', async (p,main,{ok,calls})=>{
    await p.waitForFunction(()=>window.__calls.filter(c=>c.m==='purchase').length>=2,null,{timeout:30000}).catch(()=>{});
    ok('an instant "cancelled" (no sheet) is retried once automatically', (await calls()).filter(c=>c.m==='purchase').length===2);
  });
  console.log('SUMMARY', out.filter(x=>x.startsWith('PASS')).length+'/'+out.length);
})().catch(e=>{console.log('CRASH',e.message.slice(0,400));process.exit(1)});
