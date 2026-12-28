import sys;from fit import *
from scipy.sparse.csgraph import connected_components
k=sys.argv[1];FEM=k=='female'
p,W,first,weld,arm,U,F=prep(k);n0=len(p)
Zp=p[:,2]*SC+260;Yp=SC*.51-p[:,1]*SC
if FEM:
    # her hands: turned so the thumbs face forward
    sd=np.where(p[:,0]<0,-1.,1.);wr=(arm>.5)&(abs(Yp-575)<12)
    for s in(-1,1):
        e=(arm>.5)&(p[:,0]*s>0);c0=p[wr&(p[:,0]*s>0)].mean(0);t=.35*S_(430,570,Yp)*e*s;x,z=p[:,0]-c0[0],p[:,2]-c0[2];fade=S_(430,480,Yp)*e
        lx=c0[0]; x=p[:,0]-lx;p[:,0]=np.where(e,lx+x*np.cos(t)-z*np.sin(t),p[:,0]);p[:,2]=np.where(e,c0[2]+x*np.sin(t)+z*np.cos(t),p[:,2])
    Zp=p[:,2]*SC+260
pony=np.zeros(n0,bool)
if FEM: pony=((Yp<66)&(Zp<210+(66-Yp)*1.17))|((Yp>=60)&(Yp<152)&(Zp<199))
W=W[~pony[W].any(1)];F=F[~pony[weld][F].any(1)]
V=views(k);w=[760,520,760];C,M=zip(*[frame(*V[j],w[j]) for j in range(3)])
C=[c.copy() for c in C];M=[m.copy() for m in M]
# the far leg and foot are not part of the near one; hands that touch the shorts are parted from them
RL=dict(male=[(830,203),(850,200),(880,194),(900,190),(930,193),(960,197),(990,200),(1010,201),(1060,203),(1100,201),(1161,199)],female=[(850,206),(880,199),(900,196),(930,197),(960,201),(990,205),(1010,207),(1060,206),(1100,205),(1161,200)])[k]
yy,xx=np.mgrid[:1180,:520];a=np.array(RL,float);M[1][(yy>=a[0,0])&(xx<np.interp(yy,*a.T)-1)]=0
b=np.array([(258,1085),(266,1095),(280,1112),(310,1127),(350,1142),(380,1156)],float);M[1][(yy>1085)&(xx>262)&(yy<np.interp(xx,*b.T))]=0
if FEM:
    for x in(270,493): M[2][540:665,x-2:x+2]=0
q,_,_=front(k,p,W,C[0],M[0]);X,Y=q.T
# side: heights, then row by row depth
YK={'male':[(12,12),(50,48),(92,88),(115,112),(131,131),(164,158),(215,210),(313,304),(328,322),(433,433),(480,472),(705,705),(815,815),(1002,1007),(1160,1160)],'female':[(12,12),(56,60),(104,106),(130,130),(147,148),(173,174),(215,212),(352,360),(436,440),(456,455),(605,590),(810,810),(1010,1015),(1160,1160)]}[k]
YS=np.interp(Y,*np.array(YK,float).T)
R0={'male':[(830,203),(850,200),(880,194),(900,190),(930,193),(960,197),(990,200),(1010,201),(1060,203),(1100,201),(1161,199)],'female':[(28,240),(45,224),(60,210),(80,207),(100,208),(120,209),(140,217),(150,224),(160,227),(180,226),(195,218),(205,211),(215,207),(230,202),(250,199),(270,198),(290,200),(310,206),(318,208),None,(850,206),(880,199),(900,196),(930,197),(960,201),(990,205),(1010,207),(1060,206),(1100,205),(1161,200)]}[k]
rows=np.arange(1180);mk=M[1];rear=np.array([np.argmax(r) if r.any() else np.nan for r in mk],float);fr=np.array([519-np.argmax(r[::-1]) if r.any() else np.nan for r in mk],float)
g=[[]]
for e in R0: g.append([]) if e is None else g[-1].append(e)
for s in g:
    a=np.array(s,float);u=(rows>=a[0,0])&(rows<=a[-1,0]);rear[u]=np.interp(rows[u],*a.T)
