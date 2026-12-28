"""Build src/lib/demo3d/{meta,swaps}.json from the 3D catalogue and the hand-made lists here.
Usage: python3 docs/demo3d-build/build.py <bare clone> <git ref>"""
import json, os, re, struct, subprocess, sys, collections
here = os.path.dirname(os.path.abspath(__file__)); out = os.path.join(here, '../../src/lib/demo3d')
git = lambda *a: subprocess.run(['git', '-C', sys.argv[1], *a], capture_output=True, check=True).stdout
ref = sys.argv[2]; C = json.loads(git('show', f'{ref}:data/catalog.json')); T = {x['name']: x for x in C}
def key(n):
    w = re.sub(r"[^a-z0-9]+", ' ', n.lower().replace("'", '').replace("’", '')).split()
    return ' '.join(x if len(x) <= 2 or re.search('(ss|us|is)$', x) else x[:-2] if re.search('(ss|sh|ch)es$', x) else x[:-1] if x.endswith('s') else x for x in w)
def rows(f):
    for l in open(os.path.join(here, f)):
        a, _, b = l.strip('\n').partition(' =')
        if a.strip(): yield a.strip(), [x.strip() for x in b.split('|') if x.strip()]
# Names that would say one exercise while the old library's same name means another.
RENAME = {'hamstring-curl': 'Standing Leg Curl', 'seated-calf-raise': 'Dumbbell Seated Calf Raise', 'kettlebell-row': 'Double Kettlebell Row', 'pallof-press': 'Band Pallof Press'}
for i, n in RENAME.items(): assert n not in T, n
names, spelled = {}, collections.defaultdict(list)
def put(n, i, strict=True):
    k = key(n)
    if k in names and names[k] != i:
        if strict: print('CLASH', n, names[k], i)
        return
    names[k] = i
hand = [r for f in ('map.txt', 'map2.txt') for r in rows(f)]
for a, ns in hand:
    if a not in T: print('UNKNOWN 3D', a); continue
    for n in ns: put(n, T[a]['id']); spelled[T[a]['id']].append(n)
for x in C: put(RENAME.get(x['id'], x['name']), x['id'], True)
tips = {}
for l in open(os.path.join(here, 'tips.txt')):
    a, b = l.strip().split(' = ', 1); g, t = b.split(' | '); tips[a] = [g, t]; assert len(t) <= 52 and len(g) <= 18, (g, t)
SP = {('barbell-incline-bench-press', 'Elbows flare out'): ['Elbows tucked', 'Keep your elbows 45 to 60° from your body.']}
COARSE = {'Quads': 'Legs', 'Hamstrings': 'Legs', 'Adductors': 'Legs', 'Abductors': 'Legs', 'Calves': 'Calves', 'Tibialis': 'Calves', 'Glutes': 'Glutes', 'Core': 'Core', 'Obliques': 'Core', 'Hip Flexors': 'Core',
  'Front Delts': 'Shoulders', 'Side Delts': 'Shoulders', 'Rear Delts': 'Shoulders', 'Upper Back': 'Back', 'Lats': 'Back', 'Traps': 'Back', 'Lower Back': 'Back', 'Chest': 'Chest', 'Triceps': 'Triceps', 'Biceps': 'Biceps', 'Forearms': 'Forearms', 'Neck': 'Neck'}
KIT = [('Suspension', 'Suspension Trainer'), (r'Kettlebell', 'Kettlebell'), (r'Dumbbell|Arnold|Zottman|Spider Curl|Tate|Devil Press|Man Maker|Floor Press|Prone Y T', 'Dumbbell'), (r'Smith', 'Smith Machine'),
  (r'Cable|Bayesian|Face Pull|Pushdown|Push Downs|Lat Pulldown|Narrow Pulldown|Seated Cable', 'Cable'), (r'\bBand', 'Resistance Band'), (r'Landmine|Meadows', 'Landmine'), (r'Trap Bar', 'Trap Bar'), (r'EZ Bar', 'EZ Bar')]
FIX = {'Cuban Press': 'Barbell', 'Anti Gravity Press': 'EZ Bar', 'Overhead Hold with Load': 'Barbell', 'Barbell Floor Press': 'Barbell', 'Pallof Press': 'Resistance Band', 'Wall Ball': 'Medicine Ball', 'Medicine Ball Throw': 'Medicine Ball',
  'Decline Crunch': 'Bench', 'Decline Sit-Up': 'Bench', 'Bench Dragon Flag': 'Bench', 'Foot Assisted Pull-Up': 'Bodyweight', 'Battle Ropes': 'Battle Ropes', 'Box Jump': 'Box', 'Jump Rope': 'Jump Rope', 'Press Sit-Up': 'Barbell', 'Wrist Roller': 'Wrist Roller', 'Romanian Deadlift Hamstring Sweeps': 'Bodyweight', 'Front Raise and Pullover': 'Barbell'}
