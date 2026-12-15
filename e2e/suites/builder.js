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

(async()=>{
  const b=await chromium.launch();
  const u=await mk({membership:member()});
  const p=await open(b,u,null);
  let mode='ok', posts=0, saves=0;
  const ex=(n)=>({name:n,sets:3,reps:'10',restSeconds:60});
  const program={name:'Full Body Fat Loss Program',weeks:8,schedule:[0,1,2,3,4,5,6].map(i=>i%2===0&&i<6?{label:'Full Body',isRest:false,exercises:[ex('Push Up'),ex('Squat')]}:{label:'',isRest:true,exercises:[]})};
  await p.route('**/api/ai/build-my-program',async r=>{
    if(r.request().method()==='GET') return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({remaining:2,monthlyLimit:2})});
    posts++;
    if(mode==='html504') return r.fulfill({status:504,contentType:'text/html',body:'<html>Gateway Time-out</html>'});
    return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({program,answers:r.request().postDataJSON().answers,remaining:1})});
  });
  p.on('request',q=>{ if(/api\/programs\/custom/.test(q.url())&&q.method()==='POST') saves++; });
  const text=()=>p.evaluate(()=>document.body.innerText);
  const answer=async()=>{
    await p.getByText('Lose weight',{exact:true}).click(); await p.getByRole('button',{name:/^Next/}).click();
    await p.getByText('Full Body',{exact:true}).first().click(); await p.getByRole('button',{name:/^Next/}).click();
    await p.getByRole('button',{name:/^Next/}).click();
  };
  await p.goto('http://localhost:3000/training/build',{waitUntil:'domcontentloaded'});
  await p.getByText('Lose weight',{exact:true}).waitFor({timeout:120000});
  ok('before any build there is no "back to workout" row', await p.locator('[data-testid=back-to-plan]').count()===0);
  await answer();
  // failure first: a proxy page instead of an answer
  mode='html504';
  await p.getByRole('button',{name:/Create My Workout/}).click();
  await p.getByText(/code 504/).waitFor({timeout:30000}).catch(()=>{});
  let t=await text();
  ok('a failure with no message names the code instead of "Something went wrong"', /did not answer properly \(code 504\)/.test(t) && !/Something went wrong/.test(t), t.match(/The server[^\n]*/)?.[0]||'');
  mode='ok';
  await p.getByRole('button',{name:/Create My Workout/}).click();
  await p.getByText('Review your plan').waitFor({timeout:30000});
  ok('workout built and shown for review', /Full Body Fat Loss Program/.test(await text()));
  await p.waitForTimeout(1500);
  const q=await (await fetch(FS.replace('/documents','/documents:runQuery'),{method:'POST',headers:H,body:JSON.stringify({structuredQuery:{from:[{collectionId:'programs'}],where:{fieldFilter:{field:{fieldPath:'ownerId'},op:'EQUAL',value:{stringValue:u.uid}}}}})})).json();
  const count=()=>q.filter(x=>x.document).length;
  ok('nothing is saved by building: no save request, no program in the database', saves===0 && count()===0, `saves=${saves} docs=${count()}`);
  await p.getByRole('button',{name:'Change my answers'}).click();
  await p.locator('[data-testid=back-to-plan]').waitFor({timeout:10000}).catch(()=>{});
  ok('after "Change my answers" a row leads back to the built workout', await p.locator('[data-testid=back-to-plan]').count()===1 && /Back to Full Body Fat Loss Program/.test(await text()));
  await p.locator('[data-testid=back-to-plan]').click();
  await p.getByText('Review your plan').waitFor({timeout:10000}).catch(()=>{});
  ok('the row returns to the same workout, without a new build', /Review your plan/.test(await text()) && posts===2, `posts=${posts}`);
  await p.getByRole('button',{name:'Change my answers'}).click();
  await p.getByText('Lose weight',{exact:true}).waitFor({timeout:10000});
  await p.getByRole('button',{name:'Back',exact:true}).click();
  await p.getByText('Review your plan').waitFor({timeout:10000}).catch(()=>{});
  ok('the header Back on the first question also returns to the workout (it used to leave the page)', /Review your plan/.test(await text()) && /training\/build/.test(p.url()), p.url());
  await p.getByRole('button',{name:'Change my answers'}).click();
  await p.getByRole('button',{name:/^Next/}).click(); await p.getByRole('button',{name:/^Next/}).click(); await p.getByRole('button',{name:/^Next/}).click();
  ok('the row stays through all four questions', await p.locator('[data-testid=back-to-plan]').count()===1);
  await p.locator('[data-testid=back-to-plan]').click();
  await p.getByRole('button',{name:/Save Workout/}).click();
  await p.getByText('Workout saved').waitFor({timeout:30000}).catch(()=>{});
  ok('Save Workout still saves, once, only when pressed', /Workout saved/.test(await text()) && saves===1, `saves=${saves}`);
  ok('no page errors', p.errs.length===0, p.errs.join(' | '));
  // A member who gave a goal and equipment at sign-up is not asked for them again.
  const u2=await mk({membership:member(),fitnessGoal:'build-muscle',equipment:'full-gym'});
  const p2=await open(b,u2,null);
  await p2.route('**/api/ai/build-my-program',async r=>{ if(r.request().method()==='GET') return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({remaining:2,monthlyLimit:2})}); return r.continue(); });
  const text2=()=>p2.evaluate(()=>document.body.innerText);
  await p2.goto('http://localhost:3000/training/build',{waitUntil:'domcontentloaded',timeout:120000}); await p2.getByText('Customise your workout style').waitFor({timeout:60000});
  let t2=await text2();
  ok('known answers · the builder opens on the training style, not on the goal', /Customise your workout style/.test(t2) && !/What.s your goal/.test(t2), t2.slice(0,200).replace(/\s+/g,' '));
  ok('known answers · it says which sign-up answers it is using', /Using your sign-up answers/.test(t2) && /Build muscle/.test(t2) && /Dumbbells, Barbell, Machines/.test(t2), t2.slice(0,400).replace(/\s+/g,' '));
  await p2.getByText('Full Body',{exact:true}).first().click(); await p2.getByRole('button',{name:/^Next/}).click(); await p2.waitForTimeout(500);
  t2=await text2();
  ok('known answers · Next goes past equipment to the details', /Set your workout details/.test(t2) && !/What equipment do you have/.test(t2), t2.slice(0,200).replace(/\s+/g,' '));
  await p2.goBack().catch(()=>{}); await p2.goto('http://localhost:3000/training/build',{waitUntil:'domcontentloaded',timeout:120000}); await p2.getByText('Customise your workout style').waitFor({timeout:60000});
  await p2.getByTestId('known-answers').getByRole('button',{name:'Change'}).click(); await p2.waitForTimeout(500);
  t2=await text2();
  ok('known answers · Change shows the goal question, with the sign-up goal already chosen', /What.s your goal/.test(t2) && await p2.getByRole('radio',{name:/Build muscle/}).getAttribute('aria-checked')==='true', t2.slice(0,200).replace(/\s+/g,' '));
  await p2.getByRole('button',{name:/^Next/}).click(); await p2.getByText('Full Body',{exact:true}).first().click(); await p2.getByRole('button',{name:/^Next/}).click(); await p2.waitForTimeout(500);
  t2=await text2();
  ok('known answers · after Change, equipment is asked too', /What equipment do you have/.test(t2), t2.slice(0,200).replace(/\s+/g,' '));
  ok('known answers · no page errors', p2.errs.length===0, p2.errs.join(' | '));
  await b.close();
  console.log(`\n${out.filter(Boolean).length}/${out.length} passed`);
  process.exit(out.every(Boolean)?0:1);
})();
