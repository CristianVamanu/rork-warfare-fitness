# slow.py R shot key kpos : re-extract around a painted key at the source frame rate (=2x slow motion)
import sys,os,cv2,glob,shutil,subprocess,json,math,numpy as np
sys.path.insert(0,'wh');import cfg
R,k,key,kp=sys.argv[1],sys.argv[2],int(sys.argv[3]),int(sys.argv[4]);c,t,g,z,cx,cy,D,m=cfg.S[R][k];o=f'wh/f/{R}{k}';b=f'eb/fbak/{R}{k}_12'
if not os.path.exists(b):shutil.copytree(o,b)
T=json.load(open(f'pr/h/Q{R}/tl.json'));cc=[x[0] for x in T['cut']]+[T['D']];n=[math.ceil((cc[i+1]-cc[i])*12)+1 for i,q in enumerate(T['names']) if q==k][0]+1
r=eval(subprocess.run(['ffprobe','-v','error','-select_streams','v','-show_entries','stream=r_frame_rate','-of','csv=p=0',f'wh/v/{c}.mp4'],capture_output=True,text=True).stdout.strip());st=2 if r>40 else 1
w=int(1080*z)//2*2;h=int(1920*z)//2*2;t0=max(0,t+key/12-(kp+3)*st/r);d=f'eb/tmp_{R}{k}';shutil.rmtree(d,1);os.makedirs(d)
subprocess.run(['ffmpeg','-nostdin','-y','-v','error','-ss',str(t0),'-i',f'wh/v/{c}.mp4','-frames:v',str(n+8),'-q:v','1','-qmin','1','-vf',f'fps={r/st},scale={w}:{h}:force_original_aspect_ratio=increase:flags=lanczos,crop=1080:1920:(iw-1080)*{cx}:(ih-1920)*{cy}',d+'/%03d.jpg'])
F=sorted(glob.glob(d+'/*.jpg'));K=cv2.resize(cv2.imread(f'{b}/{key:03d}.jpg'),(270,480)).astype(float);e=[np.abs(cv2.resize(cv2.imread(f),(270,480))-K).mean() for f in F];j=int(np.argmin(e));s=max(0,j-kp)
for f in glob.glob(o+'/*.jpg'):os.remove(f)
G=F[s:s+n]
for i,f in enumerate(G):shutil.copy(f,f'{o}/{i:03d}.jpg')
nk=j-s;p=f'fx/k{R}/{k}_{nk:03d}.png';q=cv2.imread(f'fx/k{R}/{k}_{key:03d}.png');os.makedirs('eb/kbak',exist_ok=True)
if os.path.exists(p) and nk!=key:shutil.copy(p,f'eb/kbak/{R}{k}_{nk:03d}.png')
cv2.imwrite(p,q);L=json.load(open(f'eb/plan_{R}.json'));L[k]['keys']=[nk];json.dump(L,open(f'eb/plan_{R}.json','w'),indent=0)
shutil.rmtree(d);shutil.rmtree(f'wh/m/{R}{k}',1);shutil.rmtree(f'eb/o/{R}{k}',1);print(k,'fps',r,'n',len(G),'need',n,'key',nk,'err',round(min(e),2))
