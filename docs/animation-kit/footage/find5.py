import json,subprocess,urllib.parse,cv2,numpy as np,os
from concurrent.futures import ThreadPoolExecutor as T
Q=['shirtless man mirror bathroom','man looking at his body in mirror','man eating junk food sofa','man eating burger close up','man eating pizza night','man eating healthy meal prep','athlete eating chicken rice','man drinking protein shake','man scrolling phone in bed night','man on couch watching tv remote','man looking at phone jealous','heavy barbell deadlift man','man bench press heavy','man squat rack sweat','muscular man dumbbell press','rope climb athlete','man box jump gym','weight plate falling floor','barbell drop gym','man sweating close up face gym','man staring camera serious dark','man walking away gym door night','man running stairs hoodie','man tying gym shoes bench','man chalk hands barbell','muscular man back pose dark','man push up sweat floor','man looking down disappointed']
old=set(v['id'] for n in('px','pl','p3','p4') for _,v in json.load(open(n+'.json')))
def g(q):
    try:return json.loads(subprocess.run(['curl','-s','-m','30','https://api.pexels.com/videos/search?orientation=portrait&size=medium&per_page=24&query='+urllib.parse.quote(q)],capture_output=True).stdout)['videos']
    except Exception as e:return []
S={}
for q,r in zip(Q,T(8).map(g,Q)):
    for v in r:
        if v['id'] not in old and v['duration']>=4:S.setdefault(v['id'],(q,v))
L=list(S.values());json.dump(L,open('p5.json','w'));print(len(L));os.makedirs('t5',exist_ok=True)
list(T(16).map(lambda j:subprocess.run(['curl','-s','-m','20','-o',f't5/{j[0]}.jpg',j[1][1]['image'].split('?')[0]+'?w=200&h=356&fit=crop']),enumerate(L)));R=[]
for i in range(len(L)):
    a=cv2.imread(f't5/{i}.jpg');a=cv2.resize(a,(110,196)) if a is not None else np.zeros((196,110,3),np.uint8);cv2.rectangle(a,(0,0),(46,18),0,-1);cv2.putText(a,str(i),(2,14),0,.52,(0,255,255),2);R.append(a)
while len(R)%18:R.append(R[0]*0)
rows=[np.hstack(R[q:q+18]) for q in range(0,len(R),18)]
for j in range(0,len(rows),7):cv2.imwrite(f't5_{j//7}.jpg',np.vstack(rows[j:j+7]))
