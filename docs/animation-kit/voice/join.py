# wvoB.py R : joins whole-sentence takes WITHOUT cutting them; shot times come from the spoken words
import sys,json,re,numpy as np,soundfile as sf,subprocess
sys.path.insert(0,'../wh');import cfg
R=sys.argv[1];SR=48000;B=json.load(open(f'../wh/best{R}.json'));J=json.load(open('k/best.json'))['21'];BT=60/140;C=cfg.FLOW[R]
rd=lambda f:np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',f,'-af','highpass=f=65','-ac','1','-ar',str(SR),'-f','f32le','-'],capture_output=True).stdout,np.float32).astype(float)
nz=lambda s:re.sub(r'[^a-z0-9]','',s.lower());t=.75;L=[];out=[];WT=[];N=len(B)
for i in range(N+1):
    a=rd('../wh/'+B[str(i)]['f'] if i<N else J);e=np.sqrt(np.convolve(a*a,np.ones(480)/480,'same'));k=np.where(e>e.max()*.025)[0];s0=max(0,k[0]-1200);a=a[s0:k[-1]+4000];e=np.sqrt(np.convolve(a*a,np.ones(480)/480,'same'))
    # only over-long breaths (> .3 s) are shortened, to .22 s; everything else is left exactly as spoken
    q=e<e.max()*.03;keep=np.ones(len(a),bool);j=0
    while j<len(a):
        if q[j]:
            z=j
            while z<len(a) and q[z]:z+=1
            if z-j>.3*SR and z<len(a):
                m=(j+z)//2;d=(z-j-int(.22*SR))//2;keep[m-d:m+d]=False;x=min(240,m-d);a[m-d-x:m-d]*=np.linspace(1,0,x);a[m+d:m+d+240]*=np.linspace(0,1,240)
            j=z
        else:j+=1
    cum=np.cumsum(keep);b=a[keep];b=b*.11/np.sqrt((b[np.abs(b)>.02*np.abs(b).max()]**2).mean());b[-1500:]*=np.linspace(1,0,1500)
    st=[t];
    if i<N:
        W=[(nz(w),t+cum[int(np.clip(x*SR-s0,0,len(a)-1))]/SR) for w,x,_ in B[str(i)]['w']];WT.append(W);p=0
        for c in C['cut'][i]:
            c=c.split();n=next(n for n in range(p,len(W)) if [w for w,_ in W[n:n+len(c)]]==c);st.append(W[n][1]);p=n+1
    en=t+len(b)/SR;out.append((t,b));L.append([round(t,3),round(en,3),[round(x,3) for x in st]]);print(i,L[-1]);
    if i<N:t=en+C['gap'][i]
    if i in cfg.HIT[R][:1]:t=max(t,en+.12)+BT*1.5*3+.05
D=L[-1][1]+3.2;o=np.zeros(int(D*SR)+9)
for s,x in out:k=int(s*SR);o[k:k+len(x)]+=x[:len(o)-k]
import os;os.makedirs(f'h/Q{R}',exist_ok=True);sf.write(f'h/Q{R}/q.wav',o/np.abs(o).max()*.9,SR);subprocess.run(['ffmpeg','-y','-v','error','-i',f'h/Q{R}/q.wav','-af','acompressor=threshold=0.12:ratio=2.5:attack=8:release=140:makeup=1.6,equalizer=f=140:t=q:w=1:g=2,equalizer=f=3400:t=q:w=1:g=2,deesser=i=0.3,alimiter=limit=0.95','-ar','48000','-ac','1',f'h/Q{R}/vo.wav'])
json.dump(L,open(f'../wh/L{R}.json','w'));json.dump(WT,open(f'../wh/WT{R}.json','w'));print('total',D)
# captions: the script text, split at commas or every ~6 words, timed on the spoken words
T=json.load(open(f'../wh/t{R}.json'));CP=[]
for i,s in enumerate(T):
    w=s.split();W=WT[i];assert len(w)==len(W),(i,w,[x for x,_ in W]);g=[];cur=[]
    for n,x in enumerate(w):
        cur.append(n)
        if (x[-1] in ',.?' and len(cur)>1) or (len(cur)>=5 and len(w)-n-1>=3 and w[n+1] in('train','two','of','already')):g.append(cur);cur=[]
    if cur:g.append(cur) if len(cur)>1 or not g else g[-1].extend(cur)
    for m,c in enumerate(g):CP.append([W[c[0]][1]-.05,(W[g[m+1][0]][1]-.08) if m+1<len(g) else L[i][1]+.05,re.sub(r'[.,]$','',' '.join(w[n] for n in c))])
CP.append([L[N][0],L[N][1]+3,'Join us']);[print(c) for c in CP]
q=open(f'../wh/q{R}.tpl.js').read().replace('const V=CAPS',"const V="+json.dumps(CP)).replace('//PRE\n','//PRE\nconst WT='+json.dumps(WT)+';\n');open(f'../wh/q{R}.js','w').write(q)
