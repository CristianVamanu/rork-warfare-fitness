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
async function mk(extra){ const email=`t${Date.now()}${Math.floor(Math.random()*1e4)}@example.com`, password='ShotPass12345';
  const su=await (await fetch(`${AUTH}/accounts:signUp?key=demo-key`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password,returnSecureToken:true})})).json();
  await patch(`users/${su.localId}`,{uid:su.localId,email,displayName:'Cristian',role:'user',onboardingComplete:true,createdAt:new Date(Date.now()-30*86400000),...extra});
  await patch(`userPreferences/${su.localId}`,{theme:'signature'});
  return {email,password,uid:su.localId}; }
async function open(b,u,ua,init){ const c=await b.newContext({viewport:{width:393,height:800},isMobile:true,hasTouch:true,bypassCSP:true,...(ua?{userAgent:ua}:{})});
  if(init) await c.addInitScript(init);
  const p=await c.newPage(); p.errs=[]; p.on('pageerror',e=>p.errs.push(String(e).slice(0,160)));
  await p.goto('http://localhost:3000/login',{waitUntil:'domcontentloaded'}); await p.waitForSelector('input[type=email]',{timeout:120000});
  await p.fill('input[type=email]',u.email); await p.fill('input[type=password]',u.password); await p.locator('button[type=submit]').click();
  await p.waitForURL(x=>/dashboard/.test(String(x)),{timeout:120000});
  await p.addStyleTag({content:'nextjs-portal,[data-cookie-bar]{display:none!important}'}).catch(()=>{});
  return p; }
const video=(p)=>p.locator('[role=dialog]:has-text("Welcome to the Team")');
const tour=(p)=>p.locator('.wf-tour');
/** Samples for ms: true if the two were ever on screen together. */
async function overlap(p,ms){ const end=Date.now()+ms; let both=false, sawV=false, sawT=false; while(Date.now()<end){ const v=await video(p).count()>0, t=await tour(p).count()>0; sawV=sawV||v; sawT=sawT||t; if(v&&t) both=true; await p.waitForTimeout(150);} return {both,sawV,sawT}; }

