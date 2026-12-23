'use client';

import { useEffect, useRef } from 'react';
import s from './swipe.module.css';

/**
 * A bed of glowing coals along the bottom of a dark page, and the sparks that
 * fly out of it. The coals are a photograph (Pexels 33011264, free licence);
 * a small shader makes the heat in it breathe and the air above it shimmer.
 * Without WebGL, or for people who ask for less motion, the photograph stays.
 */

const PHOTO = '/brand/embers.webp';
const VS = 'attribute vec2 a; varying vec2 v; void main() { v = a * 0.5 + 0.5; gl_Position = vec4(a, 0.0, 1.0); }';
const FS = `
precision highp float;
uniform sampler2D uTex; uniform float uTime; uniform vec2 uCover, uSize; varying vec2 v;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y); }
float fbm(vec2 p) { return noise(p) * 0.55 + noise(p * 2.1 + 7.0) * 0.3 + noise(p * 4.3 + 3.0) * 0.15; }
void main() {
  vec2 px = v * uSize / 100.0;
  vec2 uv = vec2((v.x - 0.5) * uCover.x + 0.5, (1.0 - v.y - 0.45) * uCover.y + 0.45);
  uv.x += (noise(px * 5.0 + vec2(0.0, -uTime * 1.6)) - 0.5) * 0.0022;
  vec3 c = texture2D(uTex, uv).rgb;
  float heat = smoothstep(0.10, 0.75, c.r - c.b);
  // Slow waves of draught across the bed, and a quick flicker in the hottest cracks.
  float wave = fbm(px * 0.9 + vec2(uTime * 0.16, -uTime * 0.10));
  float flick = noise(px * 3.0 + vec2(0.0, uTime * 1.9));
  float k = 0.45 + 1.55 * smoothstep(0.25, 0.75, wave) + 0.35 * (flick - 0.5);
  vec3 hot = c * k; hot.g += hot.r * hot.r * 0.16 * smoothstep(1.0, 1.7, k); hot.b += hot.g * hot.g * 0.12 * smoothstep(1.2, 1.9, k);
  gl_FragColor = vec4(mix(c, hot, heat), 1.0);
}`;

export function EmberBed() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const gl = cv.getContext('webgl', { alpha: false, antialias: false });
    if (!gl) return;
    const sh = (type: number, src: string) => { const o = gl.createShader(type)!; gl.shaderSource(o, src); gl.compileShader(o); return o; };
    const pr = gl.createProgram()!;
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return;
    gl.useProgram(pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.bindAttribLocation(pr, 0, 'a'); gl.vertexAttribPointer(gl.getAttribLocation(pr, 'a'), 2, gl.FLOAT, false, 0, 0);
    const u = (n: string) => gl.getUniformLocation(pr, n);
    const uTime = u('uTime'), uCover = u('uCover'), uSize = u('uSize');
    let raf = 0, dead = false, seen = true;
    const im = new Image();
    const tick = (t: number) => {
      raf = requestAnimationFrame(tick);
      if (!seen) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1), cw = cv.offsetWidth, ch = cv.offsetHeight;
      if (!cw || !ch) return;
      const w = Math.round(cw * dpr), h = Math.round(ch * dpr);
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; gl.viewport(0, 0, w, h); }
      // The same crop as object-fit: cover, object-position: 50% 45% on the photograph.
      const box = cw / ch, pic = im.naturalWidth / im.naturalHeight;
      gl.uniform2f(uCover, Math.min(1, box / pic), Math.min(1, pic / box));
      gl.uniform2f(uSize, cw, ch); gl.uniform1f(uTime, t / 1000);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      cv.style.opacity = '1';
    };
    im.onload = () => {
      if (dead) return;
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, im);
      for (const [k, val] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, val);
      raf = requestAnimationFrame(tick);
    };
    im.src = PHOTO;
    const io = new IntersectionObserver((es) => { seen = es.some((e) => e.isIntersecting); });
    io.observe(cv);
    return () => { dead = true; cancelAnimationFrame(raf); io.disconnect(); };
  }, []);
  return (
    <div className={s.bed} data-embers aria-hidden>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={PHOTO} alt="" width={1800} height={839} />
      <canvas ref={ref} />
    </div>
  );
}

/**
 * Sparks thrown up from the coals: short hot streaks that rise, swerve and
 * burn out, with a small burst every second or so. Drawn behind everything,
 * and not at all for people who ask for less motion.
 */
export function FlyingSparks() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current, x = cv?.getContext('2d');
    if (!cv || !x || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let raf = 0, w = 0, h = 0, bed = 0, last = 0, burst = 0;
    const size = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = cv.offsetWidth; h = cv.offsetHeight; bed = (cv.parentElement?.querySelector('[data-embers]') as HTMLElement | null)?.offsetHeight ?? 0;
      cv.width = w * dpr; cv.height = h * dpr;
      x.setTransform(dpr, 0, 0, dpr, 0, 0);
      x.lineCap = 'round';
    };
    size();
    type Spark = { x: number; y: number; vx: number; vy: number; r: number; age: number; life: number; p: number };
    const sparks: Spark[] = [];
    const max = w < 800 ? 70 : 150;
    const add = (at: number, fast: number) => {
      if (sparks.length >= max) return;
      sparks.push({ x: at, y: h - bed * (0.3 + Math.random() * 0.4), vx: (Math.random() - 0.5) * 150 * fast, vy: -(h * 0.2 + Math.random() * h * 0.32) * fast, r: 0.6 + Math.random() ** 2 * 1.9, age: 0, life: 1.6 + Math.random() * 2.6, p: Math.random() * 9 });
    };
    const step = (dt: number, t: number) => {
      if (Math.random() < dt * (w < 800 ? 14 : 32)) add(Math.random() * w, 1);
      burst -= dt;
      if (burst < 0) { burst = 0.7 + Math.random() * 1.3; const at = Math.random() * w; for (let i = 0; i < (w < 800 ? 6 : 11); i++) add(at, 1.25 + Math.random() * 0.4); }
      for (let i = sparks.length - 1; i >= 0; i--) {
        const e = sparks[i];
        e.age += dt;
        if (e.age > e.life) { sparks.splice(i, 1); continue; }
        e.vx += Math.sin(t * 2.1 + e.p + e.y * 0.011) * 190 * dt;
        e.vx *= 1 - 0.5 * dt; e.vy *= 1 - 0.16 * dt;
        e.x += e.vx * dt; e.y += e.vy * dt;
      }
    };
    // Already burning when the page opens.
    for (let i = 0; i < 150; i++) step(1 / 40, i / 40);
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      step(dt, now / 1000);
      x.clearRect(0, 0, w, h);
      x.globalCompositeOperation = 'lighter';
      for (const e of sparks) {
        const k = e.age / e.life, a = Math.min(1, (1 - k) * 1.8) * (0.7 + 0.3 * Math.sin(now / 60 + e.p));
        const line = (width: number, alpha: number, color: string, len: number) => {
          x.globalAlpha = alpha; x.strokeStyle = color; x.lineWidth = width;
          x.beginPath(); x.moveTo(e.x, e.y); x.lineTo(e.x - e.vx * len, e.y - e.vy * len); x.stroke();
        };
        line(e.r * 5, a * 0.14, '#ff6a14', 0.035);
        line(e.r * 1.15, a, k < 0.35 ? '#ffe2a6' : k < 0.7 ? '#ffb04a' : '#ff7a26', 0.065);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    window.addEventListener('resize', size);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', size); };
  }, []);
  return <canvas ref={ref} aria-hidden className={s.embers} />;
}
