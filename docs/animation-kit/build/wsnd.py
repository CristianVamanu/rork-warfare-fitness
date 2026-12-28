import numpy as np,soundfile as sf,json
from scipy.signal import butter,sosfilt,fftconvolve
SR=48000;import json;import sys;R=sys.argv[1];QD=f'h/Q{R}/';TL=json.load(open(QD+'tl.json'));D=TL['D'];N=int(D*SR);rng=np.random.default_rng(5);t=np.arange(N)/SR
def F(x,lo=None,hi=None,o=2):
    s=butter(o,[lo,hi],'band',fs=SR,output='sos') if lo and hi else butter(o,lo or hi,'high' if lo else 'low',fs=SR,output='sos');return sosfilt(s,x)
M=np.zeros(N);FX=np.zeros((N,2))
def add(b,a,s,g=1,pan=0):
    i=int(s*SR);
    if i<0:a=a[-i:];i=0
    a=a[:N-i]
    if b.ndim==1:b[i:i+len(a)]+=a*g
    else:b[i:i+len(a),0]+=a*g*(1-pan*.6);b[i:i+len(a),1]+=a*g*(1+pan*.6)
T=lambda d:np.arange(int(d*SR))/SR
def kick():q=T(.45);return np.tanh(2.2*np.sin(2*np.pi*(46*q+9*(1-np.exp(-q*32))))*np.exp(-q*8))
def clap():q=T(.3);n=rng.normal(0,1,len(q));e=sum(np.exp(-np.maximum(q-k,0)*60)*(q>=k) for k in(0,.011,.023))+.5*np.exp(-q*16);return F(n*e,900,6500)*.35
def hat(d=.05):q=T(d*3);return F(rng.normal(0,1,len(q)),7500)*np.exp(-q/d*1.6)*.25
def b808(f,d):q=T(d);return np.tanh(2.6*np.sin(2*np.pi*(f*q+3*(1-np.exp(-q*25))))*np.minimum(1,q*200)*np.exp(-q*1.5/d))*np.minimum(1,(d-q)*60)
def imp(s=1):
    q=T(2.6);b=np.sin(2*np.pi*(34*q+13*(1-np.exp(-q*9))))*np.exp(-q*1.9);n=F(rng.normal(0,1,len(q)),None,1800)*np.exp(-q*5);return np.tanh(1.8*(b+n*.8))*s
def whoosh(d=.42):
    q=T(d);e=np.sin(np.pi*(q/d)**1.7)**2;n=rng.normal(0,1,len(q));o=np.zeros(len(q))
    for k,(a,b) in enumerate([(250,900),(900,2600),(2600,7000)]):o+=F(n,a,b)*e**(1+k*.7)*(1-.22*k)
    return o*.8
def glitch(d=.16):
    q=T(d);o=np.zeros(len(q))
    for k in range(7):
        a=int(k*d/7*SR);b=int((k+.75)*d/7*SR);f=rng.choice([180,320,740,1500,2900]);o[a:b]=np.sign(np.sin(2*np.pi*f*q[a:b]))*.35+rng.normal(0,.2,b-a)
    return o
def riser(d):q=T(d);n=rng.normal(0,1,len(q));return (F(n,500,4000)*(q/d)**3*.5+np.sin(2*np.pi*(110*q+330*q**2/(2*d)))*(q/d)**2.5*.25)
def tick():q=T(.05);return np.sin(2*np.pi*2100*q)*np.exp(-q*130)
def ping(f):q=T(.9);return np.sin(2*np.pi*f*q)*np.exp(-q*5)+.4*np.sin(2*np.pi*f*2.01*q)*np.exp(-q*9)


bt=60/140;n=lambda m:440*2**((m-69)/12);d0,d1,q0,d2,fin,end=[TL[k] for k in('d0','d1','q0','d2','fin','end')];DUCK=.92 if R=='A' else .8
def snare():q=T(.35);return np.tanh((np.sin(2*np.pi*190*q)*np.exp(-q*22)+F(rng.normal(0,1,len(q)),700,8000)*np.exp(-q*13)*1.1)*1.6)*.7
def dist(f,d,cut=900):
    q=T(d);w=sum(np.sign(np.sin(2*np.pi*f*r*q)) for r in(1,1.006,1.498));return F(np.tanh(w*1.5),55,cut)*np.minimum(1,q*300)*np.minimum(1,(d-q)*50)
