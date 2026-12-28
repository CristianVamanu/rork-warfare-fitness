# voB.py <lines.json> <letter> <takes>: one flowing take per sentence, never split. Run from pr/ (needs ref_am_onyx.wav)
import json,sys,os,torch,soundfile as sf
torch.set_num_threads(3)
from chatterbox.tts import ChatterboxTTS
m=ChatterboxTTS.from_pretrained('cpu');m.prepare_conditionals('ref_am_onyx.wav',exaggeration=.6)
T=json.load(open(f'../wh/{sys.argv[1]}'))
for j in range(int(sys.argv[3])):
    for i,s in enumerate(T):
        f=f'../wh/tk/{sys.argv[2]}{i:02d}_{j}.wav'
        if os.path.exists(f):continue
        torch.manual_seed(4100+i*11+j*37);w=m.generate(s,exaggeration=.6,cfg_weight=.5,temperature=.65);sf.write(f,w[0].numpy(),m.sr);print(f,round(w.shape[1]/m.sr,2),flush=True)
print('DONE')
