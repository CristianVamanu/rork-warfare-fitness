import json,subprocess,numpy as np,soundfile as sf
exec(open('prvo.py').read().split('A=[rd')[0].replace('bestY','bestZ'))
P=json.load(open('../wh/bestP.json'));B={str(i):q for i,q in enumerate([B['0'],B['1'],P['0'],P['1'],B['3'],B['4'],B['5'],B['6'],B['7']])};N=9;A=[rd(B[str(i)]['f']) for i in range(N)];d=[len(a)/SR for a,_ in A];st=[];t=.15
gap=[.35,.3,.45,.35,.35,.35,.3,.35]
for i in range(N):st.append(t);t+=d[i]+(gap[i] if i<8 else 0)
nz=lambda q:q.lower().strip('.,?!')
def w(i,x):return st[i]+next(b for q,b,_ in B[str(i)]['w'] if nz(q).startswith(x))-A[i][1]-.06
s=lambda i:st[i]-.1
T=dict(wf=s(1),day=w(1,'and'),pick=s(2),fat=w(2,'whether')+.1,sol=w(2,'train'),mus=w(2,'build'),prg=s(3),need=w(3,'what'),wks=st[3]+[b for q,b,_ in B['3']['w'] if nz(q)=='what'][1]-A[3][1]-.06,open=s(4),tr=s(5),bad=w(5,'and'),log=s(6)-.1,food=w(6,'track')+.2,week=w(6,'and')+.55,stop=s(7),fol=w(7,'just'),e=s(8))
T['D']=max(st[8]+d[8]+.9,T['e']+4.4);T={k:round(x*30)/30 for k,x in T.items()};k=list(T);print({a:round(T[b]-T[a],2) for a,b in zip(k,k[1:])},T['D'])
json.dump(T,open('../m3d/times3.json','w'));o=np.zeros(int(T['D']*SR)+99)
for (a,_),q in zip(A,st):m=int(q*SR);o[m:m+len(a)]+=a[:len(o)-m]
sf.write('rr/_v.wav',o/np.abs(o).max()*.9,SR);subprocess.run(['ffmpeg','-y','-v','error','-i','rr/_v.wav','-af','acompressor=threshold=0.12:ratio=2.5:attack=8:release=140:makeup=1.6,equalizer=f=140:t=q:w=1:g=2,equalizer=f=3400:t=q:w=1:g=2,deesser=i=0.3,alimiter=limit=0.95','-ar','48000','-ac','1','rr/promo3_vo.wav'])

NX="document.querySelector('[aria-label=\"Next program\"]').click()"
FB=lambda t:"(()=>{const b=[...document.querySelectorAll('[role=group] button')].find(x=>x.innerText==='%s');const g=b.parentElement;g.scrollLeft=b.offsetLeft-g.offsetLeft-g.clientWidth/2+b.offsetWidth/2;const r=b.getBoundingClientRect();b.click();return [r.x+r.width/2,r.y+r.height/2]})()"%t
o=T['pick'];d=T['prg']-o;ev=[[x,NX] for x in(.35,.85,1.35,1.9,2.45)]
ev+=[[T['fat']-o,FB('Lose fat')],[T['sol']-o,FB('Army style')],[T['mus']-o,FB('Muscle')]]
ev+=[[T['mus']-o+.3,"window.__a=setInterval(()=>{if(/alpha/i.test(document.querySelectorAll('h2')[0].innerText))clearInterval(window.__a);else %s},200)"%NX.replace('Next','Previous')],[d-.32,"(()=>{const r=[...document.querySelectorAll('a')].find(x=>/see the program/i.test(x.innerText)).getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()"]]
J=json.load(open('../lk/film.json'));J['prog']['ev']=sorted(ev,key=lambda x:x[0])
R="document.querySelector('[aria-label=Forward]').click()";q=T['prg']
J['ab']={'url':'/programs/alpha-bulk','ev':[[T['need']-q-.3,R],[T['need']-q-.05,R],[T['wks']-q-.3,R],[T['wks']-q-.05,R]]}
J['prog']['warm']=['Lose fat','Army style','Muscle','All']
json.dump(J,open('../lk/film.json','w'));print('film',round(d,2),round(T['open']-q,2))
