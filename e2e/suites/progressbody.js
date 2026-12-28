// The body on Progress → Analytics: natural skin until a muscle is picked, views, picking, real numbers.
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
async function mk(extra,theme='obsidian'){ const email=`t${Date.now()}${Math.floor(Math.random()*1e4)}@example.com`, password='ShotPass12345';
  const su=await (await fetch(`${AUTH}/accounts:signUp?key=demo-key`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password,returnSecureToken:true})})).json();
  await patch(`users/${su.localId}`,{uid:su.localId,email,displayName:'Cristian',role:'user',onboardingComplete:true,createdAt:new Date(Date.now()-30*86400000),...extra});
  await patch(`userPreferences/${su.localId}`,{theme});
  return {email,password,uid:su.localId}; }
async function open(b,u,ua,init){ const c=await b.newContext({viewport:{width:393,height:852},deviceScaleFactor:+(process.env.DSF||1),isMobile:true,hasTouch:true,bypassCSP:true,...(ua?{userAgent:ua}:{})});
  if(init) await c.addInitScript(init);
  const p=await c.newPage(); p.errs=[]; p.on('pageerror',e=>p.errs.push(String(e).slice(0,160)));
  await p.goto('http://localhost:3000/login',{waitUntil:'domcontentloaded'}); await p.waitForSelector('input[type=email]',{timeout:120000});
  await p.fill('input[type=email]',u.email); await p.fill('input[type=password]',u.password); await p.locator('button[type=submit]').click();
  await p.waitForURL(x=>/dashboard/.test(String(x)),{timeout:120000});
  await p.addStyleTag({content:'nextjs-portal,[data-cookie-bar]{display:none!important}'}).catch(()=>{});
  return p; }
const OUT=process.argv[2]||'.';
/** Share of the figure's pixels that are amber, read from a screenshot of the canvas. */
const amber=async(p,cv)=>{ const png=(await cv.screenshot()).toString('base64'); return p.evaluate(async(d)=>{ const i=new Image(); i.src='data:image/png;base64,'+d; await i.decode(); const c=document.createElement('canvas'); c.width=i.width; c.height=i.height; const g=c.getContext('2d'); g.drawImage(i,0,0); const x=g.getImageData(0,0,c.width,Math.round(c.height*.85)).data; let n=0; for(let k=0;k<x.length;k+=4) if(x[k]>150&&x[k+1]>75&&x[k+2]<x[k]*.34&&x[k+1]>x[k]*.42&&x[k+1]<x[k]*.80) n++; return n/(x.length/4); },png); };

(async()=>{
  const b=await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']});
  const themes=(process.env.THEMES||'obsidian').split(',');
  await Promise.all(themes.map(async(theme,ti)=>{
    const u=await mk({membership:member(),welcomeVideoSeenAt:new Date(),appTourSeenAt:new Date(),emailVerified:true,currentWeightKg:92,bodyFatPercent:16,sex:process.env.SEX||(ti%2?'female':'male'),stats:{streak:0,powerLevel:1,totalWorkouts:1,totalWeightLifted:0}},theme);
    const set=(n)=>Array.from({length:n},()=>({weight:20,reps:10,completed:true}));
    await patch(`events/pb-${u.uid}`,{userId:u.uid,type:'WORKOUT_COMPLETED',trainerId:'unknown',createdAt:new Date(Date.now()-20*3600000),payload:{duration:40,exercises:[{name:'Overhead Press',sets:set(4)},{name:'Lateral Raise',sets:set(3)}]}});
    const p=await open(b,u,null);
    await p.goto('http://localhost:3000/progress',{waitUntil:'domcontentloaded'});
    const cv=p.locator('[role=img][aria-label^="Your body"]'); await cv.waitFor({timeout:120000});
    await p.waitForFunction(()=>document.querySelector('[role=img][aria-label^="Your body"]')?.dataset.ready==='1',null,{timeout:120000});
    await p.addStyleTag({content:'nextjs-portal,[data-cookie-bar]{display:none!important}'});
    const at=async(v)=>p.waitForFunction((x)=>document.querySelector('[role=img][aria-label^="Your body"]').dataset.view===x,v,{timeout:20000}).then(async()=>{await p.waitForTimeout(450);return true;},()=>false);
    ok(`${theme} · the figure stands facing front`,await at('Front'));
    const plain=await amber(p,cv); await p.screenshot({path:`${OUT}/p-${theme}-front.png`});
    await p.getByRole('button',{name:'Back view'}).click(); ok(`${theme} · Back turns it round`,await at('Back')); await p.screenshot({path:`${OUT}/p-${theme}-back.png`});
    const pick=p.getByRole('group',{name:'Pick a muscle'});
    await pick.getByRole('button',{name:'Shoulders'}).click(); ok(`${theme} · picking a muscle by name turns the body to it`,await at('Front')); await p.waitForTimeout(700);
    const lit=await amber(p,cv); ok(`${theme} · only then is anything amber`,lit>plain+.008,`${plain.toFixed(4)} → ${lit.toFixed(4)}`);
    const t=await p.locator('body').innerText();
    ok(`${theme} · the panel shows the member's own log`,/Deltoids/.test(t)&&/Overhead Press\s*4 sets/.test(t)&&/Lateral Raise\s*3 sets/.test(t),t.slice(0,300));
    ok(`${theme} · with a close-up taken from the figure`,await p.locator('img[alt="Shoulders highlighted on the body"]').evaluate(i=>i.naturalWidth>100).catch(()=>false));
    await p.screenshot({path:`${OUT}/p-${theme}-pick.png`});
    if(ti===0){
      for(const m of ['Chest','Back','Biceps','Triceps','Forearms','Traps','Core','Glutes','Quads','Hamstrings','Calves']){ await pick.getByRole('button',{name:m,exact:true}).click(); const im=p.locator(`img[alt="${m} highlighted on the body"]`); await im.waitFor({timeout:60000}).catch(()=>{}); ok(`${m} · lights up on its own`,await im.count()===1); await p.waitForTimeout(1500); if(process.env.EACH) await cv.screenshot({path:`${OUT}/m-${m}.png`}); }
      await p.getByRole('button',{name:'Close muscle details'}).click(); ok('closing brings body composition back',await p.getByText('Lean mass').count()===1);
      await p.getByRole('button',{name:'Front view'}).click(); await at('Front');
      const bx=await cv.boundingBox(); const tap=()=>p.mouse.click(bx.x+bx.width*.44,bx.y+bx.height*.31);
      await tap(); ok('tapping the chest picks the chest',await p.getByText('Pectorals').waitFor({timeout:20000}).then(()=>true,()=>false));
      await tap(); ok('tapping it again clears it',await p.getByText('Lean mass').waitFor({timeout:20000}).then(()=>true,()=>false));
      await p.mouse.move(bx.x+bx.width*.4,bx.y+200); await p.mouse.down(); await p.mouse.move(bx.x+bx.width*.4+60,bx.y+200,{steps:6}); await p.mouse.up(); await p.waitForTimeout(600);
      ok('swiping turns it',await at('Side'));
      await p.screenshot({path:`${OUT}/p-full.png`,fullPage:true});
    }
    ok(`${theme} · nothing overflows sideways`,await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    ok(`${theme} · no page errors`,p.errs.length===0,p.errs.join(' | '));
  }));
  await b.close(); console.log(out.every(Boolean)?`\nALL ${out.length} PASS`:`\n${out.filter(x=>!x).length} FAILED`); process.exit(out.every(Boolean)?0:1);
})().catch(e=>{console.error('CRASH',String(e).slice(0,400));process.exit(1);});
