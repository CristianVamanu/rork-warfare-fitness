import sys, struct, numpy as np
d=np.load(sys.argv[1]); P=d['P'].astype(np.float64); I=d['I'].astype(np.int64)
x,y,z=P[:,0],P[:,1],P[:,2]; a=np.abs(x)
M=['none','chest','back','shoulders','biceps','triceps','forearms','traps','core','glutes','quads','hamstrings','calves']; K={m:i for i,m in enumerate(M)}
id=np.zeros(len(P),np.int64)
# arm: param along shoulder -> wrist
FEM=len(sys.argv)>3 and sys.argv[3]=='f'
HEM=0.452 if FEM else 0.392; HIPTOP=0.58 if FEM else 0.575; GL=0.455 if FEM else 0.43
s0=np.array([0.115,0.785] if FEM else [0.125,0.79]); w0=np.array([0.236,0.47] if FEM else [0.262,0.49]); dv=w0-s0; L=np.linalg.norm(dv); dv/=L
t=((a-s0[0])*dv[0]+(y-s0[1])*dv[1])/L
arm=(a>(0.108 if FEM else 0.118)+np.clip(0.74-y,0,1)*0.02)&(y<0.745)&(y>0.40)
front=z>-0.015
torso=~arm&(y>HIPTOP)&(y<0.80)
id[torso&front&(y>=0.675)]=K['chest']
id[torso&front&(y<0.675)]=K['core']
id[torso&~front]=K['back']
id[(y>=0.785)&(y<0.855)&(a>0.02)&(a<0.105)&(z<0.02)]=K['traps']
id[(~front)&(y>=0.74)&(y<0.80)&(a<0.045)]=K['traps']
id[(a>=0.10)&(y>=0.725)&(y<0.83)]=K['shoulders']
id[arm&(t<0.17)]=K['shoulders']
up=arm&(t>=0.17)&(t<0.50)
id[up&(z>-0.012)]=K['biceps']; id[up&(z<=-0.012)]=K['triceps']
id[arm&(t>=0.50)&(t<0.93)]=K['forearms']; id[arm&(t>=0.93)]=0
id[(a>w0[0])|((y<0.50)&(a>w0[0]-0.022))]=0
# hips and legs
hip=(y>HEM+0.02)&(y<=HIPTOP)&(a<0.125)
id[hip]=0; id[hip&(z<-0.012)&(y<HIPTOP-0.01)&(y>GL)]=K['glutes']
leg=(y<=HEM+0.02)&(a<0.14)
id[leg]=0
id[leg&(y>0.265)&(y<HEM)&(z>-0.004)]=K['quads']; id[leg&(y>0.265)&(y<HEM)&(z<=-0.004)]=K['hamstrings']
id[leg&(y>0.085)&(y<0.235)&(z<-0.012)]=K['calves']
# soften edges: diffuse the one-hot labels over the mesh, keep own-label weight
n=len(P); oh=np.zeros((n,len(M))); oh[np.arange(n),id]=1
_,wi=np.unique(np.round(P*20000).astype(np.int64),axis=0,return_inverse=True); wi=wi.reshape(-1); nw=wi.max()+1
oh_w=np.zeros((nw,len(M))); np.add.at(oh_w,wi,oh); oh_w/=np.maximum(oh_w.sum(1,keepdims=True),1e-9); oh=oh_w
Iw=wi[I]; E=np.concatenate([Iw[:,[0,1]],Iw[:,[1,2]],Iw[:,[2,0]]]); E=np.concatenate([E,E[:,::-1]])
deg=np.bincount(E[:,0],minlength=nw)[:,None]
for _ in range(10):
    acc=np.zeros_like(oh); np.add.at(acc,E[:,0],oh[E[:,1]]); oh=0.5*oh+0.5*acc/np.maximum(deg,1)
oh=oh[wi]
id2=oh[:,1:].argmax(1)+1; wt=oh[np.arange(n),id2]; wt=np.clip((wt-0.2)/0.5,0,1); id2[wt<=0]=0
N=d['N'].astype(np.float64); N/=np.linalg.norm(N,axis=1,keepdims=True)+1e-12; UV=d['UV']
np.savez(sys.argv[2]+'.npz',id=id2)
assert n<65536
pos=np.zeros((n,4),'<i2'); pos[:,0]=np.round(x*32767/0.5*0.5*2*0.5).astype('<i2')  # x in [-0.5,0.5] -> int16
pos[:,0]=np.round(x*65534).clip(-32767,32767); pos[:,1]=np.round((y-0.5)*65534).clip(-32767,32767); pos[:,2]=np.round(z*65534).clip(-32767,32767); pos[:,3]=np.round(wt*32767)
nr=np.zeros((n,4),'i1'); nr[:,:3]=np.round(N*127); nr[:,3]=id2
uv=np.round(np.clip(UV,0,1)*65535).astype('<u2')
with open(sys.argv[2]+'.bin','wb') as f:
    f.write(struct.pack('<II',n,len(I))); f.write(pos.tobytes()); f.write(nr.tobytes()); f.write(uv.tobytes()); f.write(I.astype('<u2').tobytes())
print(n,len(I),{m:int((id2==i).sum()) for i,m in enumerate(M)})
