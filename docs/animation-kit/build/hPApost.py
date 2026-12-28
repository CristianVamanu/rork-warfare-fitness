import cv2,numpy as np,json,sys,glob,os
cv2.setNumThreads(1);H,W=1920,1080
Y,X=np.mgrid[0:H,0:W].astype(np.float32);u=(X-W/2)/(W/2);v=(Y-H/2)/(H/2);r2=(u*u*.8+v*v)
VIG=np.clip(1.06-.34*r2**1.1,.25,1)[...,None].astype(np.float32);SCAN=(1-.07*(np.arange(H)%4<2)).astype(np.float32)[:,None,None]
rng=np.random.default_rng(3);GR=[cv2.GaussianBlur(rng.normal(0,1,(H,W)).astype(np.float32),(0,0),.7)*8 for _ in range(5)]
CAP=json.load(open('h/PA/cap.json')) if os.path.exists('h/PA/cap.json') else [];CI={}
def scale(a,z,sh=0):
    M=np.float32([[z,0,W/2*(1-z)+sh],[0,z,H/2*(1-z)]]);return cv2.warpAffine(a,M,(W,H),flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_REFLECT)
def post(a,q,n):
    f=a.astype(np.float32)
    if q['zm']>.01:
        s=cv2.resize(f,(W//2,H//2),interpolation=cv2.INTER_AREA);acc=0;N=9
        for i in range(N):
            z=1+q['zm']*i/N;acc=acc+cv2.warpAffine(s,np.float32([[z,0,W/4*(1-z)],[0,z,H/4*(1-z)]]),(W//2,H//2))
        f=cv2.resize(acc/N,(W,H))
    bx,by=int(q['bx']),int(q['by'])
    if bx>3:f=cv2.blur(cv2.blur(f,(bx|1,1)),((bx//2)|1,1))
    if by>3:f=cv2.blur(cv2.blur(f,(1,by|1)),(1,(by//2)|1))
    if q['gl']>.05:
        r=np.random.default_rng(n//2)
        for _ in range(9):
            y=int(r.integers(0,H-20));h=int(r.integers(10,170));f[y:y+h]=np.roll(f[y:y+h],int(r.normal(0,90)*q['gl']),1)
    s=cv2.resize(f,(W//4,H//4),interpolation=cv2.INTER_AREA);b=np.clip(s-70,0,None);b=cv2.GaussianBlur(b,(0,0),5)*.5+cv2.GaussianBlur(b,(0,0),18)*.42
    k=.14 if q['lb'] else 1
    f=f*(.92 if k<1 else 1)+k*cv2.resize(b,(W,H),interpolation=cv2.INTER_LINEAR)
    c=max(0,q['ca']-1.6) if q['lb'] else q['ca'];f=np.dstack([scale(f[...,0],1+c*.0011,-c*.55),f[...,1],scale(f[...,2],1-c*.0004,c*.55)])
    f=f*(.5+.5*VIG) if q['lb'] else f*VIG*SCAN+GR[n%5][...,None]
    f=f*(1-q['fl'])+255*q['fl']*np.float32([.8,.93,1])
    t=q['t']
    for i,(s0,e0) in enumerate(CAP):
        if s0<=t<e0:
            if i not in CI:CI[i]=cv2.imread(f'h/PA/cap/{i}.png',-1)
            o=CI[i];al=o[...,3:].astype(np.float32)/255*min(1,(t-s0)/.07+.35);g=np.clip((Y[1300:1700,:,None]-1300)/200,0,1)*np.clip((1700-Y[1300:1700,:,None])/90,0,1)*.4;f[1300:1700]*=1-g;f=f*(1-al)+o[...,:3]*al
    return np.clip(f,0,255).astype(np.uint8)
if __name__=='__main__':
    if len(sys.argv)>1:w,m=map(int,sys.argv[1].split('/'));L=[p for p in sorted(glob.glob('h/PA/raw/*.jpg')) if not os.path.exists('h/PA/post/'+os.path.basename(p)) or os.path.getmtime(p)>os.path.getmtime('h/PA/post/'+os.path.basename(p))][w::m]
    else:L=sorted(glob.glob('h/PA/raw/*.jpg'))
    for p in L:
        n=int(os.path.basename(p)[:4]);cv2.imwrite(f'h/PA/post/{n:04d}.jpg',post(cv2.imread(p),json.load(open(p[:-3]+'json')),n),[1,95])
