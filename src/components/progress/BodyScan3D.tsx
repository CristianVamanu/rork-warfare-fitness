'use client';

/**
 * The body scan as a real 3D figure: drag to spin it, tap a muscle to pick it.
 * Each muscle is tinted with the colour passed in `heat` (recovery state).
 *
 * The model is a compact file made from the member-facing figure (see
 * public/progress/body-*.bin): per vertex a position, a normal, a muscle
 * number and how strongly it belongs to that muscle. It is drawn with plain
 * WebGL, so no 3D library is shipped. If WebGL or the file is unavailable,
 * `onFail` lets the caller fall back to the flat artwork.
 */
import { useEffect, useRef } from 'react';
import { MUSCLES, type Muscle } from '@/lib/muscleRecovery';

const VS = `
attribute vec4 aPos; attribute vec4 aNrm;
uniform float uRot, uTilt, uAspect, uScale;
varying vec3 vN; varying float vId, vW, vY;
void main() {
  vec3 p = aPos.xyz * 0.5; vec3 n = aNrm.xyz;
  float c = cos(uRot), s = sin(uRot);
  p = vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c); n = vec3(n.x * c + n.z * s, n.y, -n.x * s + n.z * c);
  float ct = cos(uTilt), st = sin(uTilt);
  p = vec3(p.x, p.y * ct - p.z * st, p.y * st + p.z * ct); n = vec3(n.x, n.y * ct - n.z * st, n.y * st + n.z * ct);
  vN = n; vId = floor(aNrm.w * 127.0 + 0.5); vW = aPos.w; vY = aPos.y * 0.5 + 0.5;
  float persp = 1.0 / (1.0 - p.z * 0.35);
  gl_Position = vec4(p.x * uScale / uAspect * persp, (p.y - 0.01) * uScale * persp, -p.z, 1.0);
}`;
const FS = `
precision mediump float;
uniform vec3 uBase; uniform vec3 uHeat[13]; uniform float uUseHeat, uTime, uSel, uPick;
varying vec3 vN; varying float vId, vW, vY;
void main() {
  if (uPick > 0.5) { gl_FragColor = vec4(vId / 255.0, 0.0, 0.0, 1.0); return; }
  vec3 n = normalize(vN);
  float diff = max(dot(n, normalize(vec3(0.35, 0.45, 0.82))), 0.0);
  float rim = pow(1.0 - max(n.z, 0.0), 2.4);
  vec3 col = uBase;
  int id = int(vId + 0.5);
  if (uUseHeat > 0.5) {
    col = vec3(0.34, 0.40, 0.50);
    if (id > 0) { vec3 h = uBase; for (int i = 1; i < 13; i++) if (i == id) h = uHeat[i]; col = mix(col, h, vW); }
  }
  float sel = (uSel > 0.5 && abs(vId - uSel) < 0.5) ? vW : 0.0;
  vec3 L = normalize(vec3(0.35, 0.45, 0.82));
  float spec = pow(max(dot(n, normalize(L + vec3(0.0, 0.0, 1.0))), 0.0), 28.0);
  vec3 c = col * (0.07 + 0.66 * pow(diff, 1.25)) + col * rim * 1.15 + vec3(1.0) * (rim * rim * 0.38 + spec * 0.22);
  c += col * 0.10 * step(0.86, fract(vY * 90.0));                              // fine scan lines
  float sweep = fract(uTime * 0.26); float band = smoothstep(0.06, 0.0, abs(vY - (1.08 - sweep * 1.2)));
  c += mix(col, vec3(1.0), 0.6) * band * 0.38;                                 // the light band moving down
  c = mix(c, vec3(1.0), sel * (0.28 + 0.12 * sin(uTime * 5.0)));
  gl_FragColor = vec4(c, 1.0);
}`;

const rgb = (hex: string): [number, number, number] => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };

