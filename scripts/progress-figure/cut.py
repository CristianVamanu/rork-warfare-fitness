"""Six cut-outs from the owner's picture, untouched, and the muscle numbers of each."""
import sys;from fit import *
K=2 # picture pixels are doubled so phone screens stay crisp
out=[]
for k in('male','female'):
    d=np.load(f'b-{k}.npz');P,SV,XB,WW=d['P'],d['SV'],d['XB'],d['WW'];p,W,first,weld,arm,U,F=prep(k)
    ids=old(f'body-{k}-muscle-ids.png')[:,:,2];h=ids.shape[0]-1;F=F[np.isin(weld[F],np.unique(WW)).all(1)]
    sheet=[];ms=[]
    for j,(c,m) in enumerate(views(k)):
        w=[760,520,760][j];ys=np.flatnonzero(m.any(1));xs=np.flatnonzero(m.any(0));f=SC/(ys[-1]-ys[0]);bx=(max(0,xs[0]-5),min(c.shape[1],xs[-1]+6));top=ys[0]-5;H_=ys[-1]+6-top
        # cut out: how white a pixel near the edge is tells how much of the figure is in it
        C=c.astype(float);far=255-C;core=cv2.erode(m,np.ones((9,9)));zone=cv2.dilate(m,np.ones((9,9)))
        _,lab=cv2.distanceTransformWithLabels(1-core,cv2.DIST_L2,5,labelType=cv2.DIST_LABEL_PIXEL);y_,x_=np.nonzero(core);lut=np.zeros((lab.max()+1,2),int);lut[lab[y_,x_]]=np.stack([y_,x_],1);q=lut[lab];Fg=cv2.blur(C[q[:,:,0],q[:,:,1]],(5,5))
        a=np.clip((far*(255-Fg)).sum(2)/np.maximum(((255-Fg)**2).sum(2),1),0,1);dist=cv2.distanceTransform(m,cv2.DIST_L2,5);sat=C.max(2)-C.min(2);a=np.where(dist>3.5,1,np.where((dist>1.5)&(far.max(2)>60),np.maximum(a,.35+.65*a**.5),a))
        a=np.where(core>0,1,a)*(zone>0);a[(a<.10)]=0
        n_,L_,s_,_=cv2.connectedComponentsWithStats((a>0).astype('uint8'));a=a*(L_==1+np.argmax(s_[1:,4]))
        yg=(np.arange(c.shape[0])[:,None]-ys[0])*f+SC*.01;edge=cv2.distanceTransform((c.min(2)<240).astype('uint8'),cv2.DIST_L2,5)<16;pale=(sat<34)&edge&(yg<985);a=np.where(pale,np.minimum(a,np.clip((228-c.min(2))/75,0,1)),a)
        rgb=np.where(a[:,:,None]>.02,np.clip((C-255*(1-a[:,:,None]))/np.maximum(a[:,:,None],.15),0,255),Fg);rgb=np.where((core[:,:,None]>0)&(a[:,:,None]>=1),C,rgb)
        crop=lambda i:i[max(0,top):top+H_,bx[0]:bx[1]]
        big=lambda i:cv2.resize(crop(i),None,fx=K,fy=K,interpolation=cv2.INTER_LANCZOS4)
        A=np.clip(big(a),0,1);RGB=np.clip(big(rgb),0,255);RGB=np.clip(RGB+.7*(RGB-cv2.GaussianBlur(RGB,(0,0),1.8)),0,255)
        img=np.dstack([RGB,A*255]).round().astype('uint8');cv2.imwrite(f'cut-{k}-{j}.webp',img,[cv2.IMWRITE_WEBP_QUALITY,90])
        # muscles
        HQ=[(P[:,0],P[:,1],P[:,2]),(SV[:,0],SV[:,1],-P[:,0]),(XB[:,0],XB[:,1],-P[:,2])][j]
        x=HQ[0][weld];y=HQ[1][weld];_,o,t=rast(x,y,HQ[2][weld],F,U*h,w,1180);g=ids[np.clip(o[:,:,1],0,h).astype(int),np.clip(o[:,:,0],0,h).astype(int)];g=np.where(t<0,0,(g/16).round()).astype('uint8')
        if j<2: g[(g==1)&(np.arange(1180)[:,None]>(345 if k=='female' else 336))]=0
        yy,xx=np.mgrid[:1180,:w];el=lambda x,y,rx,ry:((xx-x)/rx)**2+((yy-y)/ry)**2<1;fem=k=='female'
        g[yy>([1001,1006,1004] if not fem else [1008,1013,1016])[j]]=0        # socks are not calves
        gc,_=frame(c,m,w);dark=cv2.GaussianBlur(gc.max(2).astype('float32'),(0,0),2)<78
        if j==1: g[((g==0)|(g==9))&(el(226,565,40,78) if not fem else el(232,535,46,70))&dark]=9;g[(g==9)&~(el(226,565,40,78) if not fem else el(232,535,46,70))]=0
        if fem:
            if j==0: g[((g==0)|(g==1))&(el(335,305,46,42)|el(419,305,46,42)|el(377,306,40,36))]=1
            if j==1: g[((g==0)|(g==1))&el(322,308,40,42)&dark&(xx>288)]=1
            if j==2: g[dark&(yy<255)]=0;g[(g==0)&dark&(yy>255)&(yy<384)&(abs(xx-381)<78)]=2
            if j==2: g[(g==9)&(yy<456)]=2
            if j!=2: g[dark&(yy<235)]=0
        # grid space back to the picture
        Hm=np.array([[f,0,w/2-f*(xs[0]+xs[-1])/2],[0,f,SC*.01-f*ys[0]]]);g=cv2.warpAffine(g,Hm,(c.shape[1],c.shape[0]),flags=cv2.INTER_NEAREST|cv2.WARP_INVERSE_MAP);g=crop(g)
        s=np.zeros_like(g);best=np.full(g.shape,.0)
        for i in range(1,14):
            b=cv2.GaussianBlur((g==i).astype('float32'),(0,0),2.5);u=b>np.maximum(best,.5);s[u]=i;best=np.maximum(best,b)
        s[crop(a)<.5]=0;ms.append(s);sheet.append(img);out.append((k,j,img,s))
        cv2.imwrite(f'cut-{k}-{j}-m.png',s*16)
import colorsys
v=[]
for k,j,im,s in out:
    a=im[:,:,3:]/255.;b=im[:,:,:3]*a+np.array([12,11,10])*(1-a);t=cv2.resize(s,(im.shape[1],im.shape[0]),interpolation=0);o=b.copy()
    for i in range(1,14):
        o[t==i]=b[t==i]*.45+np.array(colorsys.hsv_to_rgb(i*.38%1,.9,1))*255*.55
    z=np.vstack([b,o]);v.append(cv2.copyMakeBorder(z,0,3760-z.shape[0],0,10,cv2.BORDER_CONSTANT,value=(12,11,10)))
v=np.hstack(v);cv2.imwrite('cut.jpg',cv2.resize(v,None,fx=2560/v.shape[1],fy=2560/v.shape[1],interpolation=3))
