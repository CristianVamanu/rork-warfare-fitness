import glob,numpy as np,sys,subprocess,os,cfg,cv2
from concurrent.futures import ThreadPoolExecutor as T
def d(a):
    R,k=a;c,t,g,z,cx,cy,D,m=cfg.S[R][k];o=f'f/{R}{k}';os.makedirs(o,exist_ok=True);w=int(1080*z)//2*2;h=int(1920*z)//2*2;n=int(np.ceil(D*12))
    subprocess.run(['ffmpeg','-nostdin','-y','-v','error','-threads','1','-ss',str(t),'-i',f'v/{c}.mp4','-frames:v',str(n),'-q:v','1','-qmin','1','-vf',f'setpts=2*(PTS-STARTPTS),fps=12,scale={w}:{h}:force_original_aspect_ratio=increase:flags=lanczos,crop=1080:1920:(iw-1080)*{cx}:(ih-1920)*{cy}','-start_number','0',o+'/%03d.jpg'])
J=[(R,k) for R in sys.argv[1] for k in cfg.S[R]]
list(T(4).map(d,J));q=[]
J=[j for j in J if glob.glob(f'f/{j[0]}{j[1]}/*.jpg') or print('EMPTY',j)]
for R,k in J:
    f=sorted(glob.glob(f'f/{R}{k}/*.jpg'));q.append(cv2.putText(np.hstack([cv2.resize(cv2.imread(f[int(i)]),(120,213)) for i in np.linspace(0,len(f)-1,4)]),f'{R}{k} {len(f)}',(3,18),0,.6,(0,255,255),2))
while len(q)%4:q.append(q[0]*0)
cv2.imwrite('../ref9/e.jpg',np.vstack([np.hstack(q[i:i+4]) for i in range(0,len(q),4)]));print(sum(len(glob.glob(f'f/{R}{k}/*.jpg')) for R,k in J))
