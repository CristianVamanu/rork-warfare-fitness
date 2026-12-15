"""Bake the muscle map onto the model's own surface (its UV texture space).

For every texel of the surface: which muscle region it is, and the painted
shading for it. The paintings (front, back, side) are only used where that
view really sees the surface (depth-tested), weighted by how squarely it faces
the view; everything else is filled from the surface itself. Coverage is
decided by anatomy (bare skin of torso, arms, legs; glutes on the shorts), not
by where the paint happened to land, so no bare patch can be left inside a muscle.
"""
import sys, json, numpy as np, cv2
sex=sys.argv[1]; FEM=sex=='female'; OUT=sys.argv[2]; T=2048
M=['none','chest','back','shoulders','biceps','triceps','forearms','traps','core','glutes','quads','hamstrings','calves','obliques']
K={m:i for i,m in enumerate(M)}
d=np.load(f'model/{sex}T.npz'); P=d['P'].astype(np.float64); N=d['N'].astype(np.float64); UV=d['UV'].astype(np.float64); I=d['I'].astype(np.int64)
rule=np.load(f'model/bodyT-{sex}.npz')['id']
alb=cv2.resize(cv2.imread(f'model/{sex}T_base.jpg'),(T,T),interpolation=cv2.INTER_AREA)

# ---- 1. rasterise the surface into UV space: position, normal, rule id per texel
POS=np.zeros((T,T,3),np.float32); NRM=np.zeros((T,T,3),np.float32); RID=np.zeros((T,T),np.uint8); OK=np.zeros((T,T),bool)
uvp=UV*T
for tri in I:
    a,b,c=uvp[tri]; x0=int(max(0,np.floor(min(a[0],b[0],c[0])))); x1=int(min(T-1,np.ceil(max(a[0],b[0],c[0])))); y0=int(max(0,np.floor(min(a[1],b[1],c[1])))); y1=int(min(T-1,np.ceil(max(a[1],b[1],c[1]))))
    if x1<x0 or y1<y0: continue
    den=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1])
    if abs(den)<1e-12: continue
    xs,ys=np.meshgrid(np.arange(x0,x1+1)+0.5,np.arange(y0,y1+1)+0.5)
    w0=((b[1]-c[1])*(xs-c[0])+(c[0]-b[0])*(ys-c[1]))/den; w1=((c[1]-a[1])*(xs-c[0])+(a[0]-c[0])*(ys-c[1]))/den; w2=1-w0-w1
    m=(w0>=-0.02)&(w1>=-0.02)&(w2>=-0.02)
    if not m.any(): continue
    yy=(ys[m]-0.5).astype(int); xx=(xs[m]-0.5).astype(int); W=np.stack([w0[m],w1[m],w2[m]],1)
    POS[yy,xx]=W@P[tri]; NRM[yy,xx]=W@N[tri]; RID[yy,xx]=rule[tri[W.argmax(1)]]; OK[yy,xx]=True
NRM/=np.linalg.norm(NRM,axis=2,keepdims=True)+1e-9
x,y,z=POS[...,0],POS[...,1],POS[...,2]; ax=np.abs(x)

# ---- 2. what each view really sees (depth buffers by painter's order)
def depth(u,v,dep,W,H,near_is_max):
    order=np.argsort(dep[I].mean(1)); order=order if near_is_max else order[::-1]
    buf=np.full((H,W),-9.0 if near_is_max else 9.0,np.float32); pts=np.stack([u,v],1)[I]; dm=dep[I].mean(1)
    for k in order: cv2.fillConvexPoly(buf,np.round(pts[k]).astype(np.int32),float(dm[k]))
    return buf
