/**
 * The caller's picture: a cut-out figure over an empty room, drawn in one
 * shader so he breathes, nods and leans with the voice, with a handheld
 * camera, a failing bulb, smoke and signal tearing. Without WebGL the two
 * pictures are simply stacked.
 */
export type Shot = 'back' | 'call' | 'close';
interface Look { lean?: number; off?: [number, number]; zoom?: number; dark?: number }

/** Where the neck, face and bulb sit in each picture, 0 to 1. */
const SHOTS: Record<Shot, { neck: [number, number]; head: [number, number]; lamp: [number, number]; zoom: number }> = {
  call: { neck: [0.5, 0.6], head: [0.5, 0.36], lamp: [0.535, 0.07], zoom: 1.05 },
  close: { neck: [0.52, 0.62], head: [0.52, 0.4], lamp: [0.92, 0.265], zoom: 1.04 },
  back: { neck: [0.49, 0.3], head: [0.49, 0.24], lamp: [0.49, 0.17], zoom: 1.02 },
};

const VERTEX = `attribute vec2 p;varying vec2 v;void main(){v=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}`;
const FRAGMENT = `
  precision highp float;varying vec2 v;uniform sampler2D B,F;uniform vec2 res,neck,head,lamp,shift,off;uniform float t,rot,nod,yaw,breath,zoom,lean,flick,tear,seed,dark,ar;
  float h1(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
  float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}
  float fb(vec2 p){return ns(p)*.5+ns(p*2.1+3.)*.27+ns(p*4.3+7.)*.15;}
  vec2 cover(vec2 u){float sr=res.x/res.y;vec2 c=u-.5;if(sr>ar)c.y*=ar/sr;else c.x*=sr/ar;return c;}
  vec4 fig(vec2 c){vec2 q=c/(1.+lean)+.5-shift*1.8/zoom;
  // shoulders lift with the breath
  q.y+=breath*smoothstep(neck.y-.06,neck.y+.22,q.y);q.x=.5+(q.x-.5)*(1.-breath*1.4*smoothstep(neck.y,neck.y+.3,q.y));
  float w=1.-smoothstep(neck.y-.16,neck.y+.05,q.y);
  vec2 d=q-neck;d.y/=ar;float s=sin(rot*w),k=cos(rot*w);d=mat2(k,-s,s,k)*d;d.y*=ar;q=neck+d;
  vec2 r=(q-head)/vec2(.26,.26);float b=max(0.,1.-dot(r,r));q-=vec2(yaw*(w*.35+b),nod*(w*.45+b));
  if(q.x<0.||q.x>1.||q.y<0.||q.y>1.){if(q.y>1.)q.y=.999;else return vec4(0.);}
  vec4 f=texture2D(F,q);return vec4(f.rgb*f.a,f.a);}
  vec3 scene(vec2 u){vec2 c=cover(u)/zoom+off;vec2 bq=c+.5-shift*.7;vec3 b=texture2D(B,clamp(bq,.002,.998)).rgb;
  float l=length((bq-lamp)*vec2(1.,1./ar));float sm=fb(vec2(bq.x*3.+t*.05,bq.y*4.+t*.16)+fb(bq*3.-t*.04));
  b*=flick*.92+.08;b+=vec3(1.,.55,.2)*(.030/(l*l*9.+.07))*(flick-.35)*.55;b+=vec3(.9,.6,.36)*max(0.,sm-.42)*.42*exp(-l*2.6)*flick;
  vec4 f=fig(c);vec3 o=b*(1.-f.a)+f.rgb*(.72+.42*flick);
  o+=vec3(.55,.4,.28)*max(0.,fb(vec2(c.x*2.-t*.07,c.y*2.+t*.05)+9.)-.5)*.16*flick;return o;}
  void main(){vec2 u=v;
  if(tear>0.){float y=floor(u.y*22.+seed*9.);float r=h1(vec2(y,floor(seed*60.)));if(r>.45)u.x+=(h1(vec2(y,seed))-.5)*.34*tear;if(h1(vec2(floor(u.y*7.),seed+2.))>.86)u=floor(u*vec2(26.,46.))/vec2(26.,46.);}
  float a=.0016+.012*tear;vec2 e=(u-.5)*(1.+dot(u-.5,u-.5)*.05)+.5;
  vec3 o=scene(e);if(tear>.0)o=vec3(scene(e+vec2(a,0.)).r,o.g,scene(e-vec2(a,0.)).b);
  o*=.965+.035*sin(gl_FragCoord.y*2.1);o+=(h1(u*res+fract(t)*91.)-.5)*(.085+.3*tear);
  vec2 g=u-.5;o*=1.-dot(g,g)*.75;o=pow(max(o,0.),vec3(1.04))*dark;gl_FragColor=vec4(o,1.);}`;

