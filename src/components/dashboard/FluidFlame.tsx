'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * A live fire, drawn every frame by a WebGL fragment shader.
 *
 * How it works: a photo-real flame texture (/home/flame-real.webp) is sampled
 * through upward-flowing turbulence (layered noise scrolling up), barely at the
 * base and strongly at the tips, so the tongues sway, curl, split and stretch
 * on their own and never repeat. Two warped samples blend for reshaping detail;
 * two smaller mirrored copies burn behind, left and right, with their own
 * motion. A colour grade deepens thin parts to red-orange and keeps the core
 * white-gold; a slow irregular surge varies height and brightness; a warm glow
 * sits under it and hashed embers rise and fade.
 *
 * Cost: one quad, one small canvas, DPR capped at 2, paused off screen and in
 * background tabs. Reduced motion or no WebGL: the still flame picture.
 */

const VERT = `attribute vec2 p; void main(){ gl_Position = vec4(p,0.,1.); }`;

const FRAG = `
// High precision where the GPU has it: at mediump (many Android GPUs) the
// hash/noise maths and the running clock break down and the fire blows out.
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 r; uniform float t; uniform float k; uniform sampler2D tex;
// sin-free hash: stays stable on low-precision mobile GPUs
float h(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float v=0., a=.5; for(int i=0;i<4;i++){ v+=a*n(p); p=p*2.03+vec2(1.7,9.2); a*=.5; } return v; }
// the flame picture, fitted to the canvas (it is ~0.37 wide per 1 tall)
vec4 flame(vec2 uv){
  vec2 q = vec2((uv.x-.5)*(r.x/r.y)/.64 + .5, 1.-uv.y*1.1);
  if(q.x<0.||q.x>1.||q.y<0.||q.y>1.) return vec4(0.);
  vec4 c = texture2D(tex, q); return vec4(c.rgb*c.a, c.a); // premultiplied
}
void main(){
  vec2 uv = gl_FragCoord.xy / r;
  float hgt = clamp(uv.y, 0., 1.);
  float surge = 1. + .05*sin(t*1.3)*sin(t*.7+2.) + .03*sin(t*4.1);
  // upward-flowing turbulence: barely at the base, strong at the tips
  float amp = pow(hgt, 1.4);
  vec2 w1 = vec2(fbm(vec2(uv.x*5., uv.y*3.-t*1.6)), fbm(vec2(uv.x*5.+7., uv.y*3.-t*1.9))) - .5;
  vec2 w2 = vec2(fbm(vec2(uv.x*9.+3., uv.y*6.-t*2.8)), fbm(vec2(uv.x*9.-4., uv.y*6.-t*3.1))) - .5;
  vec2 d1 = vec2(w1.x*.09, w1.y*.07) * amp + vec2(w2.x*.03, w2.y*.03) * amp;
  vec2 d2 = vec2(w2.x*.10, w1.y*.06) * amp;
  vec2 base = vec2(uv.x, uv.y / surge);
  // sideways sway of the whole column, growing with height
  base.x += sin(t*.9 + uv.y*3.) * .015 * amp;
  vec4 a = flame(base + d1);
  vec4 b = flame(base + d2 + vec2(0., -.012));
  vec4 c = mix(a, b, .5 + .5*sin(t*1.7 + uv.y*6.));
  // two smaller, mirrored flames behind, left and right, each moving on its own
  vec4 L = flame(vec2((base.x-.5)*1.1+.5 + .17, base.y*1.2 + .01) + d2*1.4) * .8;
  vec4 R = flame(vec2(1. - ((base.x-.5)*1.1+.5 - .17), base.y*1.28 + .01) + vec2(-d1.x, d1.y)*1.4) * .75;
  vec4 back = L + R*(1.-L.a);
  c = c + back*(1.-c.a);
  // rounded, bulb-shaped base instead of a flat cut
  float dx = (uv.x-.5)*(r.x/r.y);
  c *= smoothstep(0., .13, uv.y - .02 - dx*dx*2.2); // egg-shaped: narrows to the base
  // flicker in brightness, hotter low down
  float fl = .92 + .16*fbm(vec2(uv.x*3., t*2.2)) + .1*(1.-hgt);
  float al = c.a;
  vec3 col = c.rgb * fl;
  // colour grade: hotter and whiter where dense, deep red-orange where thin
  float lum = dot(col / max(al, .001), vec3(.3,.55,.15));
  col *= mix(vec3(.95,.45,.18), vec3(1.08,1.02,.95), smoothstep(.4, .9, lum));
  // soft warm glow at the foot of the fire
  float g = exp(-pow(length(vec2((uv.x-.5)*1.6*(r.x/r.y), (uv.y-.22)*.8))*2.4, 2.)) * .55;
  col = col + vec3(1.,.42,.08)*g*(1.-al); al = max(al, g*.7);
  // embers
  // sparks: thrown up and outward from the fire, small bright streaks that fade
  for(int i=0;i<26;i++){
    float fi=float(i); float sp=.22+.22*h(vec2(fi,1.));
    float life=fract(t*sp + h(vec2(fi,2.)));
    float side=(h(vec2(fi,3.))-.5);
    vec2 e=vec2(.5 + side*.45 + side*life*.55 + .03*sin(t*3.+fi*2.), .2 + life*.85);
    vec2 dv=(uv-e)*vec2(r.x/r.y,1.);
    dv = vec2(dv.x - dv.y*side*.6, dv.y*.45); // stretched along the direction of travel
    float dd=length(dv);
    float s=smoothstep(.016,.0,dd)*(1.-life*.8)*(.75+.25*sin(t*19.+fi*1.7));
    col+=mix(vec3(1.,.45,.08),vec3(1.,.75,.3),h(vec2(fi,5.)))*s*1.5; al=max(al,s);
  }
  // Fade to nothing at the canvas edges. The glow reaches them faintly, and
  // once the flame is drawn smaller (days without training) the canvas edge
  // sits inside the tile and showed as a faint box and lines.
  float ef = smoothstep(0., .14, uv.x) * smoothstep(1., .86, uv.x) * smoothstep(0., .1, uv.y) * smoothstep(1., .9, uv.y);
  col *= ef; al *= ef;
  gl_FragColor = vec4(col*k, al*k);
}`;

