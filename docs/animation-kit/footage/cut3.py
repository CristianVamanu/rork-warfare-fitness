import cv2,numpy as np,glob,os,cfg,sys
n=0
for R in sys.argv[1]:
    for k in cfg.S[R]:
        if not cfg.S[R][k][7]:continue
        os.makedirs(f'cut/{R}{k}',exist_ok=True)
        for c in glob.glob(f'c/{R}{k}/[0-9][0-9][0-9].jpg'):
            o=c.replace('c/','cut/',1).replace('.jpg','.webp');m=c.replace('c/','m/',1)
            if os.path.exists(o) or not os.path.exists(m):continue
            a=cv2.imread(m,0).astype(np.float32)/255;a=np.clip((a-.25)/.5,0,1);b=(a>.5).astype(np.uint8);q,l,st,_=cv2.connectedComponentsWithStats(b)
            if q>1:big=np.isin(l,np.where(st[:,4]>12000)[0]);a*=cv2.dilate((big&(l>0)).astype(np.uint8),np.ones((9,9)))
            cv2.imwrite(o,np.dstack([cv2.imread(c),(cv2.GaussianBlur(a,(0,0),1)*255).astype(np.uint8)]),[cv2.IMWRITE_WEBP_QUALITY,92]);n+=1
print(n,'cut')