export function BodyScan3D({ src, heat, selected, onSelect, onFail }: {
  src: string; heat: Partial<Record<Muscle, string>> | null; selected: Muscle | null;
  onSelect: (m: Muscle | null) => void; onFail: () => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  // Latest props, read by the draw loop without restarting it.
  const live = useRef({ heat, selected, onSelect, onFail });
  useEffect(() => { live.current = { heat, selected, onSelect, onFail }; });

  useEffect(() => {
    const cv = ref.current; if (!cv) return;
    const gl = cv.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: false });
    if (!gl) { live.current.onFail(); return; }
    let dead = false, raf = 0, count = 0, ready = false;
    let rot = 0, vel = 0, dragging = false, lastX = 0, downX = 0, downY = 0, touched = 0;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const sh = (t: number, s: string) => { const o = gl.createShader(t)!; gl.shaderSource(o, s); gl.compileShader(o); return o; };
    const pr = gl.createProgram()!; gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { live.current.onFail(); return; }
    gl.useProgram(pr);
    const U = (n: string) => gl.getUniformLocation(pr, n);
    const accent = () => { const v = getComputedStyle(cv).getPropertyValue('--accent-rgb').trim().split(/[\s,]+/).map(Number); return v.length >= 3 && v.every(Number.isFinite) ? [v[0] / 255, v[1] / 255, v[2] / 255] : [1, 0.55, 0.1]; };

    fetch(src).then((r) => { if (!r.ok) throw new Error(); return r.arrayBuffer(); }).then((buf) => {
      if (dead) return;
      const [nv, nt] = new Uint32Array(buf, 0, 2);
      const bind = (name: string, data: ArrayBufferView, type: number) => {
        const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
        const loc = gl.getAttribLocation(pr, name); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 4, type, true, 0, 0);
      };
      bind('aPos', new Int16Array(buf, 8, nv * 4), gl.SHORT);
      bind('aNrm', new Int8Array(buf, 8 + nv * 8, nv * 4), gl.BYTE);
      const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(buf, 8 + nv * 12, nt * 3), gl.STATIC_DRAW);
      count = nt * 3; ready = true;
    }).catch(() => { if (!dead) live.current.onFail(); });

    const draw = (pick: boolean) => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.round(cv.clientWidth * dpr), h = Math.round(cv.clientHeight * dpr);
      if (!w || !h) return false;
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      gl.viewport(0, 0, w, h); gl.enable(gl.DEPTH_TEST); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const aspect = w / h;
      gl.uniform1f(U('uRot'), rot); gl.uniform1f(U('uTilt'), 0.06); gl.uniform1f(U('uAspect'), aspect);
      gl.uniform1f(U('uScale'), Math.min(1.8, 1.72 * aspect / 0.5)); // fit the height, or the arm span on narrow boxes
      gl.uniform1f(U('uTime'), still ? 0 : performance.now() / 1000); gl.uniform1f(U('uPick'), pick ? 1 : 0);
      const { heat: ht, selected: sel } = live.current;
      const base = accent(); gl.uniform3fv(U('uBase'), base);
      gl.uniform1f(U('uUseHeat'), ht ? 1 : 0);
      const arr = new Float32Array(39);
      MUSCLES.forEach((m, i) => { arr.set(ht?.[m] ? rgb(ht[m] as string) : base, (i + 1) * 3); });
      gl.uniform3fv(U('uHeat[0]'), arr);
      gl.uniform1f(U('uSel'), sel ? MUSCLES.indexOf(sel) + 1 : 0);
      gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
      return true;
    };
    const loop = () => {
      if (dead) return;
      if (ready && !document.hidden) {
        if (!dragging) { rot += vel; vel *= 0.94; if (!still && Math.abs(vel) < 0.0005 && performance.now() - touched > 2500) rot += 0.004; }
        draw(false);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    const down = (e: PointerEvent) => { dragging = true; lastX = downX = e.clientX; downY = e.clientY; vel = 0; touched = performance.now(); cv.setPointerCapture?.(e.pointerId); };
    const move = (e: PointerEvent) => { if (!dragging) return; const dx = e.clientX - lastX; lastX = e.clientX; rot += dx * 0.012; vel = Math.max(-0.12, Math.min(0.12, dx * 0.012)); touched = performance.now(); };
    const up = (e: PointerEvent) => {
      if (!dragging) return; dragging = false; touched = performance.now();
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6 || !ready) return;
      // A tap: draw the muscle numbers once and read the one under the finger.
      vel = 0; if (!draw(true)) return;
      const r = cv.getBoundingClientRect(), px = new Uint8Array(4);
      gl.readPixels(Math.floor((e.clientX - r.left) / r.width * cv.width), Math.floor((1 - (e.clientY - r.top) / r.height) * cv.height), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      draw(false);
      const m = px[3] > 0 && px[0] > 0 ? MUSCLES[px[0] - 1] ?? null : null;
      live.current.onSelect(m && m === live.current.selected ? null : m);
    };
    const cancel = () => { dragging = false; };
    cv.addEventListener('pointerdown', down); cv.addEventListener('pointermove', move); cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', cancel);
    return () => {
      dead = true; cancelAnimationFrame(raf);
      cv.removeEventListener('pointerdown', down); cv.removeEventListener('pointermove', move); cv.removeEventListener('pointerup', up); cv.removeEventListener('pointercancel', cancel);
    };
  }, [src]);

  return <canvas ref={ref} role="img" aria-label="3D body scan coloured by muscle recovery. Drag to turn it, tap a muscle for details." className="absolute inset-0 w-full h-full cursor-grab active:cursor-grabbing" style={{ touchAction: 'pan-y', filter: 'drop-shadow(0 0 10px rgb(var(--accent-rgb) / 0.45))' }} />;
}
