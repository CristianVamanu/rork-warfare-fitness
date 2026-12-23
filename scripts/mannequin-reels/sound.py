"""Quiet original bed: soft kick, footsteps, ticks per minute, hit on the result.
python sound.py out.wav"""
import sys,wave,numpy as np
SR=48000;D=16.2;N=int(SR*D);mix=np.zeros(N);rng=np.random.default_rng(3);t=np.arange(N)/SR
def put(s,at,g):
    i=int(at*SR);n=min(len(s),N-i)
    if n>0:mix[i:i+n]+=s[:n]*g
def tt(L):return np.arange(int(L*SR))/SR
def noise(L,k):
    x=rng.standard_normal(int(L*SR));return np.convolve(x,np.ones(k)/k,'same')*np.sqrt(k)*.5
x=tt(.4);kick=np.sin(2*np.pi*np.cumsum(44+75*np.exp(-x*30))/SR)*np.exp(-x*9)
step=noise(.09,24)*np.exp(-tt(.09)*55);tick=np.sin(2*np.pi*2600*tt(.03))*np.exp(-tt(.03)*160)
hit=np.sin(2*np.pi*(40*tt(1.5)-3*np.exp(-tt(1.5)*10)))*np.exp(-tt(1.5)*2.8)+noise(1.5,60)*np.exp(-tt(1.5)*9)*.5
sw=noise(.45,10)*(tt(.45)/.45)**2.5
mix+=(np.sin(2*np.pi*55*t)+.5*np.sin(2*np.pi*82.4*t)+.25*np.sin(2*np.pi*165*t))*.05*np.clip(t/.3,0,1)
for b in np.arange(0,14.9,.5):put(kick,b,.42)
walks=[(0,4.1),(4.95,6.4),(7.25,8.7),(9.55,14.9)]
for a,b in walks:
    for s in np.arange(a,b,1/1.9):put(step,s,.3)
for c in (2.1,4.1,6.4,8.7):put(sw,c-.45,.16);put(kick,c,.4)
for a,b,n in [(2.1,3.9,30),(4.95,6.2,10),(7.25,8.5,10),(9.55,10.8,10)]:
    for i in range(n):put(tick,a+(b-a)*i/n,.09)
put(sw,10.55,.35);put(hit,11,.8);put(hit,14.9,.6)
mix*=np.clip((D-t)/.25,0,1);mix=np.tanh(mix*1.3);mix/=abs(mix).max()/.9
w=wave.open(sys.argv[1],'wb');w.setnchannels(1);w.setsampwidth(2);w.setframerate(SR);w.writeframes((mix*32767).astype('<i2').tobytes())
