import json,subprocess,os,cv2,numpy as np,sys
from concurrent.futures import ThreadPoolExecutor as T
W=[v for _,v in json.load(open('px.json'))];A=json.load(open('../big/px.json'));X=[v for _,v in json.load(open('pl.json'))] if os.path.exists('pl.json') else []
I=sys.argv[2].split(',')
def d(k):
    v={'W':W,'A':A,'L':X,'P':[v for _,v in json.load(open('p3.json'))],'Q':[v for _,v in json.load(open('p4.json'))],'S':[v for _,v in json.load(open('p5.json'))]}[k[0]][int(k[1:])];o=f'v/{k}.mp4'
    fs=[y for y in v['video_files'] if (min(y['width'] or 0,y['height'] or 0)>=(1440 if k[0]=='L' else 1080))];f=sorted(fs or v['video_files'],key=lambda y:(y['width']or 0)*(y['height']or 0))[0 if fs else -1]
    for s in(f'../rf/v/{k}.mp4',f'../ps/v/{k}.mp4',f'../big/v/{k[1:]}.mp4'):
        if k[0]=='A' and os.path.exists(s) and not os.path.exists(o):os.symlink('../'+s,o)
    if not os.path.exists(o):subprocess.run(['curl','-s','--max-time','80','-o',o+'.t',f['link']]);os.rename(o+'.t',o)
    D=v['duration'];subprocess.run(['ffmpeg','-nostdin','-y','-v','error','-threads','1','-i',o,'-vf',f'fps={12/D},scale=88:156:force_original_aspect_ratio=increase,crop=88:156,tile=12x1','-frames:v','1',f'v/{k}.jpg'])
    return k,D
q=[]
for k,D in T(8).map(d,I):
    a=cv2.imread(f'v/{k}.jpg');a=np.zeros((156,1056,3),np.uint8) if a is None else cv2.resize(a,(1056,156));cv2.putText(a,f'{k} {D}s',(4,20),0,.65,(0,255,255),2);q.append(a)
while len(q)%2:q.append(q[0]*0)
r=[np.hstack(q[i:i+2]) for i in range(0,len(q),2)]
for j in range(0,len(r),12):cv2.imwrite(f'{sys.argv[1]}{j//12}.jpg',np.vstack(r[j:j+12]))
