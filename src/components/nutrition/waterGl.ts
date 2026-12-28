/**
 * Draws the water in the droplet: clear glass, water with a real surface that
 * tilts and ripples, light bent through it, and drops falling in. One small
 * WebGL picture, about the size of a thumbnail, so it costs the phone little.
 *
 * Units are the droplet drawing's own (see WaterDrop): x -30..130, y -26..154.
 */
const VERT = 'attribute vec2 p;varying vec2 v;void main(){v=p*.5+.5;gl_Position=vec4(p,0.,1.);}';

const FRAG = `
precision highp float;
varying vec2 v;
uniform float T,L,A,S,R,G,LT;   // time, level y, slosh, side tilt, seconds since the last splash, full glow, light theme
uniform vec3 C;                 // the theme's accent
uniform vec3 D;                 // y of up to three falling drops (-99 = none)
uniform float PX;               // drawing units per pixel

// Half width of the droplet at a height.
float wid(float y){
  if(y<=4.||y>=116.)return 0.;
  if(y>80.)return sqrt(max(0.,1296.-(y-80.)*(y-80.)));
  float a=0.,b=1.;
  for(int i=0;i<11;i++){float t=.5*(a+b),u=1.-t;float q=4.*u*u*u+84.*u*u*t+150.*u*t*t+80.*t*t*t;if(q<y)a=t;else b=t;}
  float t=.5*(a+b),u=1.-t;
  return 30.*u*u*t+108.*u*t*t+36.*t*t*t;
}
float hash(float n){return fract(sin(n*91.345)*47453.5453);}
// Dancing light, as on the floor of a pool.
float caustic(vec2 q,float t){
  vec2 p=mod(q*6.2832,6.2832)-250.,i=p;float c=1.;
  for(int n=0;n<4;n++){float k=t*(1.-3.5/float(n+1));
    i=p+vec2(cos(k-i.x)+sin(k+i.y),sin(k-i.y)+cos(k+i.x));
    c+=1./length(vec2(p.x/(sin(i.x+k)/.005),p.y/(cos(i.y+k)/.005)));}
  c=1.17-pow(c/4.,1.4);return clamp(pow(abs(c),8.),0.,1.);
}
// What stands around the glass: a soft window high on the left, a strip on the
// right, the theme's glow from the pool below.
vec3 room(vec3 d,float glow){
  vec3 c=mix(vec3(.02,.035,.05),vec3(.10,.15,.20),smoothstep(-.3,1.,d.y));
  float win=smoothstep(.17,.09,abs(d.x+.52))*smoothstep(.34,.2,abs(d.y-.44));
  float strip=smoothstep(.07,.02,abs(d.x-.74))*smoothstep(.6,.2,abs(d.y-.05));
  c+=vec3(.95,1.,1.05)*(win*1.25+strip*.55);
  c+=C*glow*smoothstep(-.35,-.95,d.y);
  return c;
}
void over(inout vec4 o,vec3 c,float a){a=clamp(a,0.,1.);o=vec4(c*a+o.rgb*(1.-a),a+o.a*(1.-a));}
void add(inout vec4 o,vec3 c){o.rgb+=c;o.a=clamp(max(o.a,max(o.r,max(o.g,o.b))),0.,1.);}

void main(){
  vec2 q=vec2(-30.+160.*v.x,-26.+180.*(1.-v.y));
  float X=q.x-50.,y=q.y;
  vec4 o=vec4(0.);
  float w=wid(y),dw=(wid(y+.6)-wid(y-.6))/1.2;
  float edge=(w-abs(X))/sqrt(1.+dw*dw);
  float in_=smoothstep(-.6*PX,.6*PX,edge)*step(4.,y)*step(y,116.);
  if(in_>0.){
    float z=sqrt(max(0.,w*w-X*X));
    vec3 n=normalize(vec3(X,w*dw,z)+vec3(0.,0.,.001));
    float rim=pow(1.-clamp(n.z,0.,1.),3.);
    vec3 refl=reflect(vec3(0.,0.,-1.),n);

    // ── The water's surface: an ellipse seen from a little above ──
    float wl=wid(clamp(L,4.5,115.5));
    float rr=clamp(X/max(wl,1.),-1.,1.);
    float ring=exp(-R*1.5)*step(0.,R);
    float swell=A*(sin(X*.13+T*4.2)*1.5+sin(X*.071-T*2.7)*1.3)+S*X*.1+sin(X*.11+T*1.5)*.35;
    float half_=.2*sqrt(max(0.,wl*wl-X*X));
    float rip=ring*2.2*cos(abs(X)*.42-R*13.)*exp(-abs(X)*.03);
    float yf=L+half_+swell+rip*.7,yb=L-half_+swell*.6;
    float wet=step(L,115.);
    float body=smoothstep(yf-.6*PX,yf+.6*PX,y)*wet;
    float top=smoothstep(yb-.6*PX,yb+.6*PX,y)*(1.-body)*wet*step(abs(X),wl+1.);

    // ── Empty glass: almost nothing, only its edge and what it mirrors ──
    over(o,mix(vec3(.55,.68,.78),vec3(.35,.5,.62),LT),.05+rim*.34);

    if(top>0.){
      vec2 s=vec2(X,(y-L-swell*.8)/.2);float d=length(s);
      float h=ring*sin(d*.5-R*14.)*exp(-d*.035)+A*.4*sin(s.x*.2+T*3.)+.12*sin(s.x*.17+s.y*.1+T*1.3);
      vec3 sn=normalize(vec3(h*.55*s.x/max(d,2.)+.05*sin(s.x*.2+T),1.,h*.4));
      vec3 sr=reflect(normalize(vec3(rr*.25,-.35,-1.)),sn);
      float f=.22+.6*pow(clamp(1.-abs(s.y)/max(wl,1.),0.,1.),2.)*.5;
      vec3 c=mix(vec3(.10,.36,.52),vec3(.62,.86,.98),clamp(f+h*.55,0.,1.));
      c+=vec3(.9,1.,1.)*pow(clamp(sr.y*.5+.5+h*.4,0.,1.),14.)*.35;
      c+=C*.16*smoothstep(-.2,1.,rr);
      over(o,c,top*.8);
    }
    if(body>0.){
      // Looking through: a full round lens, so the room arrives upside down.
      vec3 r=refract(vec3(0.,0.,-1.),n,.752);
      vec3 ex=normalize(vec3(-n.x*1.05,-n.y*1.05,.0)+r*.75);
      float depth=z/36.,down=clamp((y-L)/max(116.-L,8.),0.,1.);
      vec3 clear=mix(vec3(.20,.56,.74),vec3(.02,.17,.33),smoothstep(0.,1.,depth*.55+down*.35));
      vec3 c=clear*.62+room(ex,.12)*vec3(.55,.82,.95)*.55;
      // Light gathers low on the side away from the window.
      vec2 g=(vec2(X,y)-vec2(9.,103.))/vec2(20.,9.);
      float pool=exp(-dot(g,g));
      vec2 cq=vec2(X,y)*.021/(.62+.5*depth)+vec2(T*.012,-T*.008);
      float ca=caustic(cq,T*.55+3.);
      c+=vec3(.75,.97,1.)*ca*(.22+.95*pool+.25*(1.-down));
      c+=mix(vec3(.7,.95,1.),C,.42)*pool*.62;
      // The dark band just inside a glass of water, then the bright edge.
      float band=smoothstep(.62,.93,1.-n.z)*(1.-smoothstep(.93,1.,1.-n.z));
      c*=1.-.62*band;
      c+=mix(vec3(.8,.95,1.),C,.55)*pow(1.-n.z,7.)*.85;
      // Shade from the surface above.
      c*=1.-.28*exp(-(y-yf)*.16);
      // Bubbles carried down by the splash, floating up again.
      for(int k=0;k<9;k++){float fk=float(k),h1=hash(fk+1.),h2=hash(fk+7.3),h3=hash(fk+3.7);
        float life=R/(1.1+h2*1.4);if(R<0.||life>1.)continue;
        float dive=(14.+26.*h3)*min(1.,sin(min(life*2.2,1.)*1.5708));
        vec2 bp=vec2((h1-.5)*wl*1.1+sin(T*3.+fk)*1.2,mix(min(L+dive+6.,111.),L+3.,smoothstep(.4,1.,life)));
        float rad=.7+1.5*h2,dd=length(vec2(X,y)-bp);
        float sh=smoothstep(rad+.6*PX,rad-.6*PX,dd);
        c=mix(c,c*.8+vec3(.18,.26,.3),sh*.55);
        c+=vec3(1.)*smoothstep(.55,.1,length(vec2(X,y)-bp+rad*.4)/rad)*.75*sh+vec3(.6,.8,.9)*sh*smoothstep(rad*.55,rad,dd)*.4;
      }
      c=mix(c,c*.72+vec3(.30,.66,.88)*.56,LT);
      over(o,c,body*mix(.94,.86,LT));
      // The bright line where water meets glass.
      add(o,vec3(.8,.97,1.)*smoothstep(1.5,0.,abs(y-yf))*(.5+.35*rr*rr)*wet*(1.-LT*.5));
    }
    if(wet>0.)add(o,vec3(.6,.85,.95)*smoothstep(.9,0.,abs(y-yb))*.32*step(abs(X),wl)*(1.-LT));

    // ── The glass in front of everything ──
    vec3 m=room(refl,1.25);
    float fr=.05+.95*pow(1.-n.z,4.);
    add(o,m*fr*mix(.75,.35,LT));
    // Window light on the shoulder, crisp, with the bar of its frame.
    float gy=(y-74.)/30.;float gx=X/max(w,1.)+.62+gy*gy*.06;
    float win=smoothstep(.13,.085,abs(gx))*smoothstep(1.,.86,abs(gy))*(1.-.75*smoothstep(.05,.02,abs(gy-.12)));
    add(o,vec3(1.)*win*mix(.34,.55,LT)*(.5+.5*smoothstep(1.,-1.,gy)));
    vec2 k2=(vec2(X,y)-vec2(17.,99.))*mat2(.72,.69,-.69,.72)/vec2(7.,2.2);
    add(o,vec3(.9,1.,1.)*exp(-dot(k2,k2)*1.6)*.42);
    float line=smoothstep(1.7,.2,edge);
    vec3 lc=mix(mix(vec3(.86,.95,1.),C*1.1,smoothstep(.1,.95,.5+.5*n.x*.6+(y-60.)*.008)),vec3(.3,.46,.58),LT*.65);
    over(o,lc,line*.8);
    add(o,mix(C,vec3(.7,.95,1.),.35)*G*(line*.6+rim*.45));
    o*=in_;
  }

  // ── Falling drops: small clear lenses of the same water ──
  for(int i=0;i<3;i++){
    float cy=i==0?D.x:i==1?D.y:D.z;if(cy<-90.)continue;
    vec2 p=vec2(X,y-cy);float rad=5.6;if(p.y>rad||p.y<-12.5)continue;
    float s=p.y<0.?1.-smoothstep(0.,-13.,p.y):1.;
    float ww=p.y<0.?rad*pow(s,.8)*(1.-.12*s):sqrt(max(0.,rad*rad-p.y*p.y));
    if(p.y<-12.)ww=0.;
    float a=smoothstep(-.6*PX,.8*PX,ww-abs(p.x));if(a<=0.)continue;
    float nx=p.x/max(ww,.5),ny=p.y/rad;
    vec3 c=mix(vec3(.12,.42,.60),vec3(.72,.94,1.),smoothstep(-.4,1.,ny)*.8);
    c*=1.-.45*smoothstep(.45,.85,abs(nx))*(1.-smoothstep(.85,1.,abs(nx)));
    c+=vec3(1.)*exp(-dot(vec2(nx+.38,ny+.25),vec2(nx+.38,ny+.25))*16.)+C*.35*smoothstep(.2,1.,ny);
    over(o,c,a*.95);
  }
  // ── Splash: beads thrown up from where it landed ──
  if(R>=0.&&R<.75&&in_>0.){
    for(int k=0;k<7;k++){float fk=float(k),h=hash(fk+11.),g=hash(fk+5.);
      float vx=(h-.5)*46.,vy=-(34.+38.*g);
      vec2 p=vec2(X-vx*R,y-(L+vy*R+120.*R*R));if(L+vy*R+120.*R*R>L+3.)continue;
      float rad=(.9+1.1*g)*(1.-R*.7),d=length(p);
      over(o,mix(vec3(.45,.8,.95),vec3(1.),smoothstep(rad,0.,length(p+rad*.35))),smoothstep(rad+.6*PX,rad-.6*PX,d)*in_);
    }
  }
  gl_FragColor=vec4(min(o.rgb,vec3(o.a)),o.a);
}`;

