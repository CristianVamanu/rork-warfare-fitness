const Q=[[0,shot('mir',{w:['YOUR','BODY'],Y:430,mx:480,sy:1.25,c:BLU,a:.75,fr:.5,rg:1,pu:.1}),'z'],
[P(0,1),shot('big',{w:'BIGGER',Y:1640,mx:560,sy:1.3,c:YEL,a:W2,fr:9}),'g'],[P(0,2),shot('hard',{w:'HARDER',Y:420,mx:560,sy:1.3,c:RED,a:W3,fr:.4,rg:1}),'x'],
[s(1)-.05,shot('row',{rl:.12}),'g'],[P(1,1),shot('box',{rl:-.12}),'s'],[P(1,2),shot('cook',{w:['EAT','RIGHT'],Y:360,mx:440,sy:1.15,c:GRN,a:.12,fr:.5}),'y'],
[P(1,3),shot('same',{w:['THE','SAME?'],Y:1480,mx:440,sy:1.2,c:BLU,a:WS,fr:9}),'g'],
[s(2)-.08,shot('grav',{w:'GRAVITY',Y:520,mx:460,sy:1.6,c:YEL,a:WG,fr:.45,rg:1}),'z'],[P(2,1),shot('hap',{rl:.12}),'x'],
[M1,shot('m1',{rl:.2}),'x'],[M1+BM,shot('m2',{rl:-.2}),'s'],[M1+BM*2,shot('m3'),'z'],
[s(3)-.05,shot('why',{q:1,pu:.3,w:'WHY?',Y:1680,mx:560,sy:1.1,c:RED,a:.25,fr:9}),'g'],
[s(4)-.05,shot('sofa',{}),'g'],[P(4,1),shot('pizza',{}),'y'],[P(4,2),shot('tired',{w:'ENOUGH?',Y:1640,mx:480,sy:1.4,c:RED,a:WE,fr:9}),'g'],
[s(5)-.05,shot('like',{w:'LIKE',Y:560,mx:560,sy:1.4,c:BLU,a:.3,fr:.5}),'g'],[P(5,1),shot('want',{w:'WANT',Y:520,mx:560,sy:1.5,c:RED,a:WW,fr:.5,rg:1,pu:.12}),'z'],
[s(6)-.05,shot('bar',{pu:.2}),'x'],[P(6,1),shot('work',{rl:.12}),'z'],
[s(7)-.05,gb('g2',SC[8]),'z'],[P(7,1),gb('g3',ph('set','done',.12,{x0:450,x1:0,y:-150,z0:120,z1:320,rx:12,ry:-20,dr:16,rz:3,py:120})),'y'],[P(7,2),shot('go',{w:['GO','GET IT'],Y:400,mx:460,sy:1.25,c:YEL,a:.15,fr:.5,rg:1}),'z'],
[s(8)-.08,shot('face',{q:1,pu:.2}),'g'],[P(8,1),shot('more',{w:['WANT','MORE'],Y:420,mx:480,sy:1.25,c:RED,a:WM,fr:.6,rg:1,pu:.12}),'z'],[s(9),(t,D)=>END(t*1.02),'z']];
const TT={d0:P(1,3),d1:s(2)-.08+WG,q0:s(3)-.05,d2:P(5,1)+WW,fin:P(8,1)+WM,end:s(9),ph:s(8)-.08};
const WDS=[.75,P(0,1)+W2,P(0,2)+W3,P(1,2)+.12,P(1,3)+WS,s(3)+.2,P(4,2)+WE,s(5)+.25,P(7,2)+.15],PPS=[s(7)+.3,P(7,1)+.12];
const V=CAPS;
//PRE
const w0=(i,w,n=0)=>WT[i].filter(q=>q[0]==w)[n][1],W2=w0(0,'bigger')-P(0,1),W3=w0(0,'harder')-P(0,2),WS=w0(1,'same')-P(1,3),WG=w0(2,'gravity')-s(2)+.08,WE=w0(4,'enough')-P(4,2)-.1,WW=w0(5,"want")-P(5,1),WM=.3;
