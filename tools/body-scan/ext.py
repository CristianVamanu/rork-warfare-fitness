import sys, struct, json, numpy as np
f=open(sys.argv[1],'rb'); f.read(12); n,_=struct.unpack('<II',f.read(8)); j=json.loads(f.read(n)); bl,_=struct.unpack('<II',f.read(8)); base=f.tell()
acc=j['accessors']; bv=j['bufferViews']; CT={5126:'<f4',5125:'<u4',5123:'<u2',5121:'u1',5120:'i1',5122:'<i2'}
def read(i,k):
    a=acc[i]; v=bv[a['bufferView']]; dt=np.dtype(CT[a['componentType']]); st=v.get('byteStride') or dt.itemsize*k
    f.seek(base+v.get('byteOffset',0)+a.get('byteOffset',0)); raw=np.frombuffer(f.read(st*(a['count']-1)+dt.itemsize*k),dtype='u1')
    out=np.lib.stride_tricks.as_strided(raw,shape=(a['count'],dt.itemsize*k),strides=(st,1)).copy().view(dt).reshape(a['count'],k).astype(np.float64 if dt.kind=='f' else np.int64)
    if a.get('normalized'): out=out/ {1:255.,2:65535.}[dt.itemsize] if dt.kind=='u' else out/{1:127.,2:32767.}[dt.itemsize]
    return out
p=j['meshes'][0]['primitives'][0]; A=p['attributes']
P=read(A['POSITION'],3); N=read(A['NORMAL'],3); UV=read(A['TEXCOORD_0'],2); I=read(p['indices'],1).reshape(-1,3)
print(P.shape,I.shape,'uv',UV.min(0),UV.max(0), j['nodes'][0], j.get('extensionsUsed'))
np.savez(sys.argv[2]+'.npz',P=P,N=N,UV=UV,I=I)
m=j['materials'][0]; tex=j['textures']
for nm,ti in [('base',m['pbrMetallicRoughness']['baseColorTexture']['index']),('mr',m['pbrMetallicRoughness']['metallicRoughnessTexture']['index']),('nrm',m['normalTexture']['index'])]:
    im=j['images'][tex[ti]['source']]; v=bv[im['bufferView']]; f.seek(base+v.get('byteOffset',0)); open(f"{sys.argv[2]}_{nm}.{'jpg' if 'jpeg' in im['mimeType'] else 'png'}",'wb').write(f.read(v['byteLength']))
print(json.dumps(m)[:500])
