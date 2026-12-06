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
  await put('programs/og-ppl',prog('PPL Forever',{ongoing:true,weeks:52}));
  await put('programs/fx-ppl',prog('PPL Four Weeks',{weeks:4}));
  const wk=(tag)=>week.map(d=>d.isRest?d:{...d,label:`${tag} ${d.label}`});
  await put('programs/cy-ppl',prog('PPL Cycle',{ongoing:true,weeks:52,cycleWeeks:4,schedule:wk('Base'),phases:[
    {id:'p1',label:'Base',startWeek:1,endWeek:2,schedule:wk('Base')},{id:'p2',label:'Build',startWeek:3,endWeek:3,schedule:wk('Build')},{id:'p3',label:'Peak',startWeek:4,endWeek:4,schedule:wk('Peak')}]}));
  const old={totalWorkouts:24,streak:0,lastWorkoutDate:'2026-01-01'};
  const c1=await mk('cyc2','user',{...active('cy-ppl','PPL Cycle',27,24,0),statsCache:old});   // first cycle finished
  const c2=await mk('cycwk3','user',{...active('cy-ppl','PPL Cycle',13,12,0),statsCache:old}); // two weeks in
  const m1=await mk('ongo','user',active('og-ppl','PPL Forever',27,24,0));
  const m2=await mk('fixdone','user',active('fx-ppl','PPL Four Weeks',27,24,24));
  const m3=await mk('fixmid','user',active('fx-ppl','PPL Four Weeks',5,6,24));
  const admin=await mk('boss','admin',{});
  const b=await chromium.launch({args:['--no-proxy-server']});

  // ── a member four weeks into an ongoing program
  let p=await login(b,m1);
  let t=await text(p,'/training','PPL Forever');
  ok('ongoing · Training tab: day counter has no "of Y"', /Ongoing · Day 29/.test(t) && !/Day 29 of/.test(t), t.slice(0,300));
  ok('ongoing · Training tab: ring shows the week, not a percentage', /Week 5/i.test(t));
  ok('ongoing · Training tab: never "Program complete"', !/Program complete/i.test(t));
  ok('ongoing · Training tab: next session is week 5 day 1 with Start', /Up next · Day 29/i.test(t) && /Push/.test(t) && await p.getByRole('button',{name:/Start/}).count()>0, t.slice(0,400));
  ok('ongoing · library card says Ongoing, not 52 wk', /Ongoing/.test(t) && !/52 wk/.test(t));
  await p.screenshot({path:process.argv[2]+'/ongoing-training.png'});
  t=await text(p,'/training/og-ppl','PPL Forever');
  ok('ongoing · program page: length reads Ongoing', /Ongoing/.test(t) && !/52 weeks/.test(t), t.slice(0,300));
  ok('ongoing · program page: no end, no "of Y", no days left', /No end date/.test(t) && !/days left/.test(t) && !/Day \d+ of \d+/.test(t) && !/Program complete/i.test(t), t.slice(0,500));
  ok('ongoing · program page: shows this week only', /This Week — Week 5/i.test(t) && !/Full Program/i.test(t));
  await p.screenshot({path:process.argv[2]+'/ongoing-detail.png'});
  t=await text(p,'/dashboard','PPL Forever');
  ok('ongoing · Home: week and day in the strip', /Week 5 · Day 29/i.test(t), t.slice(0,600));
  ok('ongoing · Home: no percentage or days remaining', /Ongoing program · week 5/i.test(t) && !/% complete/.test(t) && !/remaining/.test(t) && !/Program complete/i.test(t));
  await p.screenshot({path:process.argv[2]+'/ongoing-home.png'});
  await p.context().close();
  const m4=await mk('ongo2','user',{...active('og-ppl','PPL Forever',27,24,0),statsCache:{totalWorkouts:24,streak:0,lastWorkoutDate:'2026-01-01'}});
  p=await login(b,m4); t=await text(p,'/training/og-ppl','PPL Forever');
  ok('ongoing · program page (not trained today): "Week 5 · Day 29"', /Week 5 · Day 29/.test(t) && /No end date/.test(t), t.slice(0,400));
  await p.context().close();

  // ── fixed-length programs behave as before
  p=await login(b,m3); t=await text(p,'/training','PPL Four Weeks');
  ok('fixed · mid-program still shows "Day 7 of 28" and a percentage', /Day 7 of 28/.test(t) && /%/.test(t) && /4 wk/.test(t), t.slice(0,300));
  t=await text(p,'/training/fx-ppl','PPL Four Weeks'); ok('fixed · program page still lists the full program', /4 weeks/.test(t) && /Full Program — 4 Weeks/i.test(t) && /days left/.test(t), t.slice(0,300));
  await p.context().close();
  p=await login(b,m2); t=await text(p,'/training','PPL Four Weeks');
  ok('fixed · a finished program still says Program complete', /Program complete/i.test(t), t.slice(0,300));
  await p.context().close();

  // ── a repeating four-week cycle
  p=await login(b,c1); t=await text(p,'/training','PPL Cycle');
  ok('cycle · Training tab: second cycle, week 1 of 4', /Cycle 2 · Week 1 of 4/.test(t) && !/Program complete/i.test(t) && !/Day \d+ of \d+/.test(t), t.slice(0,300));
  ok('cycle · after week 4 it is back on week 1 sessions, with Start', /Base Push/.test(t) && await p.getByRole('button',{name:/Start/}).count()>0, t.slice(0,400));
  ok('cycle · library card names the cycle', /Ongoing/.test(t) && !/52 wk/.test(t));
  await p.screenshot({path:process.argv[2]+'/cycle-training.png'});
  t=await text(p,'/training/cy-ppl','PPL Cycle');
  ok('cycle · program page: length, position and the four weeks of this cycle', /Ongoing, 4-week cycle/.test(t) && /Cycle 2 · Week 1 of 4/.test(t) && /This Cycle — 4 Weeks/i.test(t) && /Build Push/.test(t) && /Peak Push/.test(t) && /No end date/.test(t), t.slice(0,500));
  ok('cycle · program page: weeks are numbered within the cycle', /WEEK 1\b/i.test(t) && /WEEK 4\b/i.test(t) && !/WEEK 5\b/i.test(t) && !/WEEK 8\b/i.test(t));
  await p.screenshot({path:process.argv[2]+'/cycle-detail.png',fullPage:false});
  t=await text(p,'/dashboard','PPL Cycle');
  ok('cycle · Home: cycle and week', /Cycle 2 · Week 1\/4/i.test(t) && /cycle 2, week 1 of 4/i.test(t) && !/% complete/.test(t), t.slice(0,500));
  await p.context().close();
  p=await login(b,c2); t=await text(p,'/training','PPL Cycle');
  ok('cycle · two weeks in: week 3 of 4 with the Build sessions', /Cycle 1 · Week 3 of 4/.test(t) && /Build Push/.test(t), t.slice(0,300));
  await p.context().close();

  // ── the admin builder
  p=await login(b,admin);
  const url=p.url();
  await p.goto('http://localhost:3000/admin/programs/builder?id=og-ppl',{waitUntil:'domcontentloaded',timeout:120000});
  const tog=p.locator('[data-testid=ongoing-toggle]'); await tog.waitFor({timeout:90000}).catch(()=>{});
  ok('builder · reachable as admin', await tog.count()>0, 'landed on '+url+' then '+p.url());
  if (await tog.count()>0) {
    await p.waitForTimeout(3000);
    const wl=p.locator('[data-testid=weeks-label]'); const wi=p.locator('div:has(> [data-testid=weeks-label]) input');
    ok('builder · a one-week ongoing program opens ticked with cycle length 1', await tog.isChecked() && /Cycle length/.test(await wl.innerText()) && await wi.inputValue()==='1', await wl.innerText()+' '+await wi.inputValue());
    t=(await p.locator('body').innerText()).replace(/\s+/g,' ');
    ok('builder · says the week repeats with no end, offers no phase split', /repeats every week with no end date/i.test(t) && !/Split into phases/.test(t), t.slice(0,200));
    await tog.uncheck(); ok('builder · unticking turns the field back into Duration', /Duration/.test(await wl.innerText()));
    await tog.check();
    await p.getByRole('button',{name:/^Publish$/}).first().click(); await p.waitForTimeout(4000);
    let d=await getDoc('programs/og-ppl'); ok('builder · saving keeps it ongoing, as a one-week cycle', d.ongoing?.booleanValue===true && d.weeks?.integerValue==='52' && d.cycleWeeks?.integerValue==='1', JSON.stringify([d.ongoing,d.weeks,d.cycleWeeks]));
    // turn the fixed program into an ongoing one
    await p.goto('http://localhost:3000/admin/programs/builder?id=fx-ppl',{waitUntil:'domcontentloaded',timeout:120000}); await tog.waitFor({timeout:90000}); await p.waitForTimeout(3000);
    ok('builder · a fixed program opens unticked with its 4 weeks', !(await tog.isChecked()) && /Duration/.test(await wl.innerText()) && await wi.inputValue()==='4');
    await tog.check(); ok('builder · ticking Ongoing with no phases starts as a one-week cycle', await wi.inputValue()==='1');
    await p.getByRole('button',{name:/^Publish$/}).first().click(); await p.waitForTimeout(4000);
    d=await getDoc('programs/fx-ppl'); ok('builder · ticking Ongoing on an existing program saves it', d.ongoing?.booleanValue===true && d.weeks?.integerValue==='52' && d.cycleWeeks?.integerValue==='1' && (d.schedule?.arrayValue?.values||[]).length===7, JSON.stringify([d.ongoing,d.weeks,d.cycleWeeks]));
    // an existing cycle opens with its length and phases, and saves unchanged
    await p.goto('http://localhost:3000/admin/programs/builder?id=cy-ppl',{waitUntil:'domcontentloaded',timeout:120000}); await tog.waitFor({timeout:90000}); await p.waitForTimeout(3000);
    t=(await p.locator('body').innerText()).replace(/\s+/g,' ');
    ok('builder · a cycle opens ticked with length 4 and its phases', await tog.isChecked() && await wi.inputValue()==='4' && /Base/.test(t) && /Build/.test(t) && /Peak/.test(t) && /cycle starts again at week 1/i.test(t), t.slice(0,300));
    await p.getByRole('button',{name:/^Publish$/}).first().click(); await p.waitForTimeout(4000);
    d=await getDoc('programs/cy-ppl'); ok('builder · saving a cycle keeps length and phases', d.ongoing?.booleanValue===true && d.cycleWeeks?.integerValue==='4' && d.weeks?.integerValue==='52' && (d.phases?.arrayValue?.values||[]).length===3, JSON.stringify([d.cycleWeeks,d.weeks,(d.phases?.arrayValue?.values||[]).length]));
    // build a 2-week cycle from a one-week ongoing program
    await p.goto('http://localhost:3000/admin/programs/builder?id=og-ppl',{waitUntil:'domcontentloaded',timeout:120000}); await tog.waitFor({timeout:90000}); await p.waitForTimeout(3000);
    ok('builder · no phase split offered on a one-week cycle', await p.getByText('Split into phases',{exact:true}).count()===0);
    await wi.click(); await wi.fill('2'); await wi.blur(); await p.waitForTimeout(500);
    const split=p.getByText('Split into phases',{exact:true}); ok('builder · a 2-week cycle offers the phase split', await split.count()>0);
    if (await split.count()>0) { await split.first().click(); await p.waitForTimeout(800);
      await p.getByRole('button',{name:/^Publish$/}).first().click(); await p.waitForTimeout(4000);
      d=await getDoc('programs/og-ppl'); const ph=(d.phases?.arrayValue?.values||[]).map(x=>[x.mapValue.fields.startWeek.integerValue,x.mapValue.fields.endWeek.integerValue].join('-'));
      ok('builder · the 2-week cycle saves as two one-week phases', d.cycleWeeks?.integerValue==='2' && ph.join(',')==='1-1,2-2', JSON.stringify([d.cycleWeeks,ph])); }
    // a cycle whose phases do not cover it is refused
    await p.goto('http://localhost:3000/admin/programs/builder?id=cy-ppl',{waitUntil:'domcontentloaded',timeout:120000}); await tog.waitFor({timeout:90000}); await p.waitForTimeout(3000);
    await wi.click(); await wi.fill('6'); await wi.blur(); await p.waitForTimeout(400);
    await p.getByRole('button',{name:/^Publish$/}).first().click(); await p.waitForTimeout(2500);
    t=(await p.locator('body').innerText()).replace(/\s+/g,' '); d=await getDoc('programs/cy-ppl');
    ok('builder · refuses a cycle its phases do not cover', /but the cycle is 6 weeks/.test(t) && d.cycleWeeks?.integerValue==='4', t.slice(-200));
  }
  await p.context().close();
  // the member who had FINISHED it as a fixed program can train again
  p=await login(b,m2); t=await text(p,'/training','PPL Four Weeks');
  ok('switch · someone who had finished it is no longer stuck on "complete"', !/Program complete/i.test(t) && /Ongoing · Day 29/.test(t) && await p.getByRole('button',{name:/Start/}).count()>0, t.slice(0,300));
  await p.context().close();
  await b.close(); console.log(fail?`\n${fail} FAILED`:'\nALL PASS');
})().catch(e=>{console.error('CRASH',String(e).slice(0,400));process.exit(1);});