Hh=2000
uF=(P[:,0]+0.3)/0.6*1200; vF=(1-P[:,1])*Hh; uS=(P[:,2]+0.15)/0.3*600
views=[]
artFB=cv2.imread(f'ai/body-{sex}-art.png'); idsFB=cv2.imread(f'ai/body-{sex}-ids.png')[...,2]
artS=cv2.imread(f'ai/body-{sex}-side-art.png'); idsS=cv2.imread(f'ai/body-{sex}-side-ids.png')[...,2]
tu=np.clip((x+0.3)/0.6*1200,0,1199).astype(int); tv=np.clip((1-y)*Hh,0,Hh-1).astype(int); ts=np.clip((z+0.15)/0.3*600,0,599).astype(int)
TOL=0.012
for name,buf,dep,near_max,face,art,ids,uu in [
    ('front',depth(uF,vF,P[:,2],1200,Hh,True),z,True,NRM[...,2],artFB[:,:1200],idsFB[:,:1200],tu),
    ('back',depth(uF,vF,P[:,2],1200,Hh,False),z,False,-NRM[...,2],artFB[:,1200:],idsFB[:,1200:],tu),
    ('sideL',depth(uS,vF,P[:,0],600,Hh,False),x,False,-NRM[...,0],artS,idsS,ts),
    ('sideR',depth(uS,vF,P[:,0],600,Hh,True),x,True,NRM[...,0],artS,idsS,ts)]:
    dv=buf[tv,uu]; vis=(dep>=dv-TOL) if near_max else (dep<=dv+TOL)
    a=art[tv,uu].astype(np.float32)/255.0                      # BGR: B=coverage, G=strength, R=brightness
    w=np.clip(face,0,1)**3*(face>0.3)*vis*OK*(a[...,0]>0.5)   # only views that see the surface fairly squarely
    views.append((w,a[...,2],a[...,1],ids[tv,uu]//20))
Wsum=sum(v[0] for v in views)+1e-9
Vart=sum(v[0]*v[1] for v in views)/Wsum; Sart=sum(v[0]*v[2] for v in views)/Wsum
best=np.argmax(np.stack([v[0] for v in views]),0); aid=np.choose(best,[v[3] for v in views]).astype(np.uint8); known=Wsum>0.02

# ---- 3. anatomy: which texels are muscle at all
lum=alb.astype(np.float32).max(2)
# Cloth is dark AND where clothes are worn. Dark alone is not enough: armpits and knee creases are dark skin.
band=((y>0.37)&(y<0.61)) if not FEM else (((y>0.43)&(y<0.61))|((y>0.63)&(y<0.83)&(ax<0.125)))
cloth=(lum<78)&band; skin=OK&~cloth
s0=np.array([0.115,0.785] if FEM else [0.125,0.79]); w0_=np.array([0.236,0.47] if FEM else [0.262,0.49]); dv=w0_-s0; L=np.linalg.norm(dv); dv/=L
t=((ax-s0[0])*dv[0]+(y-s0[1])*dv[1])/L
arm=(ax>(0.108 if FEM else 0.118)+np.clip(0.74-y,0,1)*0.02)&(y<0.745)&(y>0.40)
HEM=0.452 if FEM else 0.392; HIP=0.58 if FEM else 0.575
hand=arm&(t>=0.93)|(ax>w0_[0])|((y<0.50)&(ax>w0_[0]-0.022))
neck_front=(z>0.0)&((ax/0.062)**2+((y-0.875)/0.08)**2<1.0)   # the throat, a rounded area, stays skin
neck_top=np.where(z<0.0,0.848,0.805+0.03*np.clip((ax-0.03)/0.04,0,1))   # the neck above the traps stays skin
gyc,gry=(0.512,0.058) if FEM else (0.497,0.066)
gl=OK&band&(NRM[...,2]<-0.2)&(((ax-0.058)/0.072)**2+((y-gyc)/gry)**2<1.0)   # one rounded shape per side; the whole shape, light folds of cloth included
zone=skin&(y>0.072)&(y<neck_top)&~hand&~neck_front&~gl
leg=(y<HEM+0.02); torso=~arm&~leg
# glutes: the back of the shorts, where the muscle is; neutral graphite, selectable

# ---- 4. region per texel: the painting's label where it is anatomically possible, else the rule
allowed=np.zeros((T,T,len(M)),bool)
for n in ['shoulders','biceps','triceps','forearms']: allowed[arm,K[n]]=True
for n in ['quads','hamstrings','calves']: allowed[leg,K[n]]=True
for n in ['chest','back','core','traps','shoulders']: allowed[torso&~leg,K[n]]=True
for n in ['biceps','triceps']: allowed[torso&~leg&(ax>0.10),K[n]]=True     # the top of the arm, where it meets the shoulder
for n in ['shoulders']: allowed[arm,K[n]]=True
ok_ai=known&np.take_along_axis(allowed,aid[...,None].astype(np.int64),2)[...,0]&(aid>0)
rid_ok=np.take_along_axis(allowed,RID[...,None].astype(np.int64),2)[...,0]&(RID>0)
rid=np.where(ok_ai,aid,np.where(rid_ok,RID,0)).astype(np.uint8)
# front/back sanity for labels that only exist on one side
front=z>-0.015
rid[zone&torso&~leg&(rid==K['chest'])&~front]=K['back']; rid[zone&torso&~leg&(rid==K['back'])&front&(y>=0.675)]=K['chest']; rid[zone&torso&~leg&(rid==K['back'])&front&(y<0.675)]=K['core']
rid[zone&torso&~leg&(rid==K['core'])&(NRM[...,2]<-0.3)]=K['back']
rid[zone&arm&(rid==K['biceps'])&(z<=-0.03)]=K['triceps']; rid[zone&arm&(rid==K['triceps'])&(z>0.01)]=K['biceps']
rid[zone&leg&(rid==K['quads'])&(NRM[...,2]<-0.35)&(y>0.265)]=K['hamstrings']; rid[zone&leg&(rid==K['hamstrings'])&(NRM[...,2]>0.35)]=K['quads']
rid[zone&leg&(y<0.19)]=K['calves']; rid[zone&leg&(y<0.228)&(NRM[...,2]>0.2)]=K['calves']; rid[zone&leg&(y>0.30)&(rid==K['calves'])]=np.where(z[zone&leg&(y>0.30)&(rid==K['calves'])]>-0.004,K['quads'],K['hamstrings'])
rid[~zone]=0
# unlabelled muscle texels take the nearest label (spread inside the atlas)
need=zone&(rid==0); filled=rid.copy()
for _ in range(120):
    if not (zone&(filled==0)).any(): break
    dil=cv2.dilate(filled,np.ones((3,3),np.uint8)); filled=np.where((filled==0)&zone,dil,filled)
rid=filled; rid[gl]=K['glutes']
# visual sub-regions (same muscle for the data, own colour)
rid[(rid==K['core'])&(ax>(0.046 if FEM else 0.054)+0.05*np.clip(y-0.60,0,0.1))]=K['obliques']   # widens a little towards the ribs
unlabelled=int((zone&(rid==0)).sum())
# an isolated scrap of surface with no labelled neighbour: label it by where it is on the body
lone=zone&(rid==0)
rid[lone&leg]=np.where(y[lone&leg]<0.245,K['calves'],np.where(z[lone&leg]>-0.004,K['quads'],K['hamstrings']))
rid[lone&arm]=np.where(t[lone&arm]>=0.5,K['forearms'],np.where(t[lone&arm]<0.17,K['shoulders'],np.where(z[lone&arm]>-0.012,K['biceps'],K['triceps'])))
lt=lone&~leg&~arm; rid[lt]=np.where(z[lt]<=-0.015,K['back'],np.where(y[lt]>=0.675,K['chest'],K['core']))
unlabelled=int((zone&(rid==0)).sum())

# ---- 5. shading: the painting where a view saw it, the surface's own light and dark elsewhere
own=np.clip(cv2.GaussianBlur(lum,(0,0),1.0)/255.0*1.25,0.55,1.0)
V=np.where(known,np.maximum(Vart,0.42),own); S=np.where(known,np.maximum(Sart,0.55),0.9)
V[gl]=np.clip(lum[gl]/255.0*2.2+0.30,0.4,1.0); S[gl]=1.0
cov=zone.astype(np.float32)
# the glutes fade out at their edge instead of ending on a line
gfall=np.clip(1.0-(((ax-0.058)/0.072)**2+((y-gyc)/gry)**2),0,1); cov=np.where(gl,np.clip(gfall*2.2,0,1)*0.85,cov)
art=np.zeros((T,T,3),np.uint8); art[...,2]=np.clip(V*255,0,255); art[...,1]=np.clip(S*255,0,255); art[...,0]=np.clip(cov*255,0,255)
# carry values a few texels past each chart edge so filtering never pulls in a neighbour
m=(cov>0).astype(np.uint8)
for _ in range(4):
    dil=cv2.dilate(art,np.ones((3,3),np.uint8)); grow=cv2.dilate(m,np.ones((3,3),np.uint8))&(1-OK.astype(np.uint8))&(1-m)
    art=np.where(grow[...,None]>0,dil,art); m=m|grow
cv2.imwrite(f'{OUT}/body-{sex}-muscle.png',art)
idimg=np.zeros((T,T,3),np.uint8); idimg[...,2]=rid*16; cv2.imwrite(f'{OUT}/body-{sex}-muscle-ids.png',idimg)
rep={'sex':sex,'texture':T,'surfaceTexels':int(OK.sum()),'muscleTexels':int((zone|gl).sum()),'unlabelledMuscleTexels':unlabelled,
     'paintedFromViews':int((known&zone).sum()),'filledFromSurface':int((~known&zone).sum()),
     'regions':{M[i]:int((rid==i).sum()) for i in range(1,len(M))}}
json.dump(rep,open(f'{OUT}/body-{sex}-muscle.json','w'),indent=1); print(json.dumps(rep))
