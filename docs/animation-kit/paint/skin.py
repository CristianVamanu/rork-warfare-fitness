# skin.py R shot idx gB gG gR : darken painted skin inside the person's mask
import cv2,numpy as np,sys,os
R,k,i=sys.argv[1:4];g=np.float32(list(map(float,sys.argv[4:7])));f=f'fx/k{R}/{k}_{int(i):03d}.png';b=f'eb/orig_{R}{k}_{i}.png'
if not os.path.exists(b):cv2.imwrite(b,cv2.imread(f))
a=cv2.imread(b).astype(np.float32);h,s,v=cv2.split(cv2.cvtColor(a.astype(np.uint8),cv2.COLOR_BGR2HSV))
d=[p for p in(f'wh/cut/{R}{k}/{int(i):03d}.webp',f'wh/cut/{R}{k}/{int(i):03d}.png') if os.path.exists(p)]
import glob
M=sorted(glob.glob(f'wh/m*/{R}{k}/{int(i):03d}.*'));z=(a.shape[1],a.shape[0])
al=cv2.dilate(cv2.resize(cv2.imread(M[0],0),z),np.ones((5,5)))>90 if M else cv2.resize(cv2.imread(d[0],-1)[...,3],z)>110 if d else np.ones(h.shape,bool)
print(k,'mask' if M else 'cut' if d else 'NO MASK',al.mean().round(2))
m=((h<24)|(h>150))&(s>45)&(v>70)&al
m=cv2.GaussianBlur(cv2.morphologyEx(m.astype(np.float32),cv2.MORPH_OPEN,np.ones((3,3))),(0,0),1.2)[...,None]
cv2.imwrite(f,np.clip(a*(1-m)+a*g*m,0,255).astype(np.uint8))
