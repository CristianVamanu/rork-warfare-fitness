import sys, numpy as np, cv2
M=['none','chest','back','shoulders','biceps','triceps','forearms','traps','core','glutes','quads','hamstrings','calves']; K={m:i for i,m in enumerate(M)}
HUES={'red':0,'orange':24,'yellow':52,'green':115,'cyan':188,'blue':222,'purple':272,'magenta':325}
src=cv2.imread(sys.argv[1]); out=cv2.resize(cv2.imread(sys.argv[2]),(1334,2000),interpolation=cv2.INTER_LANCZOS4)
for sex,x0 in [('male',67),('female',667)]:
    im=out[:,x0:x0+600]; ref=src[:,x0:x0+600]
    hsv=cv2.cvtColor(im,cv2.COLOR_BGR2HSV_FULL).astype(np.float32); Hh=hsv[...,0]*360/255; S=hsv[...,1]/255; V=hsv[...,2]/255
    body=(np.abs(ref.astype(int)-32).max(2)>26)
    sat=((S>0.5)&(V>0.3)&body).astype(np.uint8); sat=cv2.morphologyEx(sat,cv2.MORPH_OPEN,np.ones((5,5),np.uint8))
    area=cv2.morphologyEx(sat,cv2.MORPH_CLOSE,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(31,31)))&body.astype(np.uint8)
    cs,_=cv2.findContours(area,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE); area=np.zeros_like(area); cv2.drawContours(area,[c for c in cs if cv2.contourArea(c)>600],-1,1,-1); area=area&body.astype(np.uint8)
    skin=(body&(ref.max(2)>70)).astype(np.uint8)            # bare skin in the original render (not cloth)
    rows=np.arange(area.shape[0])[:,None]; lim=((rows>2000*0.15)&(rows<2000*0.93)).astype(np.uint8)   # never the head or the feet
    grown=cv2.morphologyEx(area,cv2.MORPH_CLOSE,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(171,171)))
    area=area|(grown&skin&lim)
    names=list(HUES); hv=np.array([HUES[n] for n in names],np.float32); d=np.abs(Hh[...,None]-hv); d=np.minimum(d,360-d); lab=d.argmin(2)
    z=((np.arange(600)+0.5)/600-0.5)*0.3; Z=np.broadcast_to(z[None,:],lab.shape); low=(np.arange(2000)[:,None]>2000*0.55)
    idm=np.zeros(lab.shape,np.uint8); g=lambda n:(lab==names.index(n))&(sat>0)
    idm[g('yellow')]=K['shoulders']; idm[g('purple')]=K['forearms']; idm[g('green')]=K['core']; idm[g('cyan')]=K['calves']; idm[g('magenta')]=K['traps']
    idm[g('blue')&(Z>-0.012)]=K['biceps']; idm[g('blue')&(Z<=-0.012)]=K['triceps']
    idm[g('orange')&(Z>0)]=K['chest']; idm[g('orange')&(Z<=0)]=K['back']
    leg=(g('red')|(g('orange')&low)); idm[leg&(Z>-0.004)]=K['quads']; idm[leg&(Z<=-0.004)]=K['hamstrings']
    idm=cv2.medianBlur(idm,7); filled=idm.copy()
    for _ in range(30):
        dil=cv2.dilate(filled,np.ones((5,5),np.uint8)); filled=np.where(filled==0,dil,filled)
    for _ in range(60):
        dil=cv2.dilate(filled,np.ones((5,5),np.uint8)); filled=np.where(filled==0,dil,filled)
    edge=(cv2.dilate(filled,np.ones((3,3),np.uint8))!=cv2.erode(filled,np.ones((3,3),np.uint8))).astype(np.float32)
    edge=cv2.GaussianBlur(cv2.dilate(edge,np.ones((3,3),np.uint8)),(0,0),1.2)
    V=V*(1-0.72*np.clip(edge,0,1))                                   # a clear dark line between muscle groups
    V=np.where(area>0,np.maximum(V,0.28),V)                          # no black holes inside a muscle
    out_a=cv2.dilate(area,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(25,25)))&(1-body.astype(np.uint8))   # just outside the outline
    Vd=cv2.dilate(np.where(area>0,V,0).astype(np.float32),cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(25,25)))
    V=np.where(out_a>0,Vd,V); area=area|out_a
    cov=cv2.GaussianBlur(area.astype(np.float32)*255,(0,0),1.6)
    art=np.zeros(im.shape,np.uint8); art[...,2]=np.clip(V*255,0,255); art[...,1]=np.clip(S*255,0,255); art[...,0]=np.clip(cov,0,255)
    cv2.imwrite(f'{sys.argv[3]}/body-{sex}-side-art.png',art); zz=np.zeros(im.shape,np.uint8); zz[...,2]=filled*20; cv2.imwrite(f'{sys.argv[3]}/body-{sex}-side-ids.png',zz)
    print(sex,{m:int((filled[area>0]==i).sum()) for i,m in enumerate(M) if (filled[area>0]==i).sum()})
