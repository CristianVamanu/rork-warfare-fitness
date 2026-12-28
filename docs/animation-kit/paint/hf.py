import sys,json,subprocess,os,time,uuid,re,requests
B='https://black-forest-labs-flux-2-klein-4b.hf.space/gradio_api'
def run(inp,out,prompt,w=1080//16*16,h=1920,ep='infer',seed=7,steps=4,mode=None):
    p=requests.post(B+'/upload',files={'files':open(inp,'rb')},timeout=60);p.raise_for_status();p=p.json()[0]
    img=[{'image':{'path':p,'meta':{'_type':'gradio.FileData'}},'caption':None}]
    d=[prompt,img,mode or 'Distilled (4 steps)',seed,False,w,h,steps,1.0,False]
    r=requests.post(f'{B}/call/{ep}',json={'data':d},timeout=60);
    if not r.ok:return r.text[:500]
    e=r.json()['event_id'];s=requests.get(f'{B}/call/{ep}/{e}',timeout=240).text
    m=re.search(r'event: complete\ndata: (.*)',s)
    if not m:return s[-500:]
    o=json.loads(m[1])[0];u=o['url'] if 'url' in o else o['image']['url'];b=requests.get(u,timeout=60);b.raise_for_status();open(out,'wb').write(b.content);return 'ok'
