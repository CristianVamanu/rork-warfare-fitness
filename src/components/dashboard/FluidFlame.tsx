'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * A live fire, drawn every frame by a WebGL fragment shader.
 *
 * How it works: a flame-shaped falloff (wide, hot base narrowing to tips) is
 * eroded by layered noise that scrolls upward and swirls sideways, so the
 * tongues split, curl and reform on their own and never repeat. The noise
 * value then maps through a fire colour ramp (white-hot core, gold, orange,
 * deep red edges, transparent tips). Embers are hashed particles rising and
 * fading; a slow, irregular "surge" term varies height and brightness.
 *
 * Cost: one quad, one small canvas (the streak tile), DPR capped at 2. It
 * pauses when off screen or when the tab is hidden. Reduced motion, or no
 * WebGL, falls back to the still flame picture.
 */

const VERT = `attribute vec2 p; void main(){ gl_Position = vec4(p,0.,1.); }`;

const FRAG = `
precision mediump float;
uniform vec2 r; uniform float t; uniform float k;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float v=0., a=.5; mat2 m=mat2(1.6,1.2,-1.2,1.6);
  for(int i=0;i<5;i++){ v+=a*n(p); p=m*p; a*=.5; } return v; }
void main(){
  vec2 uv = gl_FragCoord.xy / r;          // 0..1, y up
  vec2 q = vec2((uv.x-.5)*r.x/r.y, uv.y); // aspect-correct, centred
  // slow irregular surge: height and brightness breathe without a fixed rhythm
  float surge = .9 + .1*sin(t*.9) * sin(t*1.7+1.3) + .06*sin(t*3.1);
  // domain warp: swirl sideways, flow upward
  vec2 w = vec2(fbm(q*2.2 + vec2(0., -t*1.1)), fbm(q*2.2 + vec2(5.2, -t*1.3)));
  q.x += (w.x-.5) * .28 * uv.y;
  float base = fbm(vec2(q.x*3.4, q.y*2.6 - t*2.4) + w*1.8);
  float fine = fbm(vec2(q.x*7., q.y*5. - t*3.6));
  // flame envelope: rounded base, tapering into licking tongues
  float y = uv.y / surge;
  float wdt = mix(.46, .02, pow(clamp(y,0.,1.), 1.05));
  float edge = abs(q.x) / wdt;
  float bowl = smoothstep(0., .1, uv.y - .04 - q.x*q.x*1.1); // rounded bowl at the base
  float f = (1. - edge) * (1. - y*.85) * bowl;
  f += (base - .52) * (.55 + y*1.1) + (fine - .5) * .25;
  f = clamp(f * 1.35, 0., 1.) * bowl;
  float core = smoothstep(.55, .95, f) * (1. - smoothstep(.05, .5, uv.y)) * (1. - smoothstep(.0, .2, abs(q.x)));
  // fire ramp: deep red edge, orange, gold, white-hot only at the core
  vec3 c = mix(vec3(.55,.06,.01), vec3(1.,.36,.03), smoothstep(.02,.3,f));
  c = mix(c, vec3(1.,.62,.1), smoothstep(.35,.7,f));
  c = mix(c, vec3(1.,.82,.35), smoothstep(.7,.95,f));
  c = mix(c, vec3(1.,.97,.85), core);
  float a = smoothstep(.0,.28,f) * (1. - smoothstep(.85, 1.05, y)) * (1. - smoothstep(.95, 1.25, edge));
  c *= .85 + .3*base;
  // warm glow under and around the flame
  float g = exp(-pow(length(vec2((uv.x-.5)*1.6, uv.y-.18))*3.,2.)) * .35;
  c += vec3(1.,.45,.08)*g*(1.-a); a = max(a, g*.6);
  // embers: a few hashed sparks rising and fading
  for(int i=0;i<7;i++){
    float fi=float(i); float sp=.18+.12*h(vec2(fi,1.));
    float life=fract(t*sp + h(vec2(fi,2.)));
    vec2 e=vec2(.5 + (h(vec2(fi,3.))-.5)*.5 + .06*sin(t*2.+fi*3.), .15 + life*.95);
    float d=length((uv-e)*vec2(r.x/r.y,1.));
    float s=smoothstep(.012,.0,d)*(1.-life)*(.6+.4*sin(t*20.+fi));
    c+=vec3(1.,.6,.2)*s; a=max(a,s);
  }
  gl_FragColor = vec4(c*a*k, a*k);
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
    const uR = gl.getUniformLocation(pr, 'r'), uT = gl.getUniformLocation(pr, 't'), uK = gl.getUniformLocation(pr, 'k');
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    let raf = 0, visible = true; const t0 = performance.now();
    const resize = () => {
      const d = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.round(cv.clientWidth * d), hh = Math.round(cv.clientHeight * d);
      if (cv.width !== w || cv.height !== hh) { cv.width = w; cv.height = hh; }
      gl.viewport(0, 0, cv.width, cv.height);
    };
    const frame = () => {
      raf = 0;
      if (!visible || document.hidden) return;
      resize();
      gl.uniform2f(uR, cv.width, cv.height); gl.uniform1f(uT, (performance.now() - t0) / 1000); gl.uniform1f(uK, 1);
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
    return () => { if (raf) cancelAnimationFrame(raf); io.disconnect(); document.removeEventListener('visibilitychange', onVis); };
  }, []);

  const style = { transform: `translateX(-50%) scale(${size})`, transformOrigin: '50% 95%', transition: 'transform .6s ease' } as const;
  if (fallback) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src="/home/flame-real.webp" alt="" aria-hidden className={`absolute left-1/2 top-[6%] h-[94%] w-auto ${className}`} style={style} />;
  }
  return <canvas ref={ref} aria-hidden className={`absolute left-1/2 top-[-18%] h-[124%] w-[150%] ${className}`} style={style} />;
}
