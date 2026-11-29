"""Score for the Ripz and Ranks reel (ranksripz.html). python score_ranksripz.py out.wav
Same instrument set as score_short.py, on this film's scene times: pulse from the
packs (2.7), a rip at 5.5, rising ticks through the rank ladder (8.6 to 13.2),
silence and a riser into the Apex hit at 15.0, a major pad over the reveal and the close."""
import sys, wave, numpy as np
SR=48000; DUR=23.2; N=int(SR*DUR); t=np.arange(N)/SR; rng=np.random.default_rng(5)
def env(a,b,fi=1.0,fo=1.0): return np.clip((t-a)/fi,0,1)*np.clip((b-t)/fo,0,1)
def lp(x,k): return np.convolve(x,np.ones(k)/k,mode='same')
L=np.zeros(N); R=np.zeros(N)
def add(sig,pan=0.0,g=1.0):
    global L,R; L+=sig*g*(1-max(pan,0)); R+=sig*g*(1+min(pan,0))
def tone(f,ph=0): return np.sin(2*np.pi*f*t+ph)
duck=1-.85*env(13.3,15.0,.5,.05)            # the room empties before the hit
bed=(tone(36.71)*.55+tone(55.0,.4)*.35+tone(73.42,1.1)*.18)*(.8+.2*np.sin(2*np.pi*.07*t))
add(bed*env(0,DUR,2,3)*duck,0,.5); add(lp(rng.standard_normal(N),900)*env(0,DUR,3,3)*6,0,.5)
def pad(fs,det=.3): return sum(tone(f)+tone(f+det,1)+tone(f*2,.5)*.3 for f in fs)/len(fs)
dark=pad([146.83,174.61,220.0]); light=pad([146.83,185.0,220.0,293.66,369.99])
add(dark*env(1.5,13.4,2,.6)*.5,-.15,.17); add(light*env(15.0,DUR,.05,3.5),.1,.2)
beat=60/110/2
def pulse(a,b,f,g,pan):
    ph=((t-a)%beat)/beat; e=np.exp(-ph*7)*env(a,b,1.0,.3)
    add((np.sign(tone(f))*.25+tone(f)*.75)*e,pan,g)
pulse(2.7,13.3,73.42,.13,-.2); pulse(5.5,13.3,146.83,.07,.25); pulse(8.6,13.3,220.0,.06,-.25); pulse(10.6,13.3,293.66,.05,.3)
pulse(15.0,DUR-1.5,73.42,.12,-.2); pulse(15.0,DUR-1.5,146.83,.07,.25); pulse(15.0,DUR-1.5,293.66,.05,.3)
def hit(at,g=1.0,low=48):
    d=t-at; m=(d>=0)&(d<3.0); x=np.zeros(N)
    x[m]=np.sin(2*np.pi*(low+70*np.exp(-d[m]*18))*d[m])*np.exp(-d[m]*2.2)
    n=np.zeros(N); n[m]=rng.standard_normal(m.sum())*np.exp(-d[m]*8)
    add(x,0,.55*g); add(lp(n,40),0,.9*g)
for at,g in [(.25,.5),(1.15,.6),(2.7,.7),(8.6,.8),(15.0,1.5),(19.2,.9)]: hit(at,g)
def riser(a,b,g):
    d=np.clip((t-a)/(b-a),0,1); m=(t>=a)&(t<b); x=np.zeros(N)
    x[m]=(rng.standard_normal(m.sum())*.5+np.sin(2*np.pi*np.cumsum(200+1800*d[m]**2)/SR)*.5)*d[m]**2
    add(lp(x,6),-.2,g); add(lp(np.roll(x,400),6),.2,g)
riser(4.3,5.5,.14); riser(7.6,8.6,.14); riser(13.4,15.0,.34)
# the pack tearing: a short burst of bright noise
d=t-5.5; m=(d>=0)&(d<.5); x=np.zeros(N); x[m]=rng.standard_normal(m.sum())*np.exp(-d[m]*7)*(.6+.4*np.sign(np.sin(2*np.pi*55*d[m])))
add(x-lp(x,12),.1,.16); hit(5.62,.6)
# one note per rank, climbing a D minor scale
for at,f in zip([8.75+b for b in [0,.82,1.52,2.12,2.64,3.1,3.5,3.86]],[293.66,329.63,349.23,392.0,440.0,466.16,523.25,587.33]):
    d=t-at; m=(d>=0)&(d<.6); x=np.zeros(N); x[m]=(np.sin(2*np.pi*f*d[m])+.4*np.sin(2*np.pi*2*f*d[m]))*np.exp(-d[m]*7); add(x,.2,.11)
# shimmer after the hit: a high D major chord, struck
for f,pan in [(587.33,-.3),(739.99,.3),(880.0,-.1),(1174.66,.2)]:
    d=t-15.0; m=d>=0; x=np.zeros(N); x[m]=np.sin(2*np.pi*f*d[m])*np.exp(-d[m]*1.1); add(x,pan,.06)
mix=np.stack([L,R],1); mix*=env(0,DUR,.05,1.8)[:,None]; mix=np.tanh(mix*1.5); mix/=np.max(np.abs(mix))/.89
with wave.open(sys.argv[1],'wb') as w: w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((mix*32767).astype('<i2').tobytes())
print('wrote',sys.argv[1])
