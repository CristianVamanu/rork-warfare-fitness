import cv2,numpy as np,glob
P='/tmp/claude-0/s/417933274276/scratchpad/m3d/film/'
for w in('prog','ab','bg'):
    F=sorted(glob.glob(P+w+'/*.jpg'));I=[cv2.imread(f) for f in F];S=[cv2.resize(i,(54,i.shape[0]//20),interpolation=3).astype(int) for i in I]
    bad=[]
    if w=='prog':
        by=slice(99,104);R=(100,102,104);ref={r:np.median([s[r,8:46].mean() for s in S]) for r in R};ok=lambda s:all(abs(s[r,8:46].mean()-ref[r])<25 for r in R)
        bad=[i for i,s in enumerate(S) if not ok(s)]
        for i in bad:
            j=next(k for k in list(range(i+1,len(S)))+list(range(i-1,-1,-1)) if k not in bad);I[i][1480:]=I[j][1480:];cv2.imwrite(F[i],I[i],[1,93])
        S=[cv2.resize(i,(54,i.shape[0]//20),interpolation=3).astype(int) for i in I]
    # lone frames unlike both neighbours
    od=[(round(float(min(np.abs(S[i]-S[i-1]).mean(),np.abs(S[i]-S[i+1]).mean())/(np.abs(S[i-1]-S[i+1]).mean()+1)),2),i) for i in range(1,len(S)-1)]
    print(w,len(S),'patched',bad,'odd',sorted(od)[-5:])
