import cv2,numpy as np,subprocess,io
import os
R=os.path.abspath(os.path.join(os.path.dirname(__file__),'..','..'))+'/'
BOX={'male':[(16,18,350,915),(361,29,149,905),(516,27,323,906)],'female':[(856,76,269,861),(1135,68,157,868),(1306,79,225,857)]}
def views(k):
    i=cv2.imread(os.path.join(os.path.dirname(os.path.abspath(__file__)),'reference.jpg'));m=(i.min(2)<232).astype('uint8');m=cv2.morphologyEx(m,cv2.MORPH_OPEN,np.ones((3,3)));o=[]
    for x,y,w,h in BOX[k]:
        P=12;c=i[max(0,y-P):y+h+P,max(0,x-P):x+w+P];q=m[max(0,y-P):y+h+P,max(0,x-P):x+w+P].copy();n,l,s,_=cv2.connectedComponentsWithStats(q);j=1+np.argmax(s[1:,4]);o.append((c.copy(),(l==j).astype('uint8')))
    return o
def scan(k):
    b=subprocess.run(['git','-C',R,'show',f'80dd34d:public/progress/body-{k}.bin'],capture_output=True).stdout;n,t=np.frombuffer(b,'<u4',2)
    return np.frombuffer(b,'<i2',n*4,8).reshape(-1,4)[:,:3]/65534,np.frombuffer(b,'<u2',n*2,8+n*12).reshape(-1,2)/65535,np.frombuffer(b,'<u2',t*3,8+n*16).reshape(-1,3).astype(int)
def sil(P,F,ax,s,W,H,ox,oy):
    q=np.stack([ox+P[:,ax]*s,oy-P[:,1]*s],1);m=np.zeros((H,W),'uint8')
    cv2.fillPoly
    for t in np.round(q[F]).astype('int32'): cv2.fillConvexPoly(m,t,1)
    return m
def old(f): return cv2.imdecode(np.frombuffer(subprocess.run(['git','-C',R,'show','80dd34d:public/progress/'+f],capture_output=True).stdout,'uint8'),1)
