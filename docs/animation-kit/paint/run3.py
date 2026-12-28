import cv2,sys,json,os,subprocess,numpy as np,time,math;os.chdir('/tmp/claude-0/s/417933274276/scratchpad/eb');sys.path.insert(0,'../wh');import cfg;cv2.setNumThreads(1);os.environ['OMP_NUM_THREADS']='1'
R,k=sys.argv[1],sys.argv[2];w,h=432,768;W=cv2.imwrite;O=f'o/{R}{k}';T=f't_{R}{k}_';os.makedirs(O,exist_ok=True)
if os.path.exists(O+'/ok'):sys.exit()
Y,X=np.mgrid[0:h,0:w].astype(np.float32);t=json.load(open(f'../pr/h/Q{R}/tl.json'));c=[x[0] for x in t['cut']]+[t['D']];d=[c[i+1]-c[i] for i,n in enumerate(t['names']) if n==k][0]
g=cfg.S[R][k][2];S=[]
for i in range(math.ceil(d*12)+1):
    a=cv2.imread(f'../wh/f/{R}{k}/{i:03d}.jpg')
    if a is None:break
    S.append(np.clip(255*(cv2.resize(a,(w,h),interpolation=cv2.INTER_AREA)/255.)**(1/g),0,255).astype(np.uint8))
n=len(S);K=sorted(i for i in json.load(open(f'plan_{R}.json'))[k]['keys'] if os.path.exists(f'../fx/k{R}/{k}_{i:03d}.png'))
C=cv2.createCLAHE(3,(8,8));G=[C.apply(cv2.cvtColor(s,6)) for s in S];dis=cv2.DISOpticalFlow_create(2);dis.setFinestScale(0)
wp=lambda f,F:cv2.remap(f,X+F[...,0],Y+F[...,1],1,borderMode=1)
edge=lambda q:np.clip((q.astype(np.float32)-cv2.GaussianBlur(q.astype(np.float32),(0,0),4))*2+128,0,255).astype(np.uint8)
pos=lambda F:np.dstack([(X+F[...,0]).clip(0,w)/w*255,(Y+F[...,1]).clip(0,h)/h*255,X*0]).astype(np.uint8)
B={}
for q,k0 in enumerate(K):
    lo=0 if q==0 else (K[q-1]+k0)//2-1;hi=n-1 if q==len(K)-1 else min(n-1,(k0+K[q+1])//2+1)
    P=cv2.resize(cv2.imread(f'../fx/k{R}/{k}_{k0:03d}.png'),(w,h),interpolation=cv2.INTER_AREA)
    if k0>=n:k1=n-1
    W(T+'p.png',P);src=cv2.imread(f'../wh/f/{R}{k}/{k0:03d}.jpg');src=np.clip(255*(cv2.resize(src,(w,h),interpolation=cv2.INTER_AREA)/255.)**(1/g),0,255).astype(np.uint8);sg=C.apply(cv2.cvtColor(src,6))
    W(T+'ks.png',src);W(T+'ke.png',edge(sg));W(T+'kp.png',pos(np.zeros((h,w,2),np.float32)))
    if k0<n:B.setdefault(k0,{})[k0]=P
    for st in(1,-1):
        F=np.zeros((h,w,2),np.float32);pv=P;pg=sg;i=k0+st if k0<n else n-1
        while lo<=i<=hi and i>=0:
            a=dis.calc(G[i],pg,None);F=a+wp(F,a);W(T+'s.png',S[i]);W(T+'e.png',edge(G[i]));W(T+'o.png',pos(F));W(T+'v.png',wp(pv,a))
            subprocess.run(['ebsynth/bin/ebsynth','-style',T+'p.png','-guide',T+'ks.png',T+'s.png','-weight','4','-guide',T+'ke.png',T+'e.png','-weight','1','-guide',T+'kp.png',T+'o.png','-weight','1.5','-guide',T+'p.png',T+'v.png','-weight','0.6','-output',T+'r.png','-backend','cpu','-uniformity','3000','-patchsize','5','-searchvoteiters','6','-patchmatchiters','4'],stdout=subprocess.DEVNULL,check=True)
            pv=cv2.imread(T+'r.png');pg=G[i];B.setdefault(i,{})[k0]=pv;i+=st
        if k0>=n:break
# where two paintings overlap, pick the one nearer in time per pixel error, softly
for i,b in B.items():
    if len(b)==1:o=list(b.values())[0]
    else:
        (a,A),(c2,D)=sorted(b.items());m=(a+c2)/2;u=np.clip((i-m)/3+.5,0,1);u=0. if u<.4 else 1. if u>.6 else .5;o=np.clip(A*(1-u)+D*u,0,255).astype(np.uint8)
    W(f'{O}/{i:03d}.png',o)
open(O+'/ok','w').close();print(time.strftime('%T'),R+k,n,'frames keys',K,flush=True)
L=np.linspace(0,n-1,6).astype(int);W(f'o/{R}{k}.jpg',np.vstack([np.hstack([cv2.resize(S[i],(216,384)) for i in L]),np.hstack([cv2.resize(cv2.imread(f'{O}/{i:03d}.png'),(216,384),interpolation=3) for i in L])]))
