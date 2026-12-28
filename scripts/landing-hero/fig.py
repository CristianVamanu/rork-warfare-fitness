import numpy as np, cv2, sys
import subprocess
b=subprocess.run(['git','show','80dd34d:public/progress/body-male.bin'],capture_output=True,check=True).stdout  # the old scan, no longer shipped
nv,nt=[int(x) for x in np.frombuffer(b,'<u4',2)]
P=np.frombuffer(b,'<i2',nv*4,8).reshape(-1,4)[:,:3].astype(np.float32)/32767
N=np.frombuffer(b,'i1',nv*4,8+nv*8).reshape(-1,4)[:,:3].astype(np.float32)/127
T=np.frombuffer(b,'<u2',nt*3,8+nv*16).reshape(-1,3).astype(np.int64)
print(P.min(0),P.max(0))
def render(H=2400,yaw=0.0,ss=1):
    c,s=np.cos(yaw),np.sin(yaw)
    R=np.array([[c,0,s],[0,1,0],[-s,0,c]],np.float32)
    p=P@R.T; n=N@R.T
    ymin,ymax=p[:,1].min(),p[:,1].max(); sc=(H*0.94)/(ymax-ymin)
    W=int((p[:,0].max()-p[:,0].min())*sc+H*0.1)
    x=(p[:,0]-p[:,0].min())*sc+H*0.05; y=(ymax-p[:,1])*sc+H*0.03
    xy=np.stack([x,y],1)
    tz=p[T][:,:,2].mean(1); tn=n[T].mean(1); tn/=np.linalg.norm(tn,axis=1,keepdims=True)+1e-6
    order=np.argsort(tz)  # far first (z toward viewer = larger)
    fill=np.zeros((H,W),np.float32); wire=np.zeros((H,W),np.float32)
    pts=(xy[T]*16).astype(np.int32)
    for i in order:
        nz=tn[i,2]
        if nz<=0: continue
        rim=(1-nz)**2.2
        v=0.10+0.90*rim+0.10*max(0,tn[i,1])
        cv2.fillConvexPoly(fill,pts[i],float(v),lineType=cv2.LINE_AA,shift=4)
        cv2.polylines(wire,[pts[i]],True,0.0,1,cv2.LINE_AA,shift=4)  # hide lines behind
    # wire pass: draw visible edges on top using mask of front faces (after fill so hidden ones are covered)
    for i in order:
        if tn[i,2]<=0.05: continue
        cv2.polylines(wire,[pts[i]],True,float(0.25+0.75*(1-tn[i,2])),1,cv2.LINE_AA,shift=4)
    return fill,wire
if __name__=='__main__':
    f,w=render(1600,float(sys.argv[1]) if len(sys.argv)>1 else 0)
    np.save(sys.argv[2]+'_f.npy',f); np.save(sys.argv[2]+'_w.npy',w)
    o=np.clip(f*0.6+w*0.7,0,1); cv2.imwrite(sys.argv[2]+'.jpg',(o*255).astype(np.uint8))