export interface WaterFrame {
  time: number; level: number; slosh: number; tilt: number;
  /** Seconds since the last drop landed, or -1. */
  since: number;
  glow: number; light: boolean; accent: [number, number, number]; drops: number[];
}

/** Null when the phone cannot do WebGL; the caller then keeps the plain drawing. */
export function createWater(canvas: HTMLCanvasElement): { draw: (f: WaterFrame) => void; dispose: () => void } | null {
  const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false });
  if (!gl) return null;
  const make = (type: number, src: string) => {
    const sh = gl.createShader(type)!;
    gl.shaderSource(sh, src); gl.compileShader(sh);
    return gl.getShaderParameter(sh, gl.COMPILE_STATUS) ? sh : null;
  };
  const vs = make(gl.VERTEX_SHADER, VERT), fs = make(gl.FRAGMENT_SHADER, FRAG);
  const prog = gl.createProgram();
  if (!vs || !fs || !prog) return null;
  gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(prog, 'p');
  gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  const u = Object.fromEntries(['T', 'L', 'A', 'S', 'R', 'G', 'LT', 'C', 'D', 'PX'].map((n) => [n, gl.getUniformLocation(prog, n)]));
  return {
    draw(f) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform1f(u.T, f.time); gl.uniform1f(u.L, f.level); gl.uniform1f(u.A, f.slosh); gl.uniform1f(u.S, f.tilt);
      gl.uniform1f(u.R, f.since); gl.uniform1f(u.G, f.glow); gl.uniform1f(u.LT, f.light ? 1 : 0);
      gl.uniform3f(u.C, ...f.accent);
      gl.uniform3f(u.D, f.drops[0] ?? -99, f.drops[1] ?? -99, f.drops[2] ?? -99);
      gl.uniform1f(u.PX, 160 / canvas.width);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    // Phones allow only a few live WebGL pictures at once, so hand this one back.
    dispose() { gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}