export function FluidFlame({ size, className = '' }: { size: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    const cv = ref.current; if (!cv) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setFallback(true); return; }
    const gl = cv.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false });
    if (!gl) { setFallback(true); return; }
    const sh = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const pr = gl.createProgram()!;
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { setFallback(true); return; }
    gl.useProgram(pr);
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const tx = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tx);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    const img = new Image(); img.src = '/home/flame-real.webp';
    img.onload = () => { gl.bindTexture(gl.TEXTURE_2D, tx); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); };
    const uR = gl.getUniformLocation(pr, 'r'), uT = gl.getUniformLocation(pr, 't'), uK = gl.getUniformLocation(pr, 'k');
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    let raf = 0, visible = true; const t0 = performance.now();
    // Battery: the fire rests after a minute with no touch or scroll, and
    // picks up again on the next one.
    let lastTouch = performance.now();
    const wake = () => { lastTouch = performance.now(); start(); };
    ['pointerdown', 'scroll', 'keydown'].forEach((ev) => window.addEventListener(ev, wake, { passive: true }));
    const resize = () => {
      const d = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.round(cv.clientWidth * d), hh = Math.round(cv.clientHeight * d);
      if (cv.width !== w || cv.height !== hh) { cv.width = w; cv.height = hh; }
      gl.viewport(0, 0, cv.width, cv.height);
    };
    const frame = () => {
      raf = 0;
      if (!visible || document.hidden || performance.now() - lastTouch > 60_000) return;
      resize();
      gl.uniform2f(uR, cv.width, cv.height); // the clock wraps every 30 min so it stays precise on low-precision GPUs
      gl.uniform1f(uT, ((performance.now() - t0) / 1000) % 1800); gl.uniform1f(uK, 1);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      raf = requestAnimationFrame(frame);
    };
    const start = () => { if (!raf) raf = requestAnimationFrame(frame); };
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) start(); });
    io.observe(cv);
    const onVis = () => { if (!document.hidden) start(); };
    document.addEventListener('visibilitychange', onVis);
    cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); setFallback(true); });
    start();
    return () => { ['pointerdown', 'scroll', 'keydown'].forEach((ev) => window.removeEventListener(ev, wake)); if (raf) cancelAnimationFrame(raf); io.disconnect(); document.removeEventListener('visibilitychange', onVis); };
  }, []);

  const style = { transform: `translateX(-50%) scale(${size})`, transformOrigin: '50% 95%', transition: 'transform .6s ease' } as const;
  if (fallback) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src="/home/flame-real.webp" alt="" aria-hidden className={`absolute left-1/2 top-[6%] h-[94%] w-auto ${className}`} style={style} />;
  }
  return <canvas ref={ref} aria-hidden className={`absolute left-1/2 top-[-34%] h-[140%] w-[140%] ${className}`} style={style} />;
}
