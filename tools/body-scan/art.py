import sys, numpy as np, cv2
# Turn the painted front|back image into two textures in model space:
#   art:  R = brightness, G = colour strength, B = coverage (how much of the pixel is painted muscle)
#   id:   R = muscle number * 20
M=['none','chest','back','shoulders','biceps','triceps','forearms','traps','core','glutes','quads','hamstrings','calves']; K={m:i for i,m in enumerate(M)}
HUES={'red':0,'orange':24,'yellow':52,'green':115,'cyan':188,'blue':222,'purple':272,'magenta':325}
MAP={'front':{'orange':'chest','yellow':'shoulders','blue':'biceps','purple':'forearms','green':'core','magenta':'traps','red':'quads','cyan':'calves'},
     'back':{'magenta':'traps','yellow':'shoulders','orange':'back','blue':'triceps','purple':'forearms','red':'hamstrings','cyan':'calves','green':'back'}}
src=cv2.imread(sys.argv[1]); out=cv2.imread(sys.argv[2]); out=cv2.resize(out,(2500,2000),interpolation=cv2.INTER_LANCZOS4)
arts=[]; ids=[]; prevs=[]
for vi,(view,x0) in enumerate([('front',50),('back',1250)]):
    im=out[:,x0:x0+1200]; ref=src[:,x0:x0+1200]
    if view=='back': im=im[:,::-1]; ref=ref[:,::-1]
    hsv=cv2.cvtColor(im,cv2.COLOR_BGR2HSV_FULL).astype(np.float32); Hh=hsv[...,0]*360/255; S=hsv[...,1]/255; V=hsv[...,2]/255
    body=(np.abs(ref.astype(int)-32).max(2)>26)
    sat=(S>0.5)&(V>0.3)&body
    sat=cv2.morphologyEx(sat.astype(np.uint8),cv2.MORPH_OPEN,np.ones((5,5),np.uint8))
    area=cv2.morphologyEx(sat,cv2.MORPH_CLOSE,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(41,41)))&body.astype(np.uint8)
    # keep the painting out of head, hands and feet: only where it is close to saturated paint
    cs,_=cv2.findContours(area,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE); area=np.zeros_like(area); cv2.drawContours(area,[c for c in cs if cv2.contourArea(c)>900],-1,1,-1)   # fill highlights and tendons inside a muscle
    area=area&body.astype(np.uint8)
    skin=(body&(ref.max(2)>70)).astype(np.uint8)            # bare skin in the original render (not cloth)
    rows=np.arange(area.shape[0])[:,None]; lim=((rows>2000*0.15)&(rows<2000*0.93)).astype(np.uint8)   # never the head or the feet
    grown=cv2.morphologyEx(area,cv2.MORPH_CLOSE,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(171,171)))
    area=area|(grown&skin&lim)
    names=list(HUES); hv=np.array([HUES[n] for n in names],np.float32)
    d=np.abs(Hh[...,None]-hv); d=np.minimum(d,360-d); lab=d.argmin(2)
    idm=np.zeros(Hh.shape,np.uint8)
    for i,n in enumerate(names):
        if n in MAP[view]: idm[(lab==i)&(sat>0)]=K[MAP[view][n]]
    low=(np.arange(idm.shape[0])[:,None]>2000*0.55)   # below the hips an orange-ish red is still leg
    idm[low&(idm==K['chest'])]=K['quads']; idm[low&(idm==K['back'])]=K['hamstrings']
    idm=cv2.medianBlur(idm,9)
    # spread each label outward so pale tendons and edges take the nearest muscle's number
    filled=idm.copy()
    for _ in range(40):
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
    arts.append(art); ids.append(filled*20)
    prevs.append(np.where((area>0)[...,None],(np.array([[40,40,220],[40,140,255],[40,220,255],[60,220,60],[220,200,40],[220,60,60],[220,60,220],[160,60,255],[120,255,160],[80,80,255],[255,120,60],[200,255,60],[255,255,120]])[filled]*V[...,None]).astype(np.uint8),im//3))
cv2.imwrite(sys.argv[3]+'-art.png',np.hstack(arts)); z=np.zeros((2000,2400,3),np.uint8); z[...,2]=np.hstack(ids); cv2.imwrite(sys.argv[3]+'-ids.png',z)
cv2.imwrite(sys.argv[3]+'-prev.jpg',cv2.resize(np.hstack(prevs),None,fx=0.5,fy=0.5))
