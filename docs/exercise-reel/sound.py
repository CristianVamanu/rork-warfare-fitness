import sys,json,re
r=sys.argv[1];src=open('../pr/wsnd.py').read();J=json.load(open(f'rr/{r}.json'))
src=src[:src.index('\nbt=60/140')].replace("TL=json.load(open(QD+'tl.json'));D=TL['D']","D=%r"%J['D'])
src2=open('../pr/wsnd.py').read();fn=src2[src2.index('def snare()'):src2.index('drone=sum')]
sys.argv=['x',r];exec(src);n=lambda m:440*2**((m-69)/12);exec(fn)
bt=60/140;C=J['cuts'];s=C[1];k=0
drone=sum(a*(2*((t*n(m))%1)-1) for m,a in((26,.5),(38,.3)));M+=F(drone,None,320,4)*.12
add(M,suck(1.1),s-1.1,.7)
ME=[62,None,65,62,None,69,67,65,62,None,65,62,70,69,67,None]
while s+k*bt<D-.6:
    T0=s+k*bt;add(M,kick(),T0,.85) if k%4 in(0,2) or k%8==5 else 0
    if k%4==2:add(M,snare(),T0,.6)
    if k%4==0:add(M,b808(n([26,26,29,24][k//4%4]),bt*3),T0,.6)
    for h in range(2):
        add(M,hat(),T0+h*bt/2,.45);m=ME[(2*k+h)%16]
        if m:add(M,bell(m),T0+h*bt/2,.2)
    k+=1
for i,c in enumerate(C):
    if i:add(FX,whoosh(),c-.3,.5,(-1)**i)
    add(FX,imp(),c,.45)
add(FX,boom(),C[1],.5);add(FX,boom(),C[-1],.6)
X=(M[:,None]*.6+FX*.7);X*=np.minimum(1,(D-t)/.6)[:,None];X=np.tanh(X/np.abs(X).max()*1.6);sf.write(f'rr/{r}.wav',X*.9,SR)
