import json,re,collections
T={t['name']:t for t in json.load(open('../ttf.json'))};N=json.load(open('names.json'))
def key(n):
    w=re.sub(r"[^a-z0-9]+",' ',n.lower().replace("'",'').replace("’",'')).split()
    return ' '.join(x if len(x)<=2 or re.search('(ss|us|is)$',x) else x[:-2] if re.search('(ss|sh|ch)es$',x) else x[:-1] if x.endswith('s') else x for x in w)
M={};bad=[]
for l in open('map.txt'):
    a,_,b=l.strip('\n').partition(' =')
    a=a.strip()
    ns=[x.strip() for x in b.split('|') if x.strip()]
    if not ns: continue
    if a not in T: bad.append(a);continue
    for n in ns:
        k=key(n)
        if k in M and M[k]!=T[a]['id']: print('CLASH',n,M[k],T[a]['id'])
        M[k]=T[a]['id']
print('unknown 3D',bad)
al={x for v in N['prog'].values() for x in v}
print('program names covered',sum(key(x) in M for x in al),'/',len(al));print('NOT:',' | '.join(sorted(x for x in al if key(x) not in M)))
print('lib covered',sum(key(x) in M for x in N['lib']),'/',len(N['lib']));ids=sorted(set(M.values()));print('3D used',len(ids))
for p,v in N['prog'].items(): print(p,sum(key(x) in M for x in v),'/',len(v))
json.dump(M,open('map.json','w'),indent=0,sort_keys=True)
import subprocess
o=subprocess.run(['git','-C','../keep/ttf.git','ls-tree','-r','-l','HEAD','data/clips'],capture_output=True,text=True).stdout
sz={l.split('\t')[1].split('/')[-1]:int(l.split()[3]) for l in o.splitlines()}
print('MB',sum(sz[f'{i}-{s}.bin'] for i in ids for s in('male','female'))/1e6)