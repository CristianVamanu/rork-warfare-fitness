import numpy as np, cv2, sys
sys.path.insert(0, sys.argv[1]); import fig
rng=np.random.default_rng(7)
ORANGE=np.array([0.02,0.50,1.0],np.float32)   # BGR
HOT=np.array([0.22,0.68,1.0],np.float32)
def blur(a,s): return cv2.GaussianBlur(a,(0,0),s)
def scene(W,H,figH,cx,top,ringc,ringr,out,panels,fadek=1.15,vx=0.62):
    img=np.zeros((H,W,3),np.float32)
    yy,xx=np.mgrid[0:H,0:W].astype(np.float32)
    # warm haze behind the figure and along the floor
    def glow(x,y,rx,ry,a,col=ORANGE):
        g=np.exp(-(((xx-x)/rx)**2+((yy-y)/ry)**2)); img[:]+=g[...,None]*col*a
    glow(cx,top+figH*0.28,W*0.30,H*0.36,0.20); glow(ringc[0],ringc[1],W*0.5,H*0.16,0.30); glow(W*0.05,H*0.55,W*0.2,H*0.2,0.10)
    # blurred gym: dark racks and uprights, ceiling lamps out of focus
    gym=np.zeros((H,W),np.float32)
    for i in range(14):
        x=int(rng.uniform(0,W)); w=int(rng.uniform(W*0.006,W*0.02)); h=int(rng.uniform(H*0.25,H*0.6)); y0=int(H*0.66)-h
        cv2.rectangle(gym,(x,y0),(x+w,int(H*0.66)),float(rng.uniform(.25,.6)),-1)
        if rng.random()<0.6: cv2.rectangle(gym,(x-int(W*0.05),y0+int(h*rng.uniform(.1,.5))),(x+int(W*0.06),y0+int(h*.5)+int(H*0.012)),0.4,-1)
    for i in range(5):  # weight plates
        cv2.circle(gym,(int(rng.uniform(0,W*0.5)),int(H*rng.uniform(.55,.66))),int(H*rng.uniform(.03,.07)),0.5,int(H*0.012))
    gym=blur(gym,W*0.006); img+=gym[...,None]*np.array([0.03,0.10,0.19],np.float32)
    lamps=np.zeros((H,W),np.float32)
    for i in range(26):
        cv2.circle(lamps,(int(rng.uniform(0,W)),int(rng.uniform(H*0.05,H*0.5))),int(rng.uniform(W*0.004,W*0.014)),float(rng.uniform(.3,1)),-1)
    img+=blur(lamps,W*0.012)[...,None]*ORANGE*0.55
    # floor: perspective grid fading out, and the platform rings
    fl=np.zeros((H,W),np.float32); hz=H*0.60
    for k in range(1,22):
        y=int(hz+(H-hz)*(k/21)**2.0); cv2.line(fl,(0,y),(W,y),0.5,1,cv2.LINE_AA)
    for k in range(-24,25):
        cv2.line(fl,(int(ringc[0]+k*W*0.012),int(hz)),(int(ringc[0]+k*W*0.14),H),0.35,1,cv2.LINE_AA)
    fl*=np.clip((yy-hz)/(H-hz),0,1)*np.exp(-((xx-ringc[0])/(W*0.55))**2); img+=fl[...,None]*ORANGE*0.35
    rings=np.zeros((H,W),np.float32)
    for f,t,a in [(1.0,3,1.0),(0.86,1,0.6),(0.7,2,0.8),(0.5,1,0.5),(1.18,1,0.35)]:
        cv2.ellipse(rings,(int(ringc[0]),int(ringc[1])),(int(ringr*f),int(ringr*f*0.24)),0,0,360,a,max(1,int(t*W/1170)),cv2.LINE_AA)
    for a0 in range(0,360,15): cv2.ellipse(rings,(int(ringc[0]),int(ringc[1])),(int(ringr*1.09),int(ringr*1.09*0.24)),0,a0,a0+6,0.7,max(1,int(2*W/1170)),cv2.LINE_AA)
    img+=rings[...,None]*HOT*0.9+blur(rings,W*0.008)[...,None]*ORANGE*1.6
    # the figure: the app's own body-scan model as a hologram
    f,w=fig.render(figH,0.10)
    fh,fw=f.shape; x0=int(cx-fw/2); y0=int(top)
    def put(layer,col,a):
        ys=slice(max(0,y0),min(H,y0+fh)); xs=slice(max(0,x0),min(W,x0+fw))
        src=layer[ys.start-y0:ys.stop-y0, xs.start-x0:xs.stop-x0]
        img[ys,xs]+=src[...,None]*col*a
    fade=np.clip(1.25-np.linspace(0,1,fh)*fadek,0,1)[:,None].astype(np.float32)  # dissolves toward the legs
    body=(f>0).astype(np.float32)
    # darken what is behind the body a little so it reads as a solid shape
    ys=slice(max(0,y0),min(H,y0+fh)); xs=slice(max(0,x0),min(W,x0+fw))
    img[ys,xs]*=(1-0.55*(body*fade)[ys.start-y0:ys.stop-y0, xs.start-x0:xs.stop-x0])[...,None]
    put(f*fade,ORANGE,0.6); put(w*fade,HOT,0.7); put(blur(w*fade,figH*0.004),ORANGE,1.1); put(blur((f+w)*fade,figH*0.03),ORANGE,0.55)
    edge=cv2.morphologyEx(body,cv2.MORPH_GRADIENT,np.ones((3,3),np.uint8))*fade
    put(blur(edge,1.2),HOT,1.3); put(blur(edge,figH*0.008),ORANGE,1.4)
    # scan line across the chest and data panels (shapes only: no invented numbers)
    hud=np.zeros((H,W),np.float32); u=W/1170 if W<1500 else W/2752*1.5
    for (px,py,pw,ph,kind) in panels:
        px,py,pw,ph=int(px*W),int(py*H),int(pw*W),int(ph*H); t=max(1,int(1.5*u)); c=int(pw*0.14)
        cv2.rectangle(hud,(px,py),(px+pw,py+ph),0.28,1,cv2.LINE_AA)
        for (ax,ay,dx,dy) in [(px,py,1,1),(px+pw,py,-1,1),(px,py+ph,1,-1),(px+pw,py+ph,-1,-1)]:
            cv2.line(hud,(ax,ay),(ax+dx*c,ay),1,t+1,cv2.LINE_AA); cv2.line(hud,(ax,ay),(ax,ay+dy*c),1,t+1,cv2.LINE_AA)
        cv2.line(hud,(px+int(pw*.1),py+int(ph*.2)),(px+int(pw*.55),py+int(ph*.2)),0.8,t+1,cv2.LINE_AA)
        if kind=='bars':
            for j in range(7):
                bx=px+int(pw*(.12+j*.115)); bh=int(ph*(.12+.07*j+.03*(j%2)))
                cv2.rectangle(hud,(bx,py+int(ph*.86)-bh),(bx+int(pw*.07),py+int(ph*.86)),0.9,-1)
        elif kind=='line':
            pts=np.array([[px+int(pw*(.1+.8*j/9)),py+int(ph*(.42+.36*j/9+.07*np.sin(j*2.1)))] for j in range(10)],np.int32)
            cv2.polylines(hud,[pts],False,0.9,t+1,cv2.LINE_AA)
        else:
            for j in range(4): cv2.line(hud,(px+int(pw*.1),py+int(ph*(.4+.14*j))),(px+int(pw*(.5+.1*((j*3)%4))),py+int(ph*(.4+.14*j))),0.5,t,cv2.LINE_AA)
    img+=hud[...,None]*HOT*0.75+blur(hud,W*0.004)[...,None]*ORANGE*0.9
    # vignette and darker left side for the headline
    v=1-0.55*np.clip(((xx-W*vx)/(W*0.75))**2+((yy-H*0.42)/(H*0.8))**2,0,1); img*=v[...,None]
    img+=np.array([0.028,0.030,0.034],np.float32)
    img+=rng.normal(0,0.006,img.shape).astype(np.float32)
    o=(np.clip(img,0,1)**0.9*255).astype(np.uint8)
    cv2.imwrite(out,o,[cv2.IMWRITE_WEBP_QUALITY,86]); cv2.imwrite(out.replace('.webp','.jpg'),cv2.resize(o,None,fx=.5,fy=.5,interpolation=cv2.INTER_AREA))
which=sys.argv[2]
if which in('m','both'):
    scene(1170,1380,1500,900,95,(850,1010),330,sys.argv[3]+'/hero-mobile.webp',[(0.44,0.085,0.125,0.085,'bars'),(0.865,0.13,0.115,0.075,'line'),(0.50,0.215,0.10,0.05,'rows'),(0.88,0.25,0.10,0.055,'rows')])
if which in('d','both'):
    scene(2752,1536,1180,1467,235,(1467,1368),430,sys.argv[3]+'/hero-battlefield.webp',[(0.592,0.13,0.05,0.09,'bars'),(0.60,0.27,0.042,0.06,'rows'),(0.43,0.335,0.042,0.065,'line')],fadek=0.45,vx=0.55)
