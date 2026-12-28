import re,json,glob,subprocess,numpy as np,os
from faster_whisper import WhisperModel
from difflib import SequenceMatcher as Q
m=WhisperModel('small.en',device='cpu',compute_type='int8',cpu_threads=3)
L=["Easy is killing you.","Snooze the alarm. Skip the gym. Start on Monday.","How's that working out?","So pick it up.","Chest. Back. Shoulders. Arms. Legs.","Heavy. Heavier. Again.","The weight doesn't care how you feel.","It only moves when you do.","Open the app. Get your orders. Move.","Sixteen programs. Every rep logged. No guessing.","Stop waiting. Start the war."]
N=lambda s:re.sub(r'[^a-z0-9 ]','',s.lower().replace('16','sixteen')).split()
B={}
for f in sorted(glob.glob('tk/*.wav')):
    i=int(f[3:5]);a=np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',f,'-ac','1','-ar','16000','-f','f32le','-'],capture_output=True).stdout,np.float32)
    s,_=m.transcribe(np.concatenate([np.zeros(4000,np.float32),a,np.zeros(8000,np.float32)]),word_timestamps=True,beam_size=3,condition_on_previous_text=False)
    w=[x for g in s for x in g.words];t=N(' '.join(x.word for x in w));q=Q(None,t,N(L[i])).ratio();p=[x.probability for x in w] or [0]
    B.setdefault(i,[]).append((q*4+float(np.mean(p))+.6*float(min(p)),f,round(q,2),round(len(a)/16000,2),' '.join(t),[[x.word.strip(),round(x.start-.25,2),round(x.end-.25,2)] for x in w]))
O={}
for i in sorted(B):b=max(B[i]);O[i]=dict(f=b[1],w=b[5],t=L[i]);print(i,b[1:5],'' if b[2]==1 else '<<<')
json.dump(O,open('best.json','w'))
