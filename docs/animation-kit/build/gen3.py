import json,re,sys,os,glob,cfg
R=sys.argv[1];s=open('../pr/hPA.html').read();D=f'h/Q{R}';L=json.load(open(f'L{R}.json'))
KN={k:len(glob.glob(f'f/{R}{k}/*.jpg')) for k in cfg.S[R]};MK=[k for k in cfg.S[R] if cfg.S[R][k][7]]
def r(a,b,n=1):
    global s
    assert a in s,a[:80];s=s.replace(a,b)
s=re.sub(r'const KN=\{.*?\};const L=\[\[.*?\]\]\];',lambda m:'const KN='+json.dumps(KN)+',MK='+json.dumps(MK)+';const L='+json.dumps(L)+';',s,flags=re.S)
s=re.sub(r"for\(const k in KN\)for\(let i=1.*?\n",lambda m:"for(const k of ['g1','g2','g3'])ld(k,`../wh/bg/"+R+"${k}.jpg`);\n",s)
# neutral look: no orange glow, original cartoon gym behind the phones
r("0 0 90px rgba(255,140,20,.45),0 0 260px rgba(255,120,10,.22)","0 0 70px rgba(255,255,255,.35),0 40px 120px #000");r("0 0 0 3px #6b5a3c","0 0 0 3px #cfd6de")
r("border:3px solid #ffb02e;box-shadow:0 0 50px rgba(255,150,20,.8)","border:4px solid #fff;box-shadow:0 0 45px rgba(255,255,255,.75)")
r("const C4=['#ff5a1f','#ffd9a0','#ff8f1f','#ffc93c']","const C4=['#ff3b2f','#ffffff','#38b6ff','#ffd60a']")
r("i%3?'#ff9a2a':'#ffd98a'","(sparks.f?(i%3?'#ff9a2a':'#ffd98a'):(i%3?'#ffffff':'#cfe9ff'))")
s=re.sub(r"const grid=\(col,t\)=>\{.*?\n",lambda m:"let GB='g1';const grid=(col,t)=>{g.fillStyle='#000';g.fillRect(0,0,W,H);cover(g,I[GB],0,0,W,H,1.12+.05*Math.sin(t*.6),Math.sin(t*.8)*20,0);g.fillStyle='rgba(6,9,14,.38)';g.fillRect(0,0,W,H)};\n",s)
r('p(t,5.35,5.8)','p(t,4.65,4.95)');r("const END=SC[17]","const END=(t,D)=>{sparks.f=1;SC[17](t,D);sparks.f=0}")
a=s.index("const shot=(n,o={})");b=s.index("const burst=")
SHOT=r'''
const BT0=BT;let DR=[],NOW=0;const FR={};
const lines=(w)=>Array.isArray(w)?w:[w];
// big flat comic word: white face, black ink edge, solid coloured block shadow
const bw=(c,W3,Y,o={})=>{const Ls=lines(W3),k=o.k||1;c.save();c.translate(540,Y);c.rotate(o.rot??-.05);c.scale(k,k);let y=0;Ls.forEach((w,i)=>{c.save();c.font='italic 800 300px Kn';const q=300*(o.wd||1010)/c.measureText(w).width,z=Math.min(o.mx||620,q),sy=o.sy||1.22;y+=i?z*.74*sy+34:0;c.translate(0,y);c.scale(1,sy);c.font=`italic 800 ${z}px Kn`;c.textAlign='center';c.lineJoin='round';
 for(let j=16;j>0;j-=2){c.fillStyle=c.strokeStyle='#050507';c.lineWidth=20;c.strokeText(w,j,j)}for(let j=14;j>0;j--){c.fillStyle=o.c||'#ff2d2d';c.fillText(w,j,j)}
 c.lineWidth=16;c.strokeStyle='#050507';c.strokeText(w,0,0);c.fillStyle='#fff';c.shadowColor=o.c||'#ff2d2d';c.shadowBlur=o.gl??30;c.fillText(w,0,0);c.restore()});c.restore()};
const slamK=(t)=>mx(1.9,1,eo(p(t,0,.17)))*(1+.02*Math.sin(Math.min(1,t/.35)*9)*Math.exp(-t*6)*3+.035*t);
// word breaks into shards
const smash=(w,Y,t,o)=>{const O=smash.c||(smash.c=Object.assign(document.createElement('canvas'),{width:W,height:H}));if(smash.w!=w){smash.w=w;const c=O.getContext('2d');c.clearRect(0,0,W,H);bw(c,w,Y,o)}const nx=9,ny=9,y0=Y-620,h=820;
 const pt=(i,j)=>[i/nx*W+(i&&i<nx?(hs(i,j)-.5)*70:0),y0+j/ny*h+(hs(j,i+9)-.5)*60];for(let i=0;i<nx;i++)for(let j=0;j<ny;j++)for(let q=0;q<2;q++){const T3=q?[pt(i,j),pt(i+1,j),pt(i+1,j+1)]:[pt(i,j),pt(i+1,j+1),pt(i,j+1)],cx=(T3[0][0]+T3[1][0]+T3[2][0])/3,cy=(T3[0][1]+T3[1][1]+T3[2][1])/3,e=1-Math.pow(1-Math.min(1,t/.5),2),a=Math.atan2(cy-Y+200,cx-540),v=(300+hs(i*9+j,q)*900)*e;
 g.save();g.translate(cx+Math.cos(a)*v,cy+Math.sin(a)*v+900*t*t);g.rotate((hs(i,j+q*7)-.5)*9*t);g.translate(-cx,-cy);g.beginPath();T3.forEach((u,m)=>m?g.lineTo(...u):g.moveTo(...u));g.closePath();g.clip();g.drawImage(O,0,0);g.restore()}};
const ring2=(t,Y=800)=>{if(t<0||t>.6)return;const k=eo(t/.6);x.save();x.globalAlpha=(1-t/.6)*.9;x.strokeStyle='#fff';for(const [r,w] of[[1300,26],[950,9]]){x.lineWidth=w*(1-k*.6);x.beginPath();x.arc(540,Y,r*k,0,7);x.stroke()}x.restore()};
const kick=()=>{let z=0;for(const [a,b] of DR)if(NOW>=a&&NOW<b){const u=((NOW-a)%BT)/BT;z=.045*Math.exp(-u*7)+.16*Math.exp(-(NOW-a)*7)}return z};
const shot=(n,o={})=>Object.assign((t,D)=>{const N=KN[n],f=Math.min(N-1,Math.floor((t*(o.v||1)+(o.o||0))*12)),im=I['k_'+n+f],cu=I['m_'+n+f];
 let z=1.03+.17*Math.pow(1-p(t,0,.28),3)+(o.pu??.07)*t/Math.max(1,D)+kick(),sh=Math.pow(1-p(t,0,.3),2)*26,ro=0,ox=0,oy=0;if(o.zt!=null&&t>o.zt){const k=Math.pow(p(t,o.zt,D),2.4);z*=1+k*5;ox=(540-(o.zx||800))*z*Math.min(1,k*3);oy=(960-(o.zy||560))*z*Math.min(1,k*3)}if(o.rl)ro=o.rl*Math.pow(1-p(t,0,.34),3);z+=Math.abs(ro)*.9;
 const put=(m)=>{g.save();g.translate(540,960);g.rotate(ro);g.translate(-540,-960);if(o.m){g.translate(W,0);g.scale(-1,1)}cover(g,m,0,0,W,H,z,Math.sin(t*90)*sh+ox,Math.cos(t*77)*sh+oy);g.restore()};put(im);
 if(o.w){const ta=t-(o.a||0),tb=o.br;if(ta>=0){g.fillStyle=`rgba(0,0,0,${.05*p(ta,0,.15)})`;g.fillRect(0,0,W,H);if(tb!=null&&t>=tb)smash(o.w,o.Y,t-tb,{...o,k:1.03});else{g.save();g.globalAlpha=p(ta,0,.05);let jx=0;if(tb!=null&&t>tb-.35)jx=(hs(Math.floor(t*30))-.5)*26*p(t,tb-.35,tb);g.translate(jx,0);bw(g,o.w,o.Y,{...o,k:slamK(ta)*(o.fr&&ta>=o.fr?1-.05*Math.min(1,(ta-o.fr)/.12):1)});g.restore()}}const F1=o.fr&&ta>=0&&ta<o.fr&&!(tb!=null&&t>=tb);if(cu&&!F1)put(cu)}
 const v=g.createLinearGradient(0,1150,0,1750);v.addColorStop(0,'transparent');v.addColorStop(1,'rgba(0,0,0,.36)');g.fillStyle=v;if(!(o.Y>1300))g.fillRect(0,1150,W,770);
 const a=1-p(t,.02,.34);if(a>0&&!o.q){x.save();x.translate(540,800);x.globalAlpha=a*.7;x.strokeStyle='#fff';for(let i=0;i<46;i++){const u=hs(i,5)*6.283,r0=620+hs(i,6)*260+t*900;x.lineWidth=2+hs(i,8)*7;x.beginPath();x.moveTo(Math.cos(u)*r0,Math.sin(u)*r0);x.lineTo(Math.cos(u)*(r0+500),Math.sin(u)*(r0+500));x.stroke()}x.restore()}
 if(o.rg)ring2(t-(o.a||0));if(o.br!=null)ring2(t-o.br,o.Y-200);if(!o.q)sparks(t+f*.01,24,.6);if(o.pop)popin(PO[o.pop],t,o.pa||.25,0,o.py||230,330,-6)},{n,KN:1,ns:o.ns});
const duo=(A,B,ta)=>Object.assign((t,D)=>{const F=(n,o)=>I['k_'+n+Math.min(KN[n]-1,Math.floor((t+o)*12))],k=eo(p(t,ta,ta+.3)),e=mx(1200,560,k);cover(g,F(A,.0),0,0,W,H,1.04+.03*t,mx(0,-120,k),0);g.save();g.beginPath();g.moveTo(e+90,0);g.lineTo(W+200,0);g.lineTo(W+200,H);g.lineTo(e-90,H);g.closePath();g.clip();cover(g,F(B,.2),0,0,W,H,1.1+.04*t,mx(700,190,k),0);g.restore();g.strokeStyle='#050507';g.lineWidth=34;g.beginPath();g.moveTo(e+90,-10);g.lineTo(e-90,H+10);g.stroke();g.strokeStyle='#fff';g.lineWidth=14;g.stroke();if(t>ta)ring2(t-ta)},{n:A,KN:1,ns:[A,B]});
'''
s=s[:a]+SHOT+s[b:]
r("const END=(","const END0=0,END=(") if False else None
G=r'''const BM=BT*1.5,HM=%s,HD=%s,M1=L[HM[0]][1]+.1+HD[0],M2=e(HM[1])+.1+HD[1],home={x0:-500,x1:0,y:70,z0:60,z1:260,rx:8,ry:24,dr:-14,rz:-3,py:-90},trn={x0:500,x1:0,y:-20,z0:60,z1:240,rx:10,ry:-26,dr:14,rz:4,py:-60};
const gb=(k,f)=>(t,D)=>{GB=k;f(t,D)};
const RED='#ff2d2d',BLU='#1fa2ff',YEL='#ffc400',GRN='#19c37d';
'''%(json.dumps(cfg.HIT[R]),json.dumps(list(cfg.HOLD[R].values())))
QQ,PRE=open(f'q{R}.js').read().split('//PRE');G+=PRE
if R=='K':G+='const YA=Math.max(.3,L[3][1]-L[3][0]-.33);\n'
a=s.index('const BM=BT*1.5,HM=');b=s.index('window.DUR=');E='s(%d)'%(len(L)-1)
i=QQ.index('const V=');s=s[:a]+G+QQ[:i]+f"const CUT=[...Q.map(q=>q[0]),{E}+4.9];DR=[[TT.d1,TT.q0],[TT.d2,TT.ph]];window.TL={{...TT,cut:Q.map(q=>[q[0],q[2]]),M1,M2,names:Q.map(q=>q[1].n||''),D:CUT[Q.length],words:WDS,pops:PPS}};\n"+s[b:]
b=s.index("const V=[");c=s.index("window.CAP=");s=s[:b]+QQ[i:]+s[c:]
# lazy frame loading keeps memory small
r("window.render=t=>{","const need=async(i)=>{const q=Q[i][1],ns=q.ns||(q.n?[q.n]:[]);if(need.k==i)return;need.k=i;for(const k in I)if(/^[km]_/.test(k))delete I[k];const j=[];for(const n of ns)for(let f=0;f<KN[n];f++){const z=String(f).padStart(3,'0');for(const [a,u] of[['k_',`../wh/c/"+R+"${n}/${z}.jpg`],...(MK.includes(n)?[['m_',`../wh/cut/"+R+"${n}/${z}.webp`]]:[])]){const m=new Image();m.src=u;I[a+n+f]=m;j.push(m.decode().catch(async()=>{console.log('miss',u);const m2=new Image();m2.src=u.replace(z,'000');await m2.decode().then(()=>I[a+n+f]=m2).catch(()=>{if(a=='k_')I[a+n+f]=I.g1;else delete I[a+n+f]})}))}}await Promise.all(j)};window.render=async t=>{NOW=t;{let i=0;while(i<Q.length-1&&t>=CUT[i+1])i++;await need(i)}")
r("for(const q of SL)if(t>=q[0]&&t<q[1])word(t-q[0],q[2],W1);","")
r("if(m=='g')gl=Math.max(gl,a)}","if(m=='g')gl=Math.max(gl,a);if(m=='s'){bx=Math.max(bx,120*a);for(let q=0;q<4;q++){const X=mx(-500,1700,p(d,-.08,.16))-q*230;x.save();x.globalAlpha=.95;x.fillStyle='#fff';x.beginPath();x.moveTo(X+260,-10);x.lineTo(X+260+70/(q*.6+1),-10);x.lineTo(X-260+70/(q*.6+1),1930);x.lineTo(X-260,1930);x.fill();x.restore()}}}for(const d of[TT.d1,TT.d2]){const u=t-d;if(u>=0&&u<.25)fl=Math.max(fl,.5*Math.pow(1-u/.25,2)),ca+=22*Math.pow(1-u/.25,2)}")
P='../pr/';open(P+f'w{R}.html','w').write(s)
c=open(P+'hPAshot.cjs').read().replace('hPA.html',f'w{R}.html').replace('h/PA/',D+'/');open(P+f'w{R}shot.cjs','w').write(c)
c=open(P+'hPApost.py').read().replace('h/PA/',D+'/').replace("VIG=np.clip(1.06-.34*r2**1.1,.25,1)","VIG=np.clip(1.06-.09*r2**1.1,.8,1)")
for a,b in (("(1-.07*(","(1-0*("),(",.7)*8 for",",.7)*1.5 for"),("k=.14 if q['lb'] else 1","k=.14 if q['lb'] else .35"),("max(0,q['ca']-1.6) if q['lb'] else q['ca']","max(0,q['ca']-1.6)")):
    assert a in c,a
    c=c.replace(a,b)
open(P+f'w{R}post.py','w').write(c)
