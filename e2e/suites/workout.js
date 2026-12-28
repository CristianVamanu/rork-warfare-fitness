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
(async()=>{
  await put('config/membership',{enabled:true,fullLock:true,trialDays:7});
  const wk=(tag)=>week.map(d=>d.isRest?d:{...d,label:`${tag} ${d.label}`});
  await put('programs/cy-ppl',prog('PPL Cycle',{ongoing:true,weeks:52,cycleWeeks:4,schedule:wk('Base'),phases:[
    {id:'p1',label:'Base',startWeek:1,endWeek:2,schedule:wk('Base')},{id:'p2',label:'Build',startWeek:3,endWeek:3,schedule:wk('Build')},{id:'p3',label:'Peak',startWeek:4,endWeek:4,schedule:wk('Peak')}]}));
  const u=await mk('lifter','user',{...active('cy-ppl','PPL Cycle',27,24,0),sex:'male',currentWeightKg:80,statsCache:{totalWorkouts:24,streak:0,lastWorkoutDate:'2026-01-01'}});
  const b=await chromium.launch({args:['--no-proxy-server']});
  const p=await login(b,u);
  await p.goto('http://localhost:3000/training/session?programId=cy-ppl&dow=28',{waitUntil:'domcontentloaded',timeout:120000});
  await p.waitForTimeout(9000);
  const dump=async(tag)=>{ const t=(await p.locator('body').innerText()).replace(/\s+/g,' '); console.log('['+tag+']', t.slice(0,700)); const btns=await p.locator('button:visible').allInnerTexts(); console.log('  buttons:', btns.map(x=>x.replace(/\s+/g,' ').trim()).filter(Boolean).slice(0,30).join(' | ')); };
  await p.getByRole('button',{name:'Reject'}).click().catch(()=>{});
  // put a weight on the bar: the + button a few times
  for (let i=0;i<4;i++) await p.getByRole('button',{name:/^\+(2\.5|5)$/}).first().click();
  await dump('weight');
  const plus=()=>p.getByRole('button',{name:/^\+(2\.5|5)$/}).first();
  let completed=0;
  for (let step=0; step<40; step++) {
    const skip=p.getByRole('button',{name:'Skip Rest'});
    if (await skip.count()) { await skip.first().click({timeout:4000}).catch(()=>{}); await p.waitForTimeout(700); continue; }
    const c=p.getByRole('button',{name:/Complete Set \d/}).first();
    if (await c.count()) {
      // sets after the first open on the weight just used
      if (completed===0) for (let i=0;i<4;i++) await plus().click({timeout:5000}).catch(()=>{});
      await c.click(); completed++; await p.waitForTimeout(1200); continue;
    }
    break;
  }
  ok('workout · all six sets of week 1 (cycle 2) logged on the session screen', completed===6, 'sets '+completed);
  let t=(await p.locator('body').innerText()).replace(/\s+/g,' ');
  ok('workout · reaches "Workout Complete" with Save', /Workout Complete/.test(t) && await p.getByRole('button',{name:'Save Workout'}).count()>0, t.slice(-300));
  await p.getByRole('button',{name:'Save Workout'}).click(); await p.waitForTimeout(9000);
  t=(await p.locator('body').innerText()).replace(/\s+/g,' ');
  console.log('[after save]', p.url(), t.slice(0,500));
  await p.screenshot({path:process.argv[2]+'/session-saved.png'});
  let d=await getDoc('users/'+u.uid); const ap=d.activeProgram?.mapValue?.fields||{};
  ok('workout · the day is recorded: pointer moved to slot 28', ap.lastCompletedDayIndex?.integerValue==='28', JSON.stringify(ap.lastCompletedDayIndex));
  ok('workout · session count went from 24 to 25', ap.completedWorkouts?.integerValue==='25', JSON.stringify(ap.completedWorkouts));
  ok('workout · still no total, so nothing to finish', ap.totalWorkouts?.integerValue==='0', JSON.stringify(ap.totalWorkouts));
  ok('workout · the program was not marked finished or celebrated', !d.celebratedPrograms && !/Program complete/i.test(t) && !d.nextProgram, JSON.stringify([d.celebratedPrograms,!!d.nextProgram]));
  t=await text(p,'/training','PPL Cycle');
  ok('workout · Training tab afterwards: still cycle 2 week 1, next is the Pull day', /Cycle 2 · Week 1 of 4/.test(t) && /Base Pull/.test(t) && !/Program complete/i.test(t), t.slice(0,400));
  // the same lift a week later (cycle 2, week 2) builds on what was just logged
  await p.goto('http://localhost:3000/training/session?programId=cy-ppl&dow=35',{waitUntil:'domcontentloaded',timeout:120000}); await p.waitForTimeout(9000);
  t=(await p.locator('body').innerText()).replace(/\s+/g,' ');
  const m=t.match(/Last: ([\d.]+) kg × 8.*?Weight.*?([\d.]+) ?kg/);
  ok('workout · next week the same lift builds on what was logged (last time → a heavier target)', /Bench Press/.test(t) && !!m && Number(m[2])>Number(m[1]), m?m[0]:t.slice(0,400));
  await p.screenshot({path:process.argv[2]+'/session-nextweek.png'});
  console.log(fail?`\n${fail} FAILED`:'\nALL PASS');
  await b.close();
})().catch(e=>{console.error('CRASH',String(e).slice(0,400));process.exit(1);});
