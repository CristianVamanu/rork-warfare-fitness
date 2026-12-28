// The nutrition screen: the droplet fills with the day's water, quick taps never lose one,
// past days show their own water, and macros and meals read right in all eight themes.
const { chromium } = require('playwright');
const P='projects/demo-warfare/databases/(default)/documents';
const FS='http://127.0.0.1:8080/v1/'+P;
const AUTH='http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1';
const H={Authorization:'Bearer owner','Content-Type':'application/json'};
const V=(v)=> v===null?{nullValue:null}: v instanceof Date?{timestampValue:v.toISOString()}: typeof v==='string'?{stringValue:v}: typeof v==='boolean'?{booleanValue:v}: typeof v==='number'?(Number.isInteger(v)?{integerValue:String(v)}:{doubleValue:v}): Array.isArray(v)?{arrayValue:{values:v.map(V)}}:{mapValue:{fields:Object.fromEntries(Object.entries(v).map(([k,x])=>[k,V(x)]))}};
const put=(path,o)=>fetch(`${FS}/${path}`,{method:'PATCH',headers:H,body:JSON.stringify({fields:Object.fromEntries(Object.entries(o).map(([k,x])=>[k,V(x)]))})});
let fail=0; const ok=(n,c,x='')=>{ if(!c) fail++; console.log(`${c?'PASS':'FAIL'}  ${n}  ${c?'':x}`); };
const mk=async(name,role,extra)=>{ const email=`${name}${Date.now()}@example.com`; const su=await (await fetch(`${AUTH}/accounts:signUp?key=demo-key`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password:'ShotPass12345',returnSecureToken:true})})).json();
  await put(`users/${su.localId}`,{uid:su.localId,email,displayName:name,role,onboardingComplete:true,emailVerified:true,createdAt:new Date(Date.now()-60*86400000),membership:{status:'active',expiresAt:new Date(Date.now()+20*86400000),source:'stripe'},welcomeVideoSeenAt:new Date(),appTourSeenAt:new Date(),statsCache:{totalWorkouts:24,streak:2,lastWorkoutDate:today},...extra}); await put(`userPreferences/${su.localId}`,{theme:'signature'}); return {email,uid:su.localId}; };