const tokenOf=async(u)=>(await (await fetch(`${AUTH}/accounts:signInWithPassword?key=demo-key`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:u.email,password:u.password,returnSecureToken:true})})).json()).idToken;
const api=async(path,tok)=>{ const r=await fetch('http://localhost:3000'+path,{headers:tok?{Authorization:'Bearer '+tok}:{}}); return {status:r.status,json:await r.json().catch(()=>({}))}; };
(async()=>{
  const me=await mk({membership:member()}), other=await mk({membership:member()}), staff=await mk({role:'admin'});
  const onCoach=await mk({membership:member(),activeProgram:{programId:'pl-coach',totalWorkouts:10,completedWorkouts:0}});
  const day={label:'A',isRest:false,exercises:[{id:'e1',name:'Push Up',sets:3,reps:10,restSeconds:60}]};
  const P={ 'pl-public':{name:'PL Public',visibility:'public',isPublic:true,weeks:8,daysPerWeek:3,schedule:[day]},
    'pl-draft':{name:'PL Draft',visibility:'public',isPublic:false,weeks:8,daysPerWeek:3,schedule:[day]},
    'pl-coach':{name:'PL Coaching',visibility:'coaching',isPublic:false,weeks:8,daysPerWeek:3,schedule:[day]},
    'pl-oldpub':{name:'PL Old Public',isPublic:true,weeks:8,daysPerWeek:3,schedule:[day]},
    'pl-legacy':{name:'PL Legacy No Fields',weeks:8,daysPerWeek:3,schedule:[day]},
    'pl-mine':{name:'PL Mine',visibility:'personal',ownerId:me.uid,isPublic:false,weeks:8,daysPerWeek:3,schedule:[day]},
    'pl-theirs':{name:'PL Theirs',visibility:'personal',ownerId:other.uid,isPublic:false,weeks:8,daysPerWeek:3,schedule:[day]} };
  for(const [id,v] of Object.entries(P)) await patch(`programs/${id}`,v);
  for(let i=0;i<40;i++) await patch(`programs/pl-bulk${i}`,{name:`Bulk ${i}`,visibility:'personal',ownerId:`someone${i}`,isPublic:false,weeks:8,daysPerWeek:3,schedule:[day]});
  await patch('exerciseLibrary/xl-1',{name:'Zz Test Press',aliases:[],muscleGroups:['chest'],equipment:['barbell'],videoUrl:'https://example.com/v.mp4',thumbnailUrl:'https://example.com/t.jpg',uploadedAt:new Date(),uploadedBy:'x'});
  const [tm,to,ts,tc]=[await tokenOf(me),await tokenOf(other),await tokenOf(staff),await tokenOf(onCoach)];
  const ids=(r)=>r.json.programs.map(p=>p.id).filter(id=>id.startsWith('pl-')).sort();
  const want=(extra)=>['pl-public','pl-draft','pl-oldpub','pl-legacy',...extra].sort();
  let r=await api('/api/programs/list',tm);
  ok('member (first call): library + own workout, nobody else\'s, no coaching', JSON.stringify(ids(r))===JSON.stringify(want(['pl-mine'])), ids(r).join(','));
  r=await api('/api/programs/list',tm);
  ok('member (second call, lean path): identical list, legacy program with no fields still there', JSON.stringify(ids(r))===JSON.stringify(want(['pl-mine'])), ids(r).join(','));
  ok('list carries no schedule (heavy fields still stripped)', r.json.programs.every(p=>!('schedule' in p)));
  r=await api('/api/programs/list',to);
  ok('another member sees their own workout, not mine', JSON.stringify(ids(r))===JSON.stringify(want(['pl-theirs'])), ids(r).join(','));
  r=await api('/api/programs/list',tc);
  ok('member on a coaching program gets that program', JSON.stringify(ids(r))===JSON.stringify(want(['pl-coach'])), ids(r).join(','));
  r=await api('/api/programs/list',ts);
  ok('staff still see everything (47 test programs)', ids(r).length===47, String(ids(r).length));
  await patch('programs/pl-legacy2',{name:'Added later no fields',weeks:8,daysPerWeek:3,schedule:[day]});
  await patch('programs/pl-public',{name:'PL Public RENAMED'},['name']);
  r=await api('/api/programs/list',tm);
  ok('a program added later with no fields appears at once; an edit shows at once', ids(r).includes('pl-legacy2') && r.json.programs.find(p=>p.id==='pl-public').name==='PL Public RENAMED');
  await fetch(`${FS}/programs/pl-legacy`,{method:'DELETE',headers:H});
  r=await api('/api/programs/list',tm);
  ok('a deleted program disappears', !ids(r).includes('pl-legacy') && ids(r).includes('pl-legacy2'), ids(r).join(','));
  ok('program list refuses a signed-out caller', (await api('/api/programs/list')).status===401);
  // exercise library
  ok('exercise library refuses a signed-out caller', (await api('/api/exercise-library')).status===401);
  r=await api('/api/exercise-library',tm);
  const v=(r.json.videos||[]).find(x=>x.id==='xl-1');
  ok('exercise library: signed-in member gets it, with the fields the app reads', r.status===200 && v && v.name==='Zz Test Press' && v.videoUrl && v.thumbnailUrl && Array.isArray(v.aliases), JSON.stringify(v||r.json).slice(0,160));
  const names=r.json.videos.map(x=>x.name); ok('exercise library is sorted by name', JSON.stringify(names)===JSON.stringify([...names].sort((a,b)=>a.localeCompare(b))));
  // in the app
  const b=await chromium.launch(); const p=await open(b,me,null);
  let libCalls=0; p.on('request',q=>{ if(/api\/exercise-library/.test(q.url())) libCalls++; });
  await p.goto('http://localhost:3000/training',{waitUntil:'domcontentloaded'});
  await p.getByText('PL Mine').first().waitFor({timeout:120000}).catch(()=>{});
  let t=await p.evaluate(()=>document.body.innerText);
  ok('Training tab shows my saved workout and not another member\'s', /PL Mine/.test(t) && !/PL Theirs/.test(t) && !/Bulk \d/.test(t));
  await p.goto('http://localhost:3000/training/build',{waitUntil:'domcontentloaded'});
  await p.getByText('Lose weight',{exact:true}).waitFor({timeout:120000});
  await p.waitForTimeout(2500);
  ok('Workout Builder loads the library through the cached endpoint, once', libCalls===1, `calls=${libCalls}`);
  ok('no page errors', p.errs.length===0, p.errs.join(' | '));
  await b.close();
  console.log(`\n${out.filter(Boolean).length}/${out.length} passed`);
  process.exit(out.every(Boolean)?0:1);
})();