def bell(m,d=.28):   # phonk cowbell
    q=T(d);f=n(m);w=np.sign(np.sin(2*np.pi*f*q))+np.sign(np.sin(2*np.pi*f*1.483*q));return F(np.tanh(w)*np.exp(-q*13),420,5200)*.55
def sub(f0,f1,d,g=4.):   # long sliding 808, driven so phone speakers hear it too
    q=T(d);f=f1+(f0-f1)*np.exp(-q*7);ph=2*np.pi*np.cumsum(f)/SR;w=np.tanh(g*np.sin(ph)*np.exp(-q*1.1/d))+.28*F(np.tanh(9*np.sin(ph)),110,1400)*np.exp(-q*2.2/d);return w*np.minimum(1,q*250)*np.minimum(1,(d-q)*12)
def boom(s=1.):   # the drop: pitch-dive sub + crack + air
    q=T(3.2);f=31+110*np.exp(-q*13);b=np.tanh(3.2*np.sin(2*np.pi*np.cumsum(f)/SR)*np.exp(-q*1.15));c=F(rng.normal(0,1,len(q)),1200,9000)*np.exp(-q*26);r=F(rng.normal(0,1,len(q)),60,900)*np.exp(-q*3.2);return (b*1.15+c*.75+r*.65)*s
def suck(d):   # reversed air pulling into the drop
    q=T(d);return F(rng.normal(0,1,len(q)),300,6500)*(q/d)**4*.8+np.sin(2*np.pi*(60*q+260*q**3/(3*d*d)))*(q/d)**3*.35
def heart(g=1.):q=T(.6);w=lambda a:np.where(q>=a,np.sin(2*np.pi*(52*(q-a)+5*(1-np.exp(-np.maximum(q-a,0)*30))))*np.exp(-np.maximum(q-a,0)*17),0);return np.tanh(2.4*(w(0)+.7*w(.2)))*g
drone=sum(a*(2*((t*(n(m)+dt))%1)-1) for m,a in((26,.5),(38,.35),(45,.14)) for dt in(-.12,.1));M+=F(drone,None,380,4)*.22*np.minimum(1,t/.5)
# build: kick gets denser, hats open up, everything stops dead at d0
nb=int(d0/bt)
for k in range(1,nb+1):
    s0=d0-k*bt;u=1-k/nb;add(M,kick(),s0,.45+.45*u)
    if k%2==0:add(M,b808(n(38 if k%4 else 41),bt*1.6),s0,.3+.25*u)
    if u>.35:[add(M,hat(.03),s0+h*bt/4,.2+.3*u) for h in range(4)]
    if u>.6:add(M,snare(),s0+bt/2,.25+.5*u)
def quiet(a,b):
    M[int(a*SR):int(b*SR)]*=.16
    k=a+.12
    while k<b-.55:add(FX,heart(),k,1.25);k+=.86
