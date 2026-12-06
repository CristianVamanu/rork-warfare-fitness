const { chromium } = require('playwright');
const out=[]; const ok=(n,c,x='')=>{out.push(`${c?'PASS':'FAIL'}  ${n}  ${x}`); console.log(out[out.length-1]);};
const UA='Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148';
(async()=>{ const b=await chromium.launch({args:['--no-proxy-server']});
  const mk=async(vp,native)=>{ const c=await b.newContext({viewport:vp,deviceScaleFactor:2,isMobile:true,hasTouch:true,bypassCSP:true,userAgent:UA+(native?' WarfareFitnessNative':'')}); return c.newPage(); };
  // signed out, in the app: the member area sends you to the introduction
  let p=await mk({width:393,height:760},true); const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,200)));
  await p.goto('http://localhost:3000/dashboard?source=native',{waitUntil:'domcontentloaded'}); await p.waitForURL(u=>/\/welcome/.test(String(u)),{timeout:90000}).catch(()=>{});
  ok('app, signed out: opens the introduction', /\/welcome/.test(p.url()), p.url());
  await p.waitForSelector('[data-testid=intro-slides]',{timeout:60000}); await p.waitForTimeout(1500);
  const rm=()=>p.addStyleTag({content:'nextjs-portal{display:none!important}'});
  let t=await p.evaluate(()=>document.body.innerText);
  ok('cookie bar is showing and Get Started sits above it', await p.evaluate(()=>{const c=document.querySelector('[data-cookie-bar]'); const g=[...document.querySelectorAll('a')].find(a=>/Get Started/.test(a.innerText)); return !!c && g.getBoundingClientRect().bottom <= c.firstElementChild.getBoundingClientRect().top+1;}));
  ok('first slide, Sign In and Get Started', /Programs Built for You/.test(t) && /Sign In/.test(t) && /Get Started/.test(t));
  ok('light theme is on', await p.evaluate(()=>document.documentElement.classList.contains('light')));
  ok('no scrolling up/down or sideways on the page', await p.evaluate(()=>document.documentElement.scrollHeight<=innerHeight+1 && document.documentElement.scrollWidth<=innerWidth+1));
  await rm(); await p.screenshot({path:'intro-1.png'});
  for(let i=1;i<5;i++){ await p.evaluate((i)=>{const e=document.querySelector('[data-testid=intro-slides]'); e.scrollTo({left:i*e.clientWidth,behavior:'instant'});},i); await p.waitForTimeout(700); await rm(); await p.screenshot({path:`intro-${i+1}.png`}); }
  ok('swiping moves the dots to the last slide', (await p.locator('[role=tab][aria-selected=true]').getAttribute('aria-label'))==='Train With the Community');
  await p.locator('[role=tab]').nth(3).click(); await p.waitForTimeout(900);
  ok('tapping a dot goes to that slide', (await p.locator('[role=tab][aria-selected=true]').getAttribute('aria-label'))==='A Coach in Your Pocket');
  await p.locator('a:has-text("Get Started")').click(); await p.waitForSelector('input[aria-label="First name"]',{timeout:60000}).catch(()=>{});
  ok('Get Started opens the quiz, in the light theme', /\/onboarding/.test(p.url()) && await p.evaluate(()=>document.documentElement.classList.contains('light')), p.url());
  await p.goto('http://localhost:3000/welcome',{waitUntil:'domcontentloaded'}); await p.waitForSelector('a:has-text("Sign In")',{timeout:60000}); await p.locator('a:has-text("Sign In")').click(); await p.waitForURL(u=>/\/login/.test(String(u)),{timeout:60000}).catch(()=>{}); await p.waitForTimeout(1500);
  ok('Sign In opens the sign-in page, in the light theme', /\/login/.test(p.url()) && await p.evaluate(()=>document.documentElement.classList.contains('light')), p.url());
  await p.locator('[data-testid=auth-back]').click(); await p.waitForURL(u=>/\/welcome/.test(String(u)),{timeout:60000}).catch(()=>{});
  ok('back arrow on sign-in returns to the intro', /\/welcome/.test(p.url()), p.url());
  await p.locator('a:has-text("Get Started")').click(); await p.waitForSelector('input[aria-label="First name"]',{timeout:60000}); await p.waitForTimeout(600); await p.locator('a[aria-label="Back"]').click(); await p.waitForURL(u=>/\/welcome/.test(String(u)),{timeout:60000}).catch(()=>{});
  ok('back arrow on the first quiz screen returns to the intro', /\/welcome/.test(p.url()), p.url());
  await p.goto('http://localhost:3000/forgot-password',{waitUntil:'domcontentloaded'}); await p.waitForSelector('[data-testid=auth-back]',{timeout:60000}); await p.waitForTimeout(800); await p.locator('[data-testid=auth-back]').click(); await p.waitForURL(u=>/\/login/.test(String(u)),{timeout:60000}).catch(()=>{});
  ok('back arrow on reset-password returns to sign-in', /\/login/.test(p.url()), p.url());
  ok('no page errors', errs.length===0, errs.join(' ; '));
  // signed out, in a browser: still the sign-in form
  p=await mk({width:393,height:760},false); await p.goto('http://localhost:3000/dashboard',{waitUntil:'domcontentloaded'}); await p.waitForURL(u=>/\/(login|welcome)/.test(String(u)),{timeout:90000}).catch(()=>{});
  ok('browser, signed out: still goes to sign-in', /\/login/.test(p.url()), p.url());
  for (const [nm,vp] of [['se',{width:375,height:600}],['max',{width:430,height:880}]]) { p=await mk(vp,true); await p.goto('http://localhost:3000/welcome',{waitUntil:'domcontentloaded'}); await p.waitForSelector('[data-testid=intro-slides]',{timeout:60000}); await p.waitForTimeout(1500); await p.addStyleTag({content:'nextjs-portal{display:none!important}'});
    ok(`${nm}: fits the screen`, await p.evaluate(()=>document.documentElement.scrollHeight<=innerHeight+1 && document.documentElement.scrollWidth<=innerWidth+1)); await p.screenshot({path:`intro-${nm}.png`}); }
  await b.close(); console.log('SUMMARY', out.filter(x=>x.startsWith('PASS')).length+'/'+out.length);
})().catch(e=>{console.log("CRASH",(e.stack.match(/intro.js:\d+/g)||[]).join(","),e.message.slice(0,700));process.exit(1)});
