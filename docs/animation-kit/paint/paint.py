import json,os,subprocess,time,sys,cv2
R=sys.argv[1];os.chdir('/tmp/claude-0/s/417933274276/scratchpad/fx');sys.path[:0]=['.','../wh'];from hf import run;import cfg,numpy as np
P=[l for l in open('q.sh') if l.startswith('P=')][0][3:].strip().strip('"');L=json.load(open(f'../eb/plan_{R}.json'));D=f'k{R}';os.makedirs(D,exist_ok=True)
nxt=0
def todo():
    L=json.load(open(f'../eb/plan_{R}.json'));J=sorted([(j,n,k,i) for n,(k,v) in enumerate(L.items()) for j,i in enumerate(v['keys'])]);return [(k,i,L[k]['note']) for _,_,k,i in J if not os.path.exists(f'{D}/{k}_{i:03d}.png') and not os.path.exists(f'{D}/{k}_{i:03d}.bad')]
while todo():
    k,i,nt=todo()[0];o=f'{D}/{k}_{i:03d}.png';p=nt+' '+P;t=time.time();how='fast'
    a=cv2.imread(f'../wh/f/{R}{k}/{i:03d}.jpg');a=np.clip(255*(a/255.)**(1/cfg.S[R][k][2]),0,255).astype(np.uint8);T=f'{D}/_t.png';I=f'{D}/_in.png'
    if t>nxt:
        cv2.imwrite(I,cv2.resize(a,(576,1024),interpolation=cv2.INTER_AREA))
        try:r=run(I,f'{D}/_t.webp',p,576,1024)
        except Exception as e:r=str(e)
        if r=='ok':subprocess.run(['ffmpeg','-nostdin','-v','error','-y','-i',f'{D}/_t.webp',T]);os.rename(T,o)
        else:nxt=time.time()+2400;print('fast limit:',r[-120:].replace('\n',' '),flush=True)
    if not os.path.exists(o):
        how='slow';cv2.imwrite(I,cv2.resize(a,(432,768),interpolation=cv2.INTER_AREA))
        subprocess.run(['sd/build/bin/sd-cli','--diffusion-model','m.gguf','--llm','q.gguf','--vae','vae.safetensors','-r',I,'-p',p,'--cfg-scale','1','--steps','4','-W','432','-H','768','-t','4','--seed','7','-o',T],stdout=open(f'{D}/log.txt','w'),stderr=subprocess.STDOUT,stdin=subprocess.DEVNULL)
        os.rename(T,o) if os.path.exists(T) else open(o[:-3]+'bad','w').close()
    print(time.strftime('%T'),k,i,how,round(time.time()-t),'s','ok' if os.path.exists(o) else 'FAILED',flush=True)
print('PAINTED',R)
