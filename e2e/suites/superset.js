const { chromium } = require('playwright');
const P='projects/demo-warfare/databases/(default)/documents';
const FS='http://127.0.0.1:8080/v1/'+P;
const AUTH='http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1';
const H={Authorization:'Bearer owner','Content-Type':'application/json'};
const V=(v)=> v===null?{nullValue:null}: v instanceof Date?{timestampValue:v.toISOString()}: typeof v==='string'?{stringValue:v}: typeof v==='boolean'?{booleanValue:v}: typeof v==='number'?(Number.isInteger(v)?{integerValue:String(v)}:{doubleValue:v}): Array.isArray(v)?{arrayValue:{values:v.map(V)}}:{mapValue:{fields:Object.fromEntries(Object.entries(v).map(([k,x])=>[k,V(x)]))}};
const put=(path,o)=>fetch(`${FS}/${path}`,{method:'PATCH',headers:H,body:JSON.stringify({fields:Object.fromEntries(Object.entries(o).map(([k,x])=>[k,V(x)]))})});
const getDoc=async(path)=>(await (await fetch(`${FS}/${path}`,{headers:H})).json()).fields||{};
let fail=0; const ok=(n,c,x='')=>{ if(!c) fail++; console.log(`${c?'PASS':'FAIL'}  ${n}  ${c?'':x}`); };
const ex=(n)=>({id:n.replace(/\s/g,'').toLowerCase(),name:n,sets:3,reps:8,restSeconds:90,muscleGroup:'chest'});
const day=(l,names)=>({label:l,isRest:false,exercises:names.map(ex)});
const week=[day('Push',['Bench Press','Overhead Press']),day('Pull',['Barbell Row','Pull-Up']),day('Legs',['Squat','Leg Press']),day('Push 2',['Incline Bench Press','Dips']),day('Pull 2',['Deadlift','Chin-Up']),day('Legs 2',['Front Squat','Lunges']),{label:'Rest',isRest:true,exercises:[]}];
const prog=(name,extra)=>({name,description:'Six days, one week, repeated.',level:'intermediate',goal:'hypertrophy',daysPerWeek:6,exercises:week.flatMap(d=>d.exercises),schedule:week,phases:[],isPublic:true,status:'published',visibility:'public',targetGender:'anyone',createdBy:'seed',...extra});
const today=new Date().toLocaleDateString('sv-SE');
const mk=async(name,role,extra)=>{ const email=`${name}${Date.now()}@example.com`; const su=await (await fetch(`${AUTH}/accounts:signUp?key=demo-key`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password:'ShotPass12345',returnSecureToken:true})})).json();
  await put(`users/${su.localId}`,{uid:su.localId,email,displayName:name,role,onboardingComplete:true,emailVerified:true,createdAt:new Date(Date.now()-60*86400000),membership:{status:'active',expiresAt:new Date(Date.now()+20*86400000),source:'stripe'},welcomeVideoSeenAt:new Date(),appTourSeenAt:new Date(),statsCache:{totalWorkouts:24,streak:2,lastWorkoutDate:today},...extra}); await put(`userPreferences/${su.localId}`,{theme:'signature'}); return {email,uid:su.localId}; };
const active=(id,name,last,done,total)=>({activeProgram:{programId:id,programName:name,enrolledAt:new Date(),programStartDate:new Date().toISOString(),completedWorkouts:done,totalWorkouts:total,lastCompletedDayIndex:last}});
async function login(b,u){ const c=await b.newContext({viewport:{width:393,height:900},isMobile:true,hasTouch:true,bypassCSP:true}); await c.addInitScript(()=>{try{localStorage.setItem('theme','signature');localStorage.setItem('wf:appTourDone','1');}catch(e){}});
  const p=await c.newPage(); await p.goto('http://localhost:3000/login',{waitUntil:'domcontentloaded'}); await p.waitForSelector('input[type=email]',{timeout:120000}); await p.fill('input[type=email]',u.email); await p.fill('input[type=password]','ShotPass12345'); await p.locator('button[type=submit]').click(); await p.waitForURL(x=>/dashboard|admin|verify/.test(String(x)),{timeout:120000}); return p; }