def kit(x, h):
    n = x['name']
    if n in FIX: return [FIX[n]]
    if x['set'] == 'q_mobility' and not re.search('Band', n): return ['Bodyweight']
    gear = ' '.join(g for g in [h.get('prop'), h.get('stationary'), *[p[0] for p in h.get('pieces', [])], *h.get('rigid', [])] if g).lower()
    for r, k in KIT:
        if re.search(r, n): return [k]
    if x['set'] in ('c_legs',) and 'Sissy Squat' != n and not re.search('Nordic|Towel', n): return ['Machine']
    if re.search(r'Machine|Lever|Hammer Strength|Pec|Selectorized|Assisted Pull|Elliptical|Arc Trainer|Climber|Ski Erg|Bike|Cycling|Ride|Treadmill|Rowing|Sled|Belt Squat|Seal|Roman Chair|T-Bar', n) and n != 'Mountain Climber': return ['Machine']
    if re.search(r'Barbell|JM Press|Deadlift|Rack Pull|Good Morning|Pendlay|Yates|Overhead Press|Z Press|Bradford|Behind-the-Neck|Front Squat|Pause Squat|Zercher|Snatch|Clean|Jerk|Hip Thrust', n) and not re.search('Bodyweight|Single Leg(ged)? ', n): return ['Barbell']
    for r, k in [('barbell|plate', 'Barbell'), ('dumbbell', 'Dumbbell'), ('kettlebell', 'Kettlebell'), ('band', 'Resistance Band'), ('gym-', 'Machine')]:
        if re.search(r, gear): return [k]
    return ['Bodyweight']
head = lambda i: (lambda b: json.loads(b[8:struct.unpack_from('<I', b, 4)[0]].rstrip(b'\0 ')))(git('show', f'{ref}:data/clips/{i}-male.bin'))
for a, ns in rows('accepted.txt'):
    if a in T: spelled[T[a]['id']] += [n for n in ns if key(n) not in names]
ex = {}; missing = set()
for x in C:
    for m in x['mistakes'][:3]:
        if m['label'] not in tips: missing.add(m['label'])
if missing: sys.exit('no tip: ' + ' | '.join(missing))
for x in C:
    i = x['id']; mus = x['muscles']; top = [m['name'] for m in mus if m['share'] >= .6] or [mus[0]['name']] if mus else []
    ex[i] = dict(n=RENAME.get(i, x['name']), m=[[m['name'], m['share']] for m in mus], x=[[m['id'], m['region'], m['label'], *(SP.get((i, m['label'])) or tips[m['label']])] for m in x['mistakes'][:3]],
        g=list(dict.fromkeys([COARSE[t] for t in top] + [m['name'] for m in mus if m['share'] >= .35])), k=kit(x, head(i)), a=list(dict.fromkeys(n for n in spelled[i] if key(n) != key(RENAME.get(i, x['name'])))))
sug = {}
for a, ns in rows('accepted.txt'):
    if a not in T: print('UNKNOWN 3D', a); continue
    for n in ns:
        if key(n) in names: print('already matched', n); continue
        if key(n) in sug and sug[key(n)] != T[a]['id']: print('TWO', n)
        sug[key(n)] = T[a]['id']
save = lambda f, d: open(os.path.join(out, f), 'w').write(json.dumps(d, ensure_ascii=False, separators=(',', ':')))
# Accepted replacements: the old name finds the new demo, and programs show the new name.
ALT = {'band pull apart': 'prone-y-t-raises', 'superman row with towel': 'prone-y-t-raises'}  # when the day already has the first pick
swaps = {k: [i, ex[i]['n'], *([ALT[k], ex[ALT[k]]['n']] if k in ALT else [])] for k, i in sug.items()}; assert set(ALT) <= set(swaps)
names.update(sug)
save('meta.json', dict(names=names, ex=ex)); save('swaps.json', swaps)
print(len(ex), 'exercises', len(names), 'names', len(sug), 'suggestions')
by = collections.defaultdict(list)
for i, x in ex.items(): by[x['k'][0]].append(x['n'])
for k in ('Bodyweight', 'Barbell', 'Machine', 'Dumbbell'): print('##', k, len(by[k]), ' | '.join(by[k]))
print({k: len(v) for k, v in by.items()})
