# places the 4 voice lines, derives the cut times, writes rr/promo_vo.wav and m3d/times.json
import json,subprocess,numpy as np,soundfile as sf
SR=48000;B=json.load(open('../wh/bestY.json'))
def rd(f):
    a=np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i','../wh/'+f,'-af','highpass=f=65','-ac','1','-ar',str(SR),'-f','f32le','-'],capture_output=True).stdout,np.float32).astype(float)
    e=np.sqrt(np.convolve(a*a,np.ones(480)/480,'same'));k=np.where(e>e.max()*.025)[0];s=max(0,k[0]-1000);a=a[s:k[-1]+4000];a=a*.11/np.sqrt((a[np.abs(a)>.02*np.abs(a).max()]**2).mean());a[-1500:]*=np.linspace(1,0,1500);return a,s/SR
A=[rd(B[str(i)]['f']) for i in range(4)];d=[len(a)/SR for a,_ in A];w=lambda i,x:next(b for q,b,_ in B[str(i)]['w'] if q.lower().strip('.,?').startswith(x))-A[i][1]
v0=.15;p=v0+d[0]+.3;v1=p+.05;fix=v1+w(1,'then')+.3;b=fix+2.0;bf=b+1.6;wl=bf+1.6;v2=wl+.05;h=wl+1.85;e=max(v2+d[2]+.2,h+2.6);v3=e+.25;D=e+2.7
T=dict(p=p,fix=fix,b=b,bf=bf,c=wl,cf=wl,w=wl,h=h,e=e,D=D);T={k:round(x*30)/30 for k,x in T.items()};print(d,T)
json.dump(T,open('../m3d/times.json','w'));o=np.zeros(int(T['D']*SR)+9)
for (a,_),s in zip(A,[v0,v1,v2,v3]):k=int(s*SR);o[k:k+len(a)]+=a[:len(o)-k]
sf.write('rr/_v.wav',o/np.abs(o).max()*.9,SR);subprocess.run(['ffmpeg','-y','-v','error','-i','rr/_v.wav','-af','acompressor=threshold=0.12:ratio=2.5:attack=8:release=140:makeup=1.6,equalizer=f=140:t=q:w=1:g=2,equalizer=f=3400:t=q:w=1:g=2,deesser=i=0.3,alimiter=limit=0.95','-ar','48000','-ac','1','rr/promo_vo.wav'])