const today=new Date().toLocaleDateString('sv-SE');
const OUT=process.argv[2]||'.';
const THEMES=['obsidian','signature','neon','matrix','cyber','blush','lavender','mint'];
const ev=(uid,type,when,payload)=>fetch(`${FS}/events`,{method:'POST',headers:H,body:JSON.stringify({fields:{userId:V(uid),type:V(type),trainerId:V('unknown'),createdAt:V(when),payload:V(payload)}})});
(async()=>{
  const b=await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']});
  try{
    await put('config/membership',{enabled:true,fullLock:true,trialDays:7});
    const u=await mk('Alex','user',{goals:{calories:2463,protein:202,carbs:261,fat:68,water:2500}});
    const uid=u.localId||u.uid;
    await fetch(AUTH.replace('/v1','/v1/projects/demo-warfare')+'/accounts:update',{method:'POST',headers:H,body:JSON.stringify({localId:uid,emailVerified:true})});
    await put('userPreferences/'+uid,{theme:'obsidian'});
    const now=new Date(), yest=new Date(Date.now()-864e5); yest.setHours(12,0,0,0);
    await ev(uid,'MEAL_LOGGED',now,{name:'Chicken and Broccoli Stir-Fry',calories:450,protein:40,carbs:50,fat:10,mealType:'lunch'});
    await ev(uid,'WATER_LOGGED',yest,{amountMl:1500});
    const c=await b.newContext({viewport:{width:393,height:852},deviceScaleFactor:2,isMobile:true,hasTouch:true,bypassCSP:true});
    await c.addInitScript(()=>{try{localStorage.setItem('theme',localStorage.getItem('theme')||'obsidian');localStorage.setItem('wf:appTourDone','1');localStorage.setItem('cookieConsent','accepted');}catch(e){}});
    const p=await c.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
    await p.goto('http://localhost:3000/login',{waitUntil:'domcontentloaded'}); await p.waitForSelector('input[type=email]',{timeout:120000});
    await p.fill('input[type=email]',u.email); await p.fill('input[type=password]','ShotPass12345'); await p.locator('button[type=submit]').first().click();
    await p.waitForURL(/dashboard/,{timeout:120000});
    await p.goto('http://localhost:3000/nutrition',{waitUntil:'domcontentloaded'});
    const drop=()=>p.locator('#water [role=img]').getAttribute('aria-label');
    const water=()=>p.locator('#water').innerText();
    const glass=p.getByLabel('Add a 250 ml glass of water');
    await p.getByText('Chicken and Broccoli').waitFor({timeout:60000}); await p.waitForTimeout(1500);
    ok('empty at the start of the day',(await drop()).startsWith('0%')&&/0\.00/.test(await water()),await water());
    ok('calories and what is left',/450\s*kcal/.test(await p.innerText('body'))&&/2,013 left of 2,463/.test(await p.innerText('body')));
    await p.screenshot({path:OUT+'/n-empty.png',fullPage:true});
    await glass.click(); for(let i=0;i<4;i++){await p.waitForTimeout(170);await p.locator('#water').screenshot({path:`${OUT}/n-pour${i}.png`});}
    await p.waitForTimeout(2500); ok('one glass is 10%',(await drop()).startsWith('10%'),await drop());
    for(let i=0;i<4;i++){await glass.click();await p.waitForTimeout(60);} await p.waitForTimeout(3500);
    ok('five quick glasses are half of 2.5 L',(await drop()).startsWith('50%')&&/1\.25/.test(await water()),await water());
    await p.screenshot({path:OUT+'/n-half.png'});
    ok('the water is drawn, not the plain fallback',await p.evaluate(()=>{const c=document.querySelector('#water canvas');return !!c&&!c.getContext('webgl').isContextLost()&&document.querySelectorAll('#water canvas').length===1&&!!document.querySelector('#water [data-water=live]');}));
    await p.getByRole('button',{name:'Other amounts'}).click(); await p.waitForTimeout(400);
    await p.getByRole('button',{name:'+1L',exact:true}).click(); await p.waitForTimeout(1500);
    await p.locator('#water input').fill('250'); await p.getByLabel('Add custom amount').click(); await p.waitForTimeout(1300);
    await p.locator('#water').screenshot({path:OUT+'/n-full.png'}); await p.waitForTimeout(2500);
    ok('full at the goal',(await drop()).startsWith('100%')&&/Goal reached/.test(await water()),await water());
    await p.getByLabel('Remove 1000 ml').click(); await p.waitForTimeout(1500);
    ok('removing an entry lowers it',(await drop()).startsWith('60%'),await drop());
    await p.getByRole('button',{name:'Other amounts'}).click();
    await p.reload(); await p.getByText('Chicken and Broccoli').waitFor({timeout:60000}); await p.waitForTimeout(1500);
    ok('still there after a reload',(await drop()).startsWith('60%'),await drop());
    await p.getByLabel('Previous day').click(); await p.waitForTimeout(3000);
    ok('yesterday shows its own water',/1\.50/.test(await water())&&await glass.count()===0,await water());
    await p.getByLabel('Next day').click(); await p.waitForTimeout(2000);
    await p.getByLabel('Choose a day').fill(yest.toLocaleDateString('sv-SE')); await p.waitForTimeout(2500);
    ok('the date pill picks a day',/1\.50/.test(await water()),await water());
    await p.getByLabel('Next day').click(); await p.waitForTimeout(2500);
    for(const t of THEMES){
      await put('userPreferences/'+uid,{theme:t}); await p.evaluate(x=>localStorage.setItem('theme',x),t);
      await p.reload(); await p.getByText('Chicken and Broccoli').waitFor({timeout:60000}); await p.waitForTimeout(1900);
      const r=await p.evaluate(()=>{const g=getComputedStyle(document.documentElement);return {t:document.documentElement.dataset.theme,wide:document.documentElement.scrollWidth,cols:new Set(['--accent','--macro-protein','--macro-carbs','--macro-fat'].map(k=>g.getPropertyValue(k).trim().toLowerCase())).size};});
      ok(`${t}: four different ring colours, no sideways scroll`,r.t===t&&r.cols===4&&r.wide<=393,JSON.stringify(r));
      await p.screenshot({path:`${OUT}/n-t-${t}.png`});
    }
    ok('no page errors',errs.length===0,errs.join(' | '));
  }catch(e){console.log('CRASH '+e.message);fail++;}
  await b.close(); process.exit(fail?1:0);
})();
