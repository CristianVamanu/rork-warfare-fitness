import cv2,glob,os,sys;R,w,n=sys.argv[1],*map(int,sys.argv[2].split('/'));os.chdir('/tmp/claude-0/s/417933274276/scratchpad/eb');cv2.setNumThreads(1)
F=sorted(glob.glob(f'o/{R}[a-z]*/[0-9]*.png'))
for f in F[w::n]:
    k=f.split('/')[1];o=f'../wh/c/{k}/'+os.path.basename(f)[:-3]+'jpg'
    a=cv2.resize(cv2.imread(f),(1080,1920),interpolation=cv2.INTER_LANCZOS4);a=cv2.bilateralFilter(a,5,22,3);a=cv2.addWeighted(a,1.9,cv2.GaussianBlur(a,(0,0),2.4),-.9,0);cv2.imwrite(o,a,[1,94])