quiet(d0,d1);
RF=[26,26,29,24];ME=[62,None,65,62,None,69,67,65,62,None,65,62,70,69,67,None]
def beat(a,b,hard):
    i=0
    while a+i*bt<b-.02:
        s0=a+i*bt;x=i%8;r=RF[(i//8)%4]+12
        for o in((0,) if x in(0,3,4) else (.5,) if x in(2,5) else (.75,) if x==7 else ()):add(M,kick(),s0+o*bt,1.05)
        if x%4==2:add(M,snare(),s0,1.0)
        m=8 if x==7 else 4
        for h in range(m):add(M,hat(.03),s0+h*bt/m,.5 if h%2==0 else .3)
        if x in(0,3,6):add(M,sub(n(r+(12 if x==6 else 0)),n(r),bt*(2.6 if x==0 else 1.7)),s0,.85)
        if x in(0,3,4,6):add(M,dist(n(r),bt*.9),s0,.22+.1*hard)
        for h in(0,1):
            v=ME[(i*2+h)%16]
            if v:add(M,bell(v+(12 if hard and (i//8)%2 else 0)),s0+h*bt/2,.36+.14*hard)
        i+=1
beat(d1,q0,0)
if d2-q0>1.2 and R!='K':quiet(q0,d2)
elif R=='K':   # half-time under the honest part, then climb
    M[int(q0*SR):int(d2*SR)]*=.3;k=0
    while q0+k*bt*2<d2-.6:
        s0=q0+k*bt*2;add(M,kick(),s0,.75);add(M,sub(n(38),n(26 if k%2 else 29)+0,bt*1.8),s0,.5)
        if k>2:[add(M,hat(.03),s0+h*bt/2,.3) for h in range(4)]
        k+=1
beat(d2,fin-.25,1);M[int((fin-.25)*SR):int(fin*SR)]*=np.linspace(1,0,len(M[int((fin-.25)*SR):int(fin*SR)]))
k=0
while end+k*bt*4<D-1:s0=end+k*bt*4;add(M,sub(n(38),n(26),bt*3.6),s0,.7);add(M,kick(),s0,.9);[add(M,bell(ME[(h*2)%16] or 62,.4),s0+h*bt,.22) for h in range(4)];k+=1
# half a second of nothing, then the hit
for a in(d1,d2):M[int((a-.42)*SR):int(a*SR)]*=.02
for a,g in((d1,1.35),(d2,1.6),(fin,1.25)):add(FX,boom(),a-.01,g*1.25);add(FX,suck(.75 if a!=fin else .3),a-(.77 if a!=fin else .31),.75)
add(FX,riser(min(1.9,d0-.2)),d0-min(1.9,d0-.2),.6);add(FX,imp(),d0,.8)
if 'q1' in TL:add(FX,boom(),TL['q1'],1.0)
for i,(c,m) in enumerate(TL['cut']):
    if c<.05 or min(abs(c-d1),abs(c-d2))<.3:continue
    g=.45 if (d0<=c<d1) else 1
    if m=='g':add(FX,glitch(),c-.02,.3*g)
    else:add(FX,whoosh(.32),c-.2,.55*g,(-1)**i*.7)
    add(FX,imp(.4),c,.6*g)
add(FX,imp(),.02,1.0);add(FX,imp(1.2),end,1.1)
for s0 in TL['words']:add(FX,imp(.8),s0+.03,.75)
if R=='W':
    c=TL['d1']-.18;q=T(.5);add(FX,F(rng.normal(0,1,len(q))*(rng.random(len(q))>.97)*4+rng.normal(0,.5,len(q)),1800,11000)*np.exp(-q*9),c,.8)   # HOW shatters
for s0 in TL['pops']:add(FX,ping(1175),s0,.13);add(FX,tick(),s0,.3)
fire=F(rng.normal(0,1,N),None,700)*.5+F(rng.normal(0,1,N)*(rng.random(N)>.9993)*14,1500,7000);FX+=(fire*np.interp(t,[end,end+.3,D-.8,D-.1],[0,.5,.25,0]))[:,None]*.5
q=T(1.6);ir=rng.normal(0,1,(len(q),2))*np.exp(-q*4)[:,None];ir/=np.sqrt((ir**2).sum(0))
import sys;vo,_=sf.read(QD+'vo.wav');v=np.zeros(N);v[:min(N,len(vo))]=vo[:N];v/=np.abs(v).max()
env=np.convolve(np.abs(v),np.ones(4800)/4800,'same');dk=1-np.clip(env*7,0,1)*DUCK
m2=np.stack([M,np.roll(M,int(.0007*SR))],1)
wet=lambda a,g:np.stack([fftconvolve(a[:,k],ir[:,k])[:N] for k in(0,1)],1)*g
V=np.stack([v,v],1)*1.15;FX+=wet(FX,.10);NM=[('mix',(m2*.36+FX*.42)*dk[:,None]+V*.85+wet(V,.02)),('nm',FX*.34*dk[:,None]+V*.85+wet(V,.02))]
fo=np.interp(t,[D-.9,D-.05],[1,0])[:,None]
for nn,mm in NM:mm=np.tanh(mm*.9)*fo;sf.write(QD+nn+'.wav',mm/np.abs(mm).max()*.95,SR)
B0=(m2*.36+FX*.42)*dk[:,None];w9=np.ones(N,bool)
for a in(d1,d2,fin):w9[int(a*SR):int((a+.6)*SR)]=0
rm=lambda a:20*np.log10(np.sqrt((a**2).mean())+1e-9);k=np.abs(v)>.05
z=k&w9;print('voice vs bed dB away from drops',round(rm(V[z])-rm(B0[z]),1))