export function createPicture(host: HTMLElement, opts: { now: () => number; level: () => number; still: boolean }) {
  const { now, still } = opts;
  const look = { shot: 'back' as Shot, lean: 0, off: [0, 0] as [number, number], zoom: 1, dark: 1 };
  let tearUntil = 0, frame = 0;
  // Made here rather than in the markup, so a remount never meets a dead canvas.
  const cv = document.createElement('canvas');
  host.replaceChildren(cv);
  const gl = cv.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'low-power' });

  const flat = () => {
    host.style.background = `url(/call/${look.shot}-figure.webp) center/cover, url(/call/${look.shot}-room.jpg) center/cover`;
    host.style.filter = `brightness(${look.dark})`;
  };
  const textures: Partial<Record<Shot, { room?: WebGLTexture; figure?: WebGLTexture; ratio: number }>> = {};
  let bound = '';
  const load = (shot: Shot) => {
    if (!gl || textures[shot]) return;
    const slot: { room?: WebGLTexture; figure?: WebGLTexture; ratio: number } = { ratio: 1 };
    textures[shot] = slot;
    for (const part of ['room', 'figure'] as const) {
      const img = new Image();
      img.onload = () => {
        const tex = gl.createTexture();
        if (!tex) return;
        gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, tex);
        for (const wrap of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, wrap, gl.CLAMP_TO_EDGE);
        for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, filter, gl.LINEAR);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        slot[part] = tex;
        if (part === 'room') slot.ratio = img.width / img.height;
      };
      img.src = `/call/${shot}-${part}.${part === 'room' ? 'jpg' : 'webp'}`;
    }
  };

  if (gl) {
    const shader = (type: number, source: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, source); gl.compileShader(s);
      return s;
    };
    const program = gl.createProgram()!;
    gl.attachShader(program, shader(gl.VERTEX_SHADER, VERTEX)); gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FRAGMENT));
    gl.linkProgram(program); gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const corner = gl.getAttribLocation(program, 'p');
    gl.enableVertexAttribArray(corner); gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
    const places = new Map<string, WebGLUniformLocation | null>();
    const at = (name: string) => { if (!places.has(name)) places.set(name, gl.getUniformLocation(program, name)); return places.get(name) ?? null; };
    const set = (name: string, x: number, y?: number) => (y === undefined ? gl.uniform1f(at(name), x) : gl.uniform2f(at(name), x, y));
    gl.uniform1i(at('B'), 0); gl.uniform1i(at('F'), 1);

    // Each part of him is a spring: [where it is, speed, where it wants to be].
    const roll = [0, 0, 0], nod = [0, 0, 0], turn = [0, 0, 0], lean = [0, 0, 0];
    const spring = (s: number[], k: number, damp: number, dt: number) => { s[1] += ((s[2] - s[0]) * k - s[1] * damp) * dt; s[0] += s[1] * dt; };
    let last = 0, level = 0, lastMove = 0, bulb = 1, bulbTo = 1, nextFlicker = 0;
    const draw = () => {
      frame = requestAnimationFrame(draw);
      const ms = now(), tex = textures[look.shot];
      if (ms - last < 30 || !tex?.room || !tex.figure) return;
      const dt = Math.min(0.05, (ms - last) / 1000), t = still ? 1 : ms / 1000, shot = SHOTS[look.shot];
      last = ms;
      const w = Math.max(2, Math.floor(Math.min(620, cv.clientWidth * 1.5))), h = Math.max(2, Math.floor((w * cv.clientHeight) / Math.max(1, cv.clientWidth)));
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      gl.viewport(0, 0, w, h);

      const loud = opts.level(), before = level;
      level += (loud - level) * (loud > level ? 0.5 : 0.18);
      // Every stressed word moves him somewhere new, the way people move when they talk.
      if ((level > 0.3 && before <= 0.3 && ms - lastMove > 260) || ms - lastMove > 2600) {
        const size = loud > 0 ? 1 : 0.35;
        lastMove = ms;
        roll[2] = (Math.random() - 0.5) * 0.17 * size; turn[2] = (Math.random() - 0.5) * 0.085 * size; nod[2] = (Math.random() * 0.05 - 0.012) * size;
      }
      lean[2] = look.lean;
      spring(roll, 38, 8, dt); spring(turn, 34, 8, dt); spring(nod, 60, 9, dt); spring(lean, 9, 5, dt);
      if (ms > nextFlicker) {
        bulbTo = Math.random() < 0.2 ? 0.45 + Math.random() * 0.3 : 0.92 + Math.random() * 0.12;
        nextFlicker = ms + (bulbTo < 0.8 ? 50 + Math.random() * 90 : 180 + Math.random() * 900);
      }
      bulb += (bulbTo - bulb) * 0.55;

      if (bound !== look.shot) {
        bound = look.shot;
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex.room);
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tex.figure);
      }
      const move = still ? 0 : 1, far = look.shot === 'back' ? 0.45 : 1;
      set('res', w, h); set('ar', tex.ratio); set('neck', ...shot.neck); set('head', ...shot.head); set('lamp', ...shot.lamp); set('off', ...look.off);
      set('shift', (Math.sin(t * 0.83) * 0.5 + Math.sin(t * 2.1 + 1) * 0.28 + Math.sin(t * 5.3) * 0.07) * 0.011 * move, (Math.cos(t * 0.97) * 0.5 + Math.sin(t * 2.7) * 0.25 + Math.sin(t * 6.1) * 0.06) * 0.009 * move);
      set('t', t % 600); set('rot', roll[0] * move * far); set('yaw', turn[0] * move * far); set('nod', (nod[0] + level * 0.022) * move * far);
      set('breath', (0.01 * Math.sin(t * 1.55) + 0.004 * level) * move); set('zoom', shot.zoom * look.zoom * (1 + 0.012 * Math.sin(t * 0.4) * move));
      set('lean', lean[0] + level * 0.02 * move); set('flick', still ? 1 : bulb); set('tear', !still && ms < tearUntil ? 0.4 + Math.random() * 0.6 : 0);
      set('seed', Math.random()); set('dark', look.dark);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    load('back');
    frame = requestAnimationFrame(draw);
  } else { cv.remove(); flat(); }

  return {
    load,
    get shot() { return look.shot; },
    show(shot: Shot, o: Look = {}) {
      Object.assign(look, { shot, lean: o.lean ?? 0, off: o.off ?? [0, 0], zoom: o.zoom ?? 1, dark: o.dark ?? 1 });
      load(shot); if (!gl) flat();
    },
    lean(v: number) { look.lean = v; },
    dark(v: number) { look.dark = v; if (!gl) flat(); },
    tear(ms: number) { tearUntil = now() + ms; },
    stop() { cancelAnimationFrame(frame); gl?.getExtension('WEBGL_lose_context')?.loseContext(); cv.remove(); },
  };
}
export type CallPicture = ReturnType<typeof createPicture>;