def fill(v): i=np.flatnonzero(~np.isnan(v));return np.interp(rows,i,v[i])
rear=fill(rear);fr=fill(fr);rear[1148:]=rear[1148];fr[1148:]=fr[1148]
def ext(sel,T=9): # mesh depth range by row
    lo,hi=np.full(1180,np.nan),np.full(1180,np.nan)
    e=np.vstack([W[:,[0,1]],W[:,[1,2]],W[:,[2,0]]]);e=e[sel[e].all(1)]
    for t in np.linspace(0,1,5):
        y=np.clip((YS[e[:,0]]*(1-t)+YS[e[:,1]]*t).round().astype(int),0,1179);z=Zp[e[:,0]]*(1-t)+Zp[e[:,1]]*t
        l=np.full(1180,1e9);h=np.full(1180,-1e9);np.minimum.at(l,y,z);np.maximum.at(h,y,z);lo=np.fmin(lo,np.where(l<1e8,l,np.nan));hi=np.fmax(hi,np.where(h>-1e8,h,np.nan))
    return fill(lo),fill(hi)
tl,th=ext(arm<.35);tl[1148:]=tl[1140:1148].min();th[1148:]=th[1140:1148].max();al,ah=ext((arm>.65)&(YS>212))
AT={'male':[(215,205,288),(240,196,298),(270,192,290),(300,190,279),(330,189,278),(350,193,277),(380,202,267),(400,206,272),(430,214,282),(460,222,288),(500,245,293),(530,265,301),(550,274,309),(570,274,325),(600,276,332),(620,279,332),(645,290,325)],'female':[(215,222,288),(240,222,291),(270,223,289),(300,224,287),(330,228,288),(360,233,288),(390,238,286),(420,244,294),(450,249,299),(480,258,305),(510,268,313),(540,282,320),(560,288,327),(580,290,335),(600,292,338),(620,291,338),(645,300,328)]}[k]
AT=np.array(AT,float);pr,pf=np.interp(rows,AT[:,0],AT[:,1]),np.interp(rows,AT[:,0],AT[:,2]);sm=lambda v,s:gaussian_filter1d(v,s)
def aff(lo,hi,a,b,s):
    lo,hi=sm(lo,s),sm(hi,s);f=np.clip((b-a)/np.maximum(hi-lo,4),.45,np.where(rows>1110,1.0,1.7));i=lambda v:np.interp(YS,rows,v);return i((a+b)/2)+(Zp-i((lo+hi)/2))*i(f)
zt=aff(tl,th,sm(rear,.6),sm(fr,.6),.6);za=aff(al,ah,sm(pr,5),sm(pf,5),5);aw=arm*S_(212,262,YS);ZS=zt*(1-aw)+za*aw
Y=np.minimum(Y,1160);P=np.stack([X,Y,ZS],1)
# back: outline to outline
BK={'male':[(388,12),(333,55),(331,95),(343,124),(346,155),(347,166),(270,213),(215,285),(198,395),(183,550),(220,637),(215,556),(258,405),(277,345),(303,440),(297,473),(254,697),(275,830),(250,910),(262,1060),(234,1148),(300,1158),(305,1060),(337,910),(330,852),(378,712),(388,650)],'female':[(380,12),(345,45),(338,82),(335,108),(343,137),(348,160),(347,192),(278,222),(262,285),(247,410),(236,560),(265,650),(266,575),(294,410),(311,345),(321,415),(303,452),(272,595),(293,800),(275,910),(290,1070),(276,1150),(333,1157),(333,1060),(350,910),(348,852),(383,618),(384,600)]}[k]
BC={'male':386,'female':381}[k]
_,o_,t=rast(760-X,Y,-ZS,W,arm[:,None],760,1180);a_=(o_[:,:,0]>.5)&(t>=0);b_=(o_[:,:,0]<=.5)&(t>=0);K3=np.ones((3,3));t[(cv2.dilate(a_.astype('uint8'),K3)>0)&(cv2.dilate(b_.astype('uint8'),K3)>0)&(np.arange(1180)[:,None]>(370 if FEM else 365))]=-1;g=cont((t>=0).astype('uint8'));bq=cont(M[2]);A,B=[],[]
for s in((0,) if FEM else (0,1)):
    l=np.array([[*((760-e[2]) if s==0 else 760-(2*CEN[k][1]-e[2]),e[3]),*((2*BC-b[0]) if s==0 else b[0],b[1])] for e,b in zip(OUT[k],BK)],float)
    if s==1 and not FEM: l[:,0]+=np.interp(l[:,1],[840,1000],[0,14])
    ia=[np.argmin(((g-e[:2])**2).sum(1)) for e in l];ib=[np.argmin(((bq-e[2:])**2).sum(1)) for e in l]
    for i in range(len(l)-1):
        _,da=res(seg(g,ia[i],ia[i+1]),2);n=max(2,int(da/18)+1);A+=list(res(seg(g,ia[i],ia[i+1]),n)[0][1:]);B+=list(res(seg(bq,ib[i],ib[i+1]),n)[0][1:])
