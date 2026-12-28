"""Copy the 3D demos the app uses out of a clone of the exercise library.
Usage: python3 scripts/demo3d/export.py <path to the bare clone> <git ref>   -> public/demo3d"""
import json, os, struct, subprocess, sys
root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
out = os.path.join(root, 'public', 'demo3d')
def read(p): return subprocess.run(['git', '-C', sys.argv[1], 'show', sys.argv[2] + ':' + p], capture_output=True, check=True).stdout
def save(p, b):
    q = os.path.join(out, p); os.makedirs(os.path.dirname(q), exist_ok=True); open(q, 'wb').write(b)
ids = json.load(open(os.path.join(root, 'src/lib/demo3d/meta.json')))['ex']
rigs, gear, total = set(), set(), 0
for i in ids:
    for sex in ('male', 'female'):
        b = read(f'data/clips/{i}-{sex}.bin'); total += len(b); save(f'clips/{i}-{sex}.bin', b)
        h = json.loads(b[8:struct.unpack_from('<I', b, 4)[0]].rstrip(b'\0 '))
        rigs.add(h['rig']); gear |= {x for x in [h.get('prop'), h.get('stationary'), *[p[0] for p in h.get('pieces', [])], *h.get('rigid', [])] if x}
# Rigs and equipment keep their JSON header beside the payload; join them into one TTF1 file each.
def join(folder, name):
    head = json.dumps(json.loads(read(f'data/{folder}/{name}.json')), separators=(',', ':')).encode(); body = read(f'data/{folder}/{name}.bin')
    if body[:4] == b'TTF1': return save(f'{folder}/{name}.bin', body)
    start = (8 + len(head) + 15) // 16 * 16
    save(f'{folder}/{name}.bin', struct.pack('>I', 0x54544631) + struct.pack('<I', start) + head.ljust(start - 8) + body)
for n in rigs: join('rigs', n)
for n in gear: join('equipment', n)
for s in ('male', 'female'): save(f'skins/{s}.jpg', read(f'data/skins/{s}.jpg'))
save('LICENSE.txt', read('LICENSE') + b'\n\n--- Gym equipment models ---\n\n' + read('data/equipment/gym3d-LICENSE.txt'))
print(len(ids), 'exercises', len(rigs), 'rigs', len(gear), 'equipment', round(total / 1e6), 'MB of clips')
