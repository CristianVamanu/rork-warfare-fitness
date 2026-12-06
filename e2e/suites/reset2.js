const { chromium } = require('playwright');
const AUTH='http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1';
const out=[]; const ok=(n,c,x='')=>{out.push(c); console.log(`${c?'PASS':'FAIL'}  ${n}  ${x}`);};
const UAS={ desktop:null,
  iphone:'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
  android:'Mozilla/5.0 (Linux; Android 14; SM-S911B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36',
  'iphone-app':'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 WarfareFitnessNative' };
(async()=>{
  const b=await chromium.launch({args:['--no-proxy-server']});
  for (const [name,ua] of Object.entries(UAS)) {
    const email=`r2${Date.now()}@example.com`;
    await fetch(`${AUTH}/accounts:signUp?key=demo-key`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password:'OldPass12345',returnSecureToken:true})});
    await fetch(`${AUTH}/accounts:sendOobCode?key=demo-key`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({requestType:'PASSWORD_RESET',email})});
    const codes=(await (await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-warfare/oobCodes')).json()).oobCodes.filter(c=>c.email===email);
    const p=await (await b.newContext({viewport:name==='desktop'?{width:1280,height:800}:{width:393,height:800},bypassCSP:true,...(ua?{userAgent:ua,isMobile:true,hasTouch:true}:{})})).newPage();
    const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,160)));
    await p.goto(`http://localhost:3000/auth/action?mode=resetPassword&oobCode=${codes[codes.length-1].oobCode}`,{waitUntil:'domcontentloaded'});
    await p.waitForSelector('input[type=password]',{timeout:120000});
    const f=p.locator('input[type=password]'); await f.nth(0).fill('BrandNew67890'); await f.nth(1).fill('BrandNew67890'); await p.locator('button[type=submit]').click();
    await p.waitForSelector('text=Password updated.',{timeout:30000}).catch(()=>{});
    await p.waitForTimeout(3500);
    const t=(await p.evaluate(()=>document.body.innerText)).replace(/\s+/g,' '), url=p.url().replace('http://localhost:3000','');
    if (name==='iphone') { ok('iPhone browser: told to open the app, stays on the page', /Open the Warfare Fitness app and sign in with your new password/.test(t) && /auth\/action/.test(url) && await p.locator('[data-testid=open-app]').count()===0 && /Continue on the website instead/.test(t), url); await p.screenshot({path:'reset-iphone.png'}); }
    else if (name==='android') ok('Android browser: told to open the app, with an Open the app button', /Open the Warfare Fitness app and sign in/.test(t) && /auth\/action/.test(url) && (await p.locator('[data-testid=open-app]').getAttribute('href')||'').startsWith('intent://warfarefitness.com/login'), url);
    else ok(`${name}: goes on to sign in as before`, /\/login/.test(url), url);
    ok(`${name}: no page errors`, errs.length===0, errs.join(' | '));
    await p.context().close();
  }
  const r=await fetch('http://localhost:3000/.well-known/apple-app-site-association'); ok('iPhone link file: not served while no Team ID is configured (test server)', r.status===404, String(r.status));
  console.log(`SUMMARY ${out.filter(Boolean).length}/${out.length}`); await b.close();
})().catch(e=>{ console.log('CRASH',String(e).slice(0,300)); process.exit(1); });
