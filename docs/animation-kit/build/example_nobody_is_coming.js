const Q=[[0,shot('sleep',{w:'NOBODY',Y:560,mx:420,sy:1.7,c:BLU,a:.95,fr:.5,rg:1,pu:.1}),'z'],
[s(1)-.05,shot('door',{q:1,pu:.3}),'g'],[s(2)-.05,shot('night',{w:'ALONE',Y:560,mx:460,sy:1.6,c:BLU,a:.9,fr:.4}),'g'],
[s(3)-.12,shot('good',{w:'GOOD',Y:470,mx:560,sy:1.35,c:GRN,a:GA,fr:.45,rg:1}),'z'],
[M1,shot('m1',{rl:.2}),'x'],[M1+BM,shot('m2',{rl:-.2}),'s'],[M1+BM*2,shot('m3'),'z'],
[s(4)-.05,shot('stop',{w:["CAN'T",'STOP'],Y:420,mx:480,sy:1.2,c:RED,a:1.05,fr:.5,rg:1,pu:.12}),'g'],
[P(5,0),shot('get',{w:['GET UP'],Y:1600,mx:480,sy:1.5,c:YEL,fr:9,rl:.12}),'x'],[P(5,1),shot('show',{w:'SHOW UP',Y:640,mx:420,sy:1.9,c:BLU,fr:.35,rl:-.12}),'y'],[P(5,2),shot('again',{w:'AGAIN',Y:520,mx:520,sy:1.5,c:RED,fr:.35,rg:1}),'s'],
[P(6,0),gb('g2',SC[8]),'z'],[P(6,1),gb('g3',ph('set','done',.12,{x0:450,x1:0,y:-150,z0:120,z1:320,rx:12,ry:-20,dr:16,rz:3,py:120})),'y'],[P(6,2),shot('exc',{w:['NO','EXCUSES'],Y:430,mx:480,sy:1.35,c:RED,a:EA,fr:.95,rg:1}),'z'],
[M2,shot('n1',{rl:-.2}),'x'],[M2+BM,shot('n2',{rl:.2}),'s'],[M2+BM*2,shot('n3'),'y'],
[s(7)-.1,shot('you',{w:'YOU',Y:1720,mx:560,sy:1.0,c:RED,a:YU,rg:1,pu:.12,q:1}),'z'],[s(8),(t,D)=>END(t*1.02),'z']];
const TT={d0:s(2)-.05,d1:s(3)-.12+GA,q0:s(4)-.05,d2:P(6,2)+EA,fin:s(7)-.1+YU,end:s(8),ph:s(7)-.1};
const WDS=[.95,s(2)+.85,s(4)+1.0,P(5,0),P(5,1),P(5,2)],PPS=[P(6,0)+.35,P(6,1)+.12];
const V=[[L[0][0],L[0][1],'Nobody is coming to wake you up'],[L[1][0],L[1][1],'Nobody is coming to drag you to the gym'],[L[2][0],L[2][1],'Nobody is coming to save you'],[L[4][0],L[4][1],"That means nobody can stop you either"],[P(6,0)+.05,P(6,1)-.03,'16 programs'],[P(6,1)+.05,P(6,2)-.03,'Every set logged'],[L[7][0],L[7][0]+YU-.05,'The only one coming is...'],[L[8][0],L[8][1]+3,'Join us']];
//PRE
const GA=.14,EA=.12,YU=Math.max(.5,L[7][1]-L[7][0]-.35);
