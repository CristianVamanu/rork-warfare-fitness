"""Shape the scanned body to the turnaround pictures. Units: grid px (1150 per body height)."""
from prep import *
from scipy.interpolate import RBFInterpolator
from scipy.ndimage import gaussian_filter1d
SC=1150
def frame(c,m,w):
    ys=np.flatnonzero(m.any(1));xs=np.flatnonzero(m.any(0));f=SC/(ys[-1]-ys[0]);H=np.array([[f,0,w/2-f*(xs[0]+xs[-1])/2],[0,f,SC*.01-f*ys[0]]])
    return cv2.warpAffine(c,H,(w,1180),borderValue=(255,)*3,flags=cv2.INTER_CUBIC),(cv2.warpAffine(m*255,H,(w,1180),flags=cv2.INTER_LINEAR)>127).astype('uint8')
def cont(m):
    c=max(cv2.findContours(m,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE)[0],key=len)[:,0].astype(float);return c
def seg(c,i,j): # shortest way round
    n=len(c);a=np.arange(i,i+(j-i)%n+1)%n;b=np.arange(j,j+(i-j)%n+1)[::-1]%n;return c[a if len(a)<=len(b) else b]
def res(s,n):
    d=np.r_[0,np.cumsum(np.hypot(*np.diff(s,axis=0).T))];t=np.linspace(0,d[-1],n);return np.stack([np.interp(t,d,s[:,0]),np.interp(t,d,s[:,1])],1),d[-1]
# landmark pairs round the outline, picture-left side: mesh x,y -> picture x,y ; then inside points
OUT={'male':[(380,12,388,12),(326,60,332,55),(321,97,331,95),(334,127,344,121),(338,160,346,155),(338,176,346,168),(270,215,283,217),(204,285,218,285),(190,395,198,395),(147,560,167,550),(143,690,205,643),(177,570,202,552),(228,400,253,405),(258,360,279,352),(283,430,298,440),(280,497,297,475),(248,710,248,697),(270,795,270,830),(256,920,242,910),(272,1070,250,1060),(238,1150,222,1150),(305,1157,280,1157),(312,1070,292,1060),(338,930,325,910),(337,860,321,853),(368,722,372,712),(380,660,383,655)],
'female':[(380,12,375,12),(342,48,340,45),(325,85,326,82),(321,117,324,108),(334,147,334,131),(340,170,342,160),(341,195,345,192),(265,238,268,222),(225,290,243,285),(212,420,228,410),(187,570,210,555),(188,690,235,643),(205,590,237,558),(250,400,272,408),(279,340,290,350),(302,440,311,412),(282,497,298,440),(250,640,260,592),(267,800,283,800),(254,930,265,900),(266,1070,285,1070),(236,1150,266,1150),(302,1150,318,1150),(303,1070,320,1060),(328,920,339,910),(328,870,333,850),(372,660,370,615),(380,632,378,598)]}
INN={'male':[(358,94,368,92),(404,94,410,92),(380,88,389,88),(380,118,389,115),(370,117,379,115),(390,117,399,115),(364,140,372,134),(398,140,406,134),(380,136,389,131),(380,173,389,164),(345,85,353,82),(417,85,422,82),(380,50,388,50),(380,215,389,215),(302,330,320,313),(456,330,461,313),(380,345,391,328),(380,463,391,433),(380,507,391,490),(258,310,281,300),(502,310,500,300),(298,830,295,815),(460,830,466,815),(310,716,310,706),(450,716,456,706)],
'female':[(357,117,356,104),(403,117,398,104),(380,114,376,104),(379,143,375,130),(369,144,368,130),(390,144,384,130),(363,162,360,147),(398,162,391,147),(380,160,376,145),(380,189,377,173),(348,102,346,92),(412,102,406,92),(380,62,376,56),(380,228,377,215),(380,296,377,267),(380,393,377,352),(380,482,377,436),(380,512,377,456),(300,830,307,810),(460,830,449,810),(310,652,315,605),(450,652,440,605)]}
CEN={'male':(380,388),'female':(380,376.5)}
NOH={'female'}
def front(k,p,W,c,m,mir=False):
    """thin-plate map from mesh front plane to the picture"""
    X=p[:,0]*SC+380;Y=SC*.51-p[:,1]*SC;_,_,t=rast(X,Y,p[:,2],W,np.zeros((len(p),1)),760,1180);g=cont((t>=0).astype('uint8'));q=cont(m);A,B=[],[]
    L=np.array(OUT[k],float)
    for sd in(0,1):
        l=L.copy()
        if sd: l[:,0]=2*CEN[k][0]-l[:,0];l[:,2]=2*CEN[k][1]-l[:,2]
        if sd and k=='male': l[:,2]-=np.interp(l[:,3],[840,1000],[0,14])
        ia=[np.argmin(((g-e[:2])**2).sum(1)) for e in l];ib=[np.argmin(((q-e[2:])**2).sum(1)) for e in l]
        for i in range(len(l)-1):
            if False:   # her thumbs point outward: only the finger tip and wrist are matched
                A+=[g[ia[i+1]]];B+=[q[ib[i+1]]];continue
            if k=='female' and i in(3,4,5) or k=='female' and i==6 and sd: # hair hangs beside the neck: use the marks, not the outline
                n=4;f=np.linspace(0,1,n)[1:,None];A+=list(l[i,:2]*(1-f)+l[i+1,:2]*f);B+=list(l[i,2:]*(1-f)+l[i+1,2:]*f);continue
            sa,da=res(seg(g,ia[i],ia[i+1]),2);n=max(2,int(da/16)+1);A+=list(res(seg(g,ia[i],ia[i+1]),n)[0][1:]);B+=list(res(seg(q,ib[i],ib[i+1]),n)[0][1:])
    I=np.array(INN[k],float);A=np.array(A+list(I[:,:2]));B=np.array(B+list(I[:,2:]));_,u=np.unique(A.round(),axis=0,return_index=True)
    r=RBFInterpolator(A[u],B[u],kernel='thin_plate_spline',smoothing=2.,neighbors=60);return r(np.stack([X,Y],1)),A[u],B[u]
