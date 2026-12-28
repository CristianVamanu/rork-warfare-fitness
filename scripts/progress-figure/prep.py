from load import *
import numba as nb
from scipy.sparse import coo_matrix,diags
S_=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def prep(k):
    P,U,F=scan(k);_,first,weld=np.unique((P*20000).round().astype(int),axis=0,return_index=True,return_inverse=True);weld=weld.ravel();p=P[first].copy();W=weld[F];W=W[(W[:,0]!=W[:,1])&(W[:,1]!=W[:,2])&(W[:,0]!=W[:,2])]
    f=k=='female';px,py,ang=(.128,.262,.235) if f else (.138,.275,.20)
    side=np.where(p[:,0]<0,-1.,1.);q=np.stack([p[:,0]*side-px,p[:,1]-py],1);d=np.array([.42,-1.])/np.hypot(.42,1)
    arm=S_(-.040,-.016,q[:,0]-np.maximum(0,-.045-q[:,1])*(.35 if f else .46));a=-ang*S_(-.03,.10,q@d)*arm
    x=q[:,0]*np.cos(a)-q[:,1]*np.sin(a)+px;y=q[:,0]*np.sin(a)+q[:,1]*np.cos(a)+py
    return np.stack([x*side,y,p[:,2]],1),W,first,weld,arm,U,F
@nb.njit
def rast(X,Y,D,F,C,W,H):
    z=np.full((H,W),-1e9);o=np.zeros((H,W,C.shape[1]));T=np.full((H,W),-1)
    for t in range(len(F)):
        a,b,c=F[t];x0,x1,x2=X[a],X[b],X[c];y0,y1,y2=Y[a],Y[b],Y[c];A=(x1-x0)*(y2-y0)-(x2-x0)*(y1-y0)
        if abs(A)<1e-9: continue
        for y in range(max(0,int(min(y0,y1,y2))),min(H-1,int(max(y0,y1,y2))+1)+1):
            for x in range(max(0,int(min(x0,x1,x2))),min(W-1,int(max(x0,x1,x2))+1)+1):
                u=((x1-x)*(y2-y)-(x2-x)*(y1-y))/A;v=((x2-x)*(y0-y)-(x0-x)*(y2-y))/A;w=1-u-v
                if u<-1e-6 or v<-1e-6 or w<-1e-6: continue
                d=u*D[a]+v*D[b]+w*D[c]
                if d>z[y,x]:
                    z[y,x]=d;T[y,x]=t
                    for i in range(C.shape[1]): o[y,x,i]=u*C[a,i]+v*C[b,i]+w*C[c,i]
    return z,o,T
def proj(p,j): # view plane coordinate and depth. 0 front,1 side (facing right),2 back
    return (p[:,0],p[:,2]) if j==0 else (p[:,2],p[:,0]*-1) if j==1 else (-p[:,0],-p[:,2])
