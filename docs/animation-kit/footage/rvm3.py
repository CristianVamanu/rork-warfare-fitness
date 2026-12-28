import onnxruntime as O,cv2,numpy as np,glob,os,sys,time,cfg
s=O.SessionOptions();s.intra_op_num_threads=1;S=O.InferenceSession('rvm.onnx',s)
for R in sys.argv[1]:
    for k,q in cfg.S[R].items():
        if not q[7]:continue
        F=sorted(glob.glob(f'f/{R}{k}/*.jpg'));os.makedirs(f'm/{R}{k}',exist_ok=True)
        if len(glob.glob(f'm/{R}{k}/*.jpg'))==len(F):continue
        r=[np.zeros((1,1,1,1),np.float32)]*4;t=time.time()
        for f in F[:4][::-1]+F:
            a=cv2.imread(f)[...,::-1].astype(np.float32)/255;a=np.clip(a*min(1.6,q[2]),0,1);y=S.run(None,{'src':a.transpose(2,0,1)[None],'r1i':r[0],'r2i':r[1],'r3i':r[2],'r4i':r[3],'downsample_ratio':np.float32([.3])});r=y[2:]
            cv2.imwrite(f.replace('f/','m/',1),(y[1][0,0]*255).astype(np.uint8),[1,95])
        print(R+k,len(F),round(time.time()-t,1),flush=True)