const text=async(p,url,wait)=>{ await p.goto('http://localhost:3000'+url,{waitUntil:'domcontentloaded',timeout:120000}); if(wait) await p.getByText(wait,{exact:false}).first().waitFor({timeout:60000}).catch(()=>{}); await p.waitForTimeout(2500); return (await p.locator('body').innerText()).replace(/\s+/g,' '); };
// Supersets in the session, and the 3D body scan on Progress.
(async()=>{
  await put('config/membership',{enabled:true,fullLock:true,trialDays:7});
  await put('programs/ss-ppl',prog('Superset Test',{}));
  const u=await mk('ssuser','user',{...active('ss-ppl','Superset Test',-1,0,0),sex:'male',currentWeightKg:80});
  const b=await chromium.launch({args:['--no-proxy-server','--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
  const p=await login(b,u);
  await p.goto('http://localhost:3000/training/session?programId=ss-ppl&dow=0',{waitUntil:'domcontentloaded',timeout:120000});
  await p.waitForTimeout(9000);
  await p.getByRole('button',{name:'Reject'}).click().catch(()=>{});
  const body=async()=>(await p.locator('body').innerText()).replace(/\s+/g,' ');
  const plus=()=>p.getByRole('button',{name:/^\+(2\.5|5)$/}).first();
  const done=async()=>{ for(let i=0;i<3;i++) await plus().click({timeout:5000}).catch(()=>{}); await p.getByRole('button',{name:/Complete Set \d/}).first().click(); await p.waitForTimeout(1500); };
  await p.getByRole('button',{name:'Workout options'}).click(); await p.waitForTimeout(400); let t=await body();
  ok('superset · the first exercise offers to superset with the next one', /Superset with next/.test(t), t.slice(0,400));
  await p.getByTestId('superset-toggle').click(); await p.keyboard.press('Escape'); await p.waitForTimeout(600);
  t=await body();
  ok('superset · linking shows the pair and the order', /Superset · 1 of 2/i.test(t) && /Bench Press \+ Overhead Press/.test(t), t.slice(0,500));
  await done(); t=await body();
  ok('superset · after set 1 of the first exercise it goes straight to the second, with no rest', /Superset · 2 of 2/i.test(t) && await p.getByRole('button',{name:'Skip Rest'}).count()===0 && await p.getByRole('button',{name:'Complete Set 1'}).count()>0, t.slice(0,500));
  await done(); t=await body();
  ok('superset · after the second exercise the rest starts', await p.getByRole('button',{name:'Skip Rest'}).count()>0, t.slice(0,400));
  await p.screenshot({path:process.argv[2]+'/superset-rest.png'});
  await p.getByRole('button',{name:'Skip Rest'}).first().click(); await p.waitForTimeout(900); t=await body();
  ok('superset · skipping the rest returns to the first exercise for set 2', /Superset · 1 of 2/i.test(t) && await p.getByRole('button',{name:'Complete Set 2'}).count()>0, t.slice(0,500));
  await p.screenshot({path:process.argv[2]+'/superset-round2.png'});
  let completed=2;
  for (let step=0; step<30; step++) {
    const skip=p.getByRole('button',{name:'Skip Rest'});
    if (await skip.count()) { await skip.first().click({timeout:4000}).catch(()=>{}); await p.waitForTimeout(800); continue; }
    if (await p.getByRole('button',{name:/Complete Set \d/}).count()) { await done(); completed++; continue; }
    break;
  }
  t=await body();
  ok('superset · all six sets get logged and the workout completes', completed===6 && /Workout Complete/.test(t), 'sets '+completed+' '+t.slice(-300));
  await p.getByRole('button',{name:'Save Workout'}).click(); await p.waitForTimeout(9000);
  // The body scan
  const errs=[]; p.on('console',m=>{ if(m.type()==='error') errs.push(m.text().slice(0,160)); });
  await p.goto('http://localhost:3000/progress',{waitUntil:'domcontentloaded',timeout:120000}); await p.waitForTimeout(6000);
  await p.getByRole('button',{name:/Analytics/}).first().click().catch(()=>{}); await p.waitForTimeout(9000);
  const cv=p.locator('canvas[aria-label^="3D body scan"]');
  ok('scan · the 3D body scan is on Progress → Analytics', await cv.count()===1, errs.join(' | '));
  const drawn=await cv.evaluate(c=>{ const gl=c.getContext('webgl'); const px=new Uint8Array(4); const o=[]; for(const fy of [0.3,0.45,0.6,0.7]){ gl.readPixels(Math.floor(c.width/2),Math.floor(c.height*fy),1,1,gl.RGBA,gl.UNSIGNED_BYTE,px); o.push(px[3]); } return o; }).catch(e=>String(e));
  console.log('[scan pixels]', JSON.stringify(drawn), 'canvas', await cv.evaluate(c=>c.width+'x'+c.height).catch(()=>''));
  t=await body();
  ok('scan · the recovery card lists the sets just logged', /Sets in the last 7 days/i.test(t) && /Chest/.test(t) && !/Everything is fresh/.test(t), t.slice(0,600));
  await p.screenshot({path:process.argv[2]+'/scan.png',fullPage:true});
  console.log(fail?`\n${fail} FAILED`:'\nALL PASS');
  await b.close();
})().catch(e=>{console.error('CRASH',String(e).slice(0,400));process.exit(1);});
