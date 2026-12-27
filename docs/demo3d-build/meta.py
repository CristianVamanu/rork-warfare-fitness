import json
T={t['id']:t for t in json.load(open('../ttf.json'))}
tips={}
for l in open('tips.txt'):
    a,b=l.strip().split(' = ',1);g,t=b.split(' | ');tips[a]=[g,t];assert len(t)<=52 and len(g)<=18,(g,t)
import mapchk2 as mk
M=mk.M;ids=sorted(set(M.values()));need={m['label'] for i in ids for m in T[i]['mistakes']}
print('no tip:',need-set(tips));print('labels per ex',{len(T[i]['mistakes']) for i in ids})
SP={('barbell-incline-bench-press','Elbows flare out'):['Elbows tucked','Keep your elbows 45 to 60° from your body.']}
out={}
for i in ids:
    t=T[i];out[i]=dict(n=t['name'],m=[[m['name'],m['share']] for m in t['muscles']],x=[[m['id'],m['region'],m['label'],*(SP.get((i,m['label'])) or tips[m['label']])] for m in t['mistakes'][:3]])
json.dump(dict(names=M,ex=out),open('meta.json','w'),ensure_ascii=False,separators=(',',':'));print(len(json.dumps(out)))
for i in ['push-up','barbell-deadlift','long-run','burpee','front-plank-on-elbows','parallel-bar-dips','pike-push-up','cable-rope-face-pulls','hanging-leg-raise','dumbbell-farmer-carry']:print(i,out.get(i))