A,B=np.array(A),np.array(B)
if FEM: A=np.vstack([A,np.stack([2*383.5-A[:,0],A[:,1]],1)]);B=np.vstack([B,np.stack([2*BC-B[:,0],B[:,1]],1)])
v=np.full((1180,1520,3),255,'uint8');v[:,:760][t>=0]=180;v[:,760:]=C[2]
for i,(a,b) in enumerate(zip(A,B)): co=tuple(int(x) for x in np.random.RandomState(i//4).randint(0,220,3));cv2.circle(v,tuple(a.astype(int)),3,co,-1);cv2.circle(v,(int(b[0])+760,int(b[1])),3,co,-1)
cv2.imwrite(f'dbg-{k}.jpg',v)
_,u=np.unique(A.round(),axis=0,return_index=True);rb=RBFInterpolator(A[u],B[u],kernel='thin_plate_spline',smoothing=4.,neighbors=60)
XB=rb(np.stack([760-X,Y],1))
SV=np.stack([ZS,YS],1)
tri=[W];cnt=n0
if FEM:
    cl=np.array([(240,40),(226,27),(208,25),(193,37),(187,60),(186,100),(186,150),(187,200),(187,240),(192,280),(197,308)],float);hz=np.array([7,10,12,16,21,24,27,23,16,9,1.]);hx=np.array([12,20,27,33,39,38,34,25,14,8,1.])
    s=np.r_[0,np.cumsum(np.hypot(*np.diff(cl,axis=0).T))];from scipy.interpolate import PchipInterpolator as PC;u=np.linspace(0,s[-1],60);c=PC(s,cl)(u);d=np.gradient(c,axis=0);d/=np.hypot(*d.T)[:,None];nn=np.stack([-d[:,1],d[:,0]],1);hz=PC(s,hz)(u);hx=PC(s,hx)(u);th_=np.linspace(0,2*np.pi,28,endpoint=False);v=[]
    for i in range(60): o=c[i]+np.outer(np.sin(th_)*hz[i],nn[i]);v.append(np.stack([CEN[k][1]+np.cos(th_)*hx[i],o[:,1],o[:,0]],1))
    v=np.concatenate(v);T=np.array([[a*28+b,a*28+(b+1)%28,(a+1)*28+b] for a in range(59) for b in range(28)]+[[a*28+(b+1)%28,(a+1)*28+(b+1)%28,(a+1)*28+b] for a in range(59) for b in range(28)])
    tri.append(T+cnt);P=np.vstack([P,v]);SV=np.vstack([SV,v[:,[2,1]]]);bx=rb(np.stack([760-v[:,0],np.minimum(v[:,1],235)],1));bx[:,0]=386+(v[:,0]-CEN[k][1])*-1.05;bx[:,1]=v[:,1];XB=np.vstack([XB,bx])
WW=np.vstack(tri);G=np.stack([(P[:,0]-CEN[k][1])/SC,.51-P[:,1]/SC,(P[:,2]-250)/SC],1);N=len(G)
def nrm(G,T):
    c=np.cross(G[T[:,1]]-G[T[:,0]],G[T[:,2]]-G[T[:,0]]);n=np.zeros_like(G)
    for i in range(3): np.add.at(n,T[:,i],c)
    return n/np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-12)
if FEM:
    n=nrm(G,tri[1]);
    if ((G[n0:]-np.array([0,0,0]))[:,0]*n[n0:,0]).sum()<0: tri[1]=tri[1][:,::-1];WW=np.vstack(tri)
E_=np.vstack([WW[:,[0,1]],WW[:,[1,2]],WW[:,[2,0]]]);Ad=coo_matrix((np.ones(len(E_)*2),(np.r_[E_[:,0],E_[:,1]],np.r_[E_[:,1],E_[:,0]])),(N,N)).tocsr();Ad.data[:]=1;avg=diags(1/np.maximum(1,np.asarray(Ad.sum(1)).ravel()))@Ad
def smooth(v,n):
    for _ in range(n): v=.5*v+.5*(avg@v)
    return v
n=nrm(G,WW);nl=smooth(n,8);nl/=np.maximum(np.linalg.norm(nl,axis=1,keepdims=True),1e-9)
# what each picture can see
def vis(h,y,d,W_=760):
    z,_,_=rast(h,y,d,WW,np.zeros((N,1)),W_,1180);z=cv2.dilate(z,np.ones((5,5)));return (d>z[np.clip(y.round().astype(int),0,1179),np.clip(h.round().astype(int),0,W_-1)]-14).astype(float)
half=np.where(G[:,0]<0,-1,1);dx=abs(G[:,0])*SC
vf=vis(P[:,0],P[:,1],P[:,2]);vb=vis(760-P[:,0],P[:,1],-P[:,2]);vs=np.ones(N)
for s in(-1,1): e=vis(P[:,2],P[:,1],G[:,0]*s*SC,520);vs=np.where(half==s,e,vs)
vs=np.where(smooth(vs,4)<.75,0,vs)
AW=np.r_[arm,np.zeros(N-n0)];inner=np.where((AW>.6)|(P[:,1]>(630 if FEM else 725)),1.,0.)*(np.arange(N)<n0)   # insides of arms and legs, in no picture, borrow the outside
wf=np.clip(nl[:,2]+.10,0,1)**2.2*(.02+vf);wb=np.clip(-nl[:,2]+.10,0,1)**2.2*(.02+vb);ws=np.clip(abs(nl[:,0])-.25,0,1)**1.7*1.1*np.where(nl[:,0]*half>0,vs,inner)
face=S_(178,160,P[:,1])*(P[:,2]>262);ws*=1-.0*face
w3=np.stack([wf,ws,wb],1)+np.stack([nl[:,2]>0,nl[:,0]*0,nl[:,2]<=0],1)*1e-3;w3/=w3.sum(1,keepdims=True);w3=smooth(w3,7);w3/=w3.sum(1,keepdims=True)
np.savez(f'b-{k}.npz',G=G,n=n,w3=w3,vs=vs,P=P,SV=SV,XB=XB,WW=WW)
# picture atlas
AT_=2048;sc=AT_/1180;cx=[(150,610),(140,360),(160,600)];Tx=np.zeros((AT_,AT_,3),'uint8');off=[];o=0;uv=[]
for j in range(3):
    c,m=C[j].copy(),M[j].copy();h,s,v=cv2.split(cv2.cvtColor(c,cv2.COLOR_BGR2HSV));L=c.min(2);yy,xx=np.mgrid[:1180,:c.shape[1]]
    hole=((h<24)&(s>110)&(v>60)&(yy>(540 if FEM else 640))&(yy<(610 if FEM else 700)));sx=(cv2.boxFilter((L<60).astype('float32'),-1,(41,41))>.45);hole&=sx&(m>0)
    core=cv2.erode(m,np.ones((9,9)));sock=(yy>1018)&(yy<1062)&(c.max(2)<135)&(cv2.erode(m,np.ones((3,3)))>0)&((core>0)|(j==2)&(cv2.erode(m,np.ones((5,5)))>0)); hole|=sock
    hole=cv2.dilate(hole.astype('uint8'),np.ones((13,13)))
    keep=cv2.erode(m,np.ones((5,5)));near=m-cv2.erode(m,np.ones((15,15)));keep[(near>0)&(c.max(2)>120)&(yy<(330 if FEM and j!=0 else 60 if not FEM else 110))&(s<110)&((j!=1)|(xx<(255 if FEM else 330)))]=0
    keep[(near>0)&((L>205)|(L>135)&(s<75))&(yy<(1000))&(yy>200)]=0;keep[(near>0)&(j==1)&(yy>1085)&(L<150)]=0;keep[(near>0)&(L>95)&(cv2.boxFilter((L<60).astype('float32'),-1,(25,25))>.3)&(yy>420)&(yy<720)&(s<90)]=0
    keep=cv2.morphologyEx(keep,cv2.MORPH_OPEN,np.ones((3,3)))
    def nearest(kp):
        _,lab=cv2.distanceTransformWithLabels(1-kp,cv2.DIST_L2,5,labelType=cv2.DIST_LABEL_PIXEL);ys,xs=np.nonzero(kp);lut=np.zeros((lab.max()+1,2),int);lut[lab[ys,xs]]=np.stack([ys,xs],1);f=lut[lab];return c[f[:,:,0],f[:,:,1]]
    far=cv2.GaussianBlur(nearest(cv2.erode(keep,np.ones((13,13)))),(0,0),4).astype(float);d=cv2.distanceTransform(1-keep,cv2.DIST_L2,5);t_=np.clip((d-1.5)/4,0,1)[:,:,None];c2=(nearest(keep)*(1-t_)+far*t_).astype('uint8');c2=cv2.inpaint(c2,hole,5,cv2.INPAINT_TELEA)
    a,b=cx[j];wd=int((b-a)*sc);u=cv2.resize(c2[:,a:b],(wd,AT_),interpolation=cv2.INTER_LANCZOS4).astype(float);u*=1-.17*S_(985,1020,np.arange(AT_)/sc)[:,None,None];u=np.clip(u+.55*(u-cv2.GaussianBlur(u,(0,0),2.2)),0,255);Tx[:,o:o+wd]=u;off.append(o)
    pull=7*np.clip(1-abs(nl[:,2])*1.6,0,1)*np.sign(nl[:,0]);hq=[P[:,0]-pull,SV[:,0],XB[:,0]+pull][j];vq=[P[:,1],SV[:,1],XB[:,1]][j];uv.append(np.stack([(o+(np.clip(hq,a+1,b-1)-a)*sc)/AT_,vq*sc/AT_],1));o+=wd+8
cv2.imwrite(f'atlas-{k}.png',Tx);print(k,'atlas width',o,'verts',N)
cv2.imwrite(f'body-{k}-skin.webp',Tx,[cv2.IMWRITE_WEBP_QUALITY,88])
# write: per seam vertex for the muscle map, extra points use an empty corner
ids=old(f'body-{k}-muscle-ids.png')[:,:,2];e=np.argwhere(cv2.erode((ids==0).astype('uint8'),np.ones((9,9))));e=e[0]/ids.shape[0]
ri=(ids[(U[:,1]*(ids.shape[0]-1)).round().astype(int),(U[:,0]*(ids.shape[1]-1)).round().astype(int)]/16).round();chest=np.r_[(ri==1)&(P[weld][:,1]>(342 if FEM else 338)),np.zeros(N-n0,bool)]   # the ribs under the chest are not chest
idx=np.r_[weld,np.arange(n0,N)];UV=np.vstack([U,np.tile(e[::-1],(N-n0,1))]);T=np.vstack([F]+([tri[1]-n0+len(weld)] if FEM else []));used=np.unique(T);re=np.zeros(len(idx),int);re[used]=np.arange(len(used));T=re[T];idx=idx[used];UV=UV[used];nv=len(idx);assert nv<65536
u16=lambda a:np.clip(a*65535,0,65535).round().astype('<u2');b=np.array([nv,len(T)],'<u4').tobytes()+np.hstack([np.clip(G[idx]*65534,-32767,32767),np.zeros((nv,1))]).round().astype('<i2').tobytes()+np.hstack([n[idx]*127,np.zeros((nv,1))]).round().astype('i1').tobytes()
for a in[UV]+[a[idx] for a in uv]: b+=u16(a).tobytes()
b+=np.hstack([w3[idx]*255,np.where((idx<n0)&~chest[used],255,0)[:,None]]).round().astype('u1').tobytes()+T.astype('<u2').tobytes();open(f'body-{k}.bin','wb').write(b);print(nv,len(T),len(b))
