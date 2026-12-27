import json,struct,base64,os,subprocess as sp
S='/tmp/claude-0/s/417933274276/scratchpad/';O=S+'m3d/d/'
def g(p):return sp.run(['git','-C',S+'keep/ttf.git','show','HEAD:'+p],capture_output=True,check=True).stdout
def enc(p,dst,head=None):
    o={'b':base64.b64encode(g(p)).decode()}
    if head:o['h']=json.loads(g(head))
    json.dump(o,open(O+dst,'w'))
import sys
for e in sys.argv[1:]:
    p=f'data/clips/{e}-male.bin';b=g(p);h=json.loads(b[8:struct.unpack_from('<I',b,4)[0]].rstrip(b'\0 '));enc(p,f'clip-{e}-male.json')
    for x in [h.get('prop'),h.get('stationary')]+[q[0] for q in h.get('pieces',[])]+h.get('rigid',[]):
        if x and not os.path.exists(O+f'equipment-{x}.json'):enc(f'data/equipment/{x}.bin',f'equipment-{x}.json',f'data/equipment/{x}.json');print(e,x)
    print(e,h['rig'],h['camera'],list(h['guides']))
