'use client';

/**
 * The body scan as a real 3D figure: drag to spin it, tap a muscle to pick it.
 * It is shown with its real skin texture under studio lighting; each muscle
 * is painted in the colour passed in `heat`, and pulses by the amount in
 * `sore` (0 to 1) while it is still recovering.
 *
 * The model is a compact file made from the member-facing figure (see
 * public/progress/body-*.bin): per vertex a position, a normal, a texture
 * coordinate, a muscle number and how strongly it belongs to that muscle,
 * plus four images beside it: skin colour, fine surface detail, the muscle
 * painting seen from the front and the back and from the side, and each
 * muscle's number for both. It is drawn with plain
 * WebGL, so no 3D library is shipped. If WebGL or the file is unavailable,
 * `onFail` lets the caller fall back to the flat artwork.
 */
import { useEffect, useRef } from 'react';
import { MUSCLES, type Muscle } from '@/lib/muscleRecovery';

const VS = `
attribute vec4 aPos; attribute vec4 aNrm; attribute vec2 aUv;
uniform float uRot, uTilt, uAspect, uScale;
varying vec3 vN, vP, vM, vMN; varying vec2 vUv;
void main() {
  vec3 p = aPos.xyz * 0.5; vec3 n = aNrm.xyz; vM = p; vMN = n;
  float c = cos(uRot), s = sin(uRot);
  p = vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c); n = vec3(n.x * c + n.z * s, n.y, -n.x * s + n.z * c);
  float ct = cos(uTilt), st = sin(uTilt);
  p = vec3(p.x, p.y * ct - p.z * st, p.y * st + p.z * ct); n = vec3(n.x, n.y * ct - n.z * st, n.y * st + n.z * ct);
  vN = n; vP = p; vUv = aUv;
  float persp = 1.0 / (1.0 - p.z * 0.35);
  gl_Position = vec4(p.x * uScale / uAspect * persp, (p.y - 0.01) * uScale * persp, -p.z, 1.0);
}`;
// Real skin: the model's photo texture and fine-detail normal map under studio lighting
// (warm key, cool fill, a rim light from behind). Recovery colour is a tint and an edge glow on top.
const FS = `
#extension GL_OES_standard_derivatives : enable
precision highp float;
uniform sampler2D uBaseTex, uNrmTex, uArtTex, uIdTex, uSideArtTex, uSideIdTex; uniform vec2 uSide;
uniform vec3 uAccent; uniform vec3 uHeat[13]; uniform float uSore[13]; uniform float uUseHeat, uTime, uSel, uPick, uDeriv;
varying vec3 vN, vP, vM, vMN; varying vec2 vUv;
float ggx(float nh, float r) { float a = r * r; float d = nh * nh * (a * a - 1.0) + 1.0; return a * a / (3.14159 * d * d); }
void main() {
  // The muscle painting: drawn once from the front and once from the back (left and right half
  // of the image) and laid onto the body from whichever side this surface faces.
  // art = brightness, colour strength, coverage; the second image holds each muscle's number.
  float nz = normalize(vMN).z; float back = step(nz, 0.0);
  vec2 auv = vec2((clamp((vM.x + 0.3) / 0.6, 0.0, 1.0) + back) * 0.5, 0.5 - vM.y);
  vec3 art = texture2D(uArtTex, auv).rgb;
  float vId = floor(texture2D(uIdTex, (floor(auv * vec2(2400.0, 2000.0)) + 0.5) / vec2(2400.0, 2000.0)).r * 255.0 / 20.0 + 0.5);
  float vW = art.b * smoothstep(0.0, 0.06, abs(nz));
  // Arms and legs seen from the side use a third painting made from the side, so the outer
  // arm and outer leg are not the stretched edge of the front and back ones.
  float limb = max(step(uSide.x, abs(vM.x)), step(vM.y + 0.5, uSide.y));
  float ws = smoothstep(0.5, 0.78, abs(normalize(vMN).x)) * limb;
  if (ws > 0.0) {
    vec2 suv = vec2(clamp((vM.z + 0.15) / 0.3, 0.0, 1.0), 0.5 - vM.y);
    vec3 sa = texture2D(uSideArtTex, suv).rgb;
    float sid = floor(texture2D(uSideIdTex, (floor(suv * vec2(600.0, 2000.0)) + 0.5) / vec2(600.0, 2000.0)).r * 255.0 / 20.0 + 0.5);
    if (ws > 0.5) vId = sid;
    vW = mix(vW, sa.b, ws); art = mix(art, sa, ws);
  }
  if (uPick > 0.5) { gl_FragColor = vec4((vW > 0.3 ? vId : 0.0) / 255.0, 0.0, 0.0, 1.0); return; }
  vec3 ng = normalize(vN); vec3 n = ng;
  if (uDeriv > 0.5) {
    vec3 dp1 = dFdx(vP), dp2 = dFdy(vP); vec2 du1 = dFdx(vUv), du2 = dFdy(vUv);
    vec3 dp2p = cross(dp2, n), dp1p = cross(n, dp1);
    vec3 T = dp2p * du1.x + dp1p * du2.x, B = dp2p * du1.y + dp1p * du2.y;
    float inv = inversesqrt(max(dot(T, T), dot(B, B)) + 1e-12);
    vec3 m = texture2D(uNrmTex, vUv).xyz * 2.0 - 1.0;
    n = normalize(T * inv * m.x + B * inv * m.y + n * m.z);
  }
  vec3 alb = pow(texture2D(uBaseTex, vUv).rgb, vec3(2.2));
  vec3 V = vec3(0.0, 0.0, 1.0);
  vec3 L1 = normalize(vec3(0.55, 0.55, 0.75)), L2 = normalize(vec3(-0.7, 0.15, 0.5)), L3 = normalize(vec3(-0.35, 0.5, -0.8));
  float d1 = max(dot(n, L1), 0.0), d2 = max(dot(n, L2), 0.0);
  float wrap = max((dot(n, L1) + 0.35) / 1.35, 0.0);                           // soft falloff, like light through skin
  vec3 diff = alb * (vec3(1.0, 0.95, 0.88) * (0.7 * d1 + 0.4 * wrap) * 0.95 + vec3(0.55, 0.68, 0.9) * d2 * 0.26 + vec3(0.06, 0.065, 0.08) * (0.6 + 0.4 * n.y));
  diff += vec3(0.9, 0.25, 0.15) * alb * pow(wrap, 3.0) * (1.0 - d1) * 0.14;    // warm bleed at the shadow edge
  float sheen = smoothstep(0.02, 0.25, dot(alb, vec3(0.3, 0.6, 0.1)));           // skin catches light, dark cloth does not
  float spec = (ggx(max(dot(n, normalize(L1 + V)), 0.0), 0.55) * d1 * 0.022 + ggx(max(dot(n, normalize(L2 + V)), 0.0), 0.6) * d2 * 0.008) * sheen;
  float fres = pow(1.0 - max(dot(ng, V), 0.0), 3.5);
  vec3 c = diff + vec3(spec) + uAccent * (max(dot(ng, L3), 0.0) * 0.5 + fres * 0.3) * 0.55;      // rim light in the theme colour
  c = c / (c + vec3(0.62)) * 1.5;                                               // tone map
  if (uUseHeat > 0.5 && vId > 0.5) {
    vec3 h = uAccent; float sore = 0.0; int id = int(vId + 0.5); for (int i = 1; i < 13; i++) if (i == id) { h = uHeat[i]; sore = uSore[i]; }
    // Recolour the painting with this muscle's recovery colour. Its own shading, fibres and
    // highlights are kept; the scene lights add a little so it still reads as 3D when turned.
    float light = 0.50 + 0.42 * d1 + 0.10 * d2;
    // A muscle that is still recovering pulses: the more fatigued, the stronger the pulse.
    float breathe = 1.0 + sore * (0.10 + 0.22 * sin(uTime * 3.2));
    vec3 hc = pow(h, vec3(1.25));
    // Solid colour everywhere inside a muscle; only a small lift where the painting has a highlight.
    vec3 paint = art.r * mix(mix(hc, vec3(1.0), 0.16), hc, smoothstep(0.05, 0.42, art.g)) * light * breathe;
    paint += hc * fres * (0.35 + sore * 0.5);
    if (h.r >= 0.0) c = mix(c, paint, vW);
  }
  float sel = (uSel > 0.5 && abs(vId - uSel) < 0.5) ? vW : 0.0;
  c += vec3(1.0) * sel * (0.16 + 0.08 * sin(uTime * 5.0));
  gl_FragColor = vec4(pow(c, vec3(1.0 / 2.2)), 1.0);
}`;

const rgb = (hex: string): [number, number, number] => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };

export function BodyScan3D({ src, heat, sore, selected, onSelect, onFail }: {
  src: string; heat: Partial<Record<Muscle, string>> | null; sore?: Partial<Record<Muscle, number>>; selected: Muscle | null;
  onSelect: (m: Muscle | null) => void; onFail: () => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  // Latest props, read by the draw loop without restarting it.
  const live = useRef({ heat, sore, selected, onSelect, onFail });
  useEffect(() => { live.current = { heat, sore, selected, onSelect, onFail }; });

  useEffect(() => {
    const cv = ref.current; if (!cv) return;
    const gl = cv.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: false });
    if (!gl) { live.current.onFail(); return; }
    let dead = false, raf = 0, count = 0, ready = false, loaded = 0;
    let rot = 0, vel = 0, dragging = false, lastX = 0, downX = 0, downY = 0, touched = 0;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const deriv = !!gl.getExtension('OES_standard_derivatives'); // must be on before the shader compiles
    const sh = (t: number, s: string) => { const o = gl.createShader(t)!; gl.shaderSource(o, s); gl.compileShader(o); return o; };
    const pr = gl.createProgram()!; gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { live.current.onFail(); return; }
    gl.useProgram(pr);
    const U = (n: string) => gl.getUniformLocation(pr, n);
    const tex = (url: string, unit: number, fallback: number[], mip = true) => {
      const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(fallback));
      const im = new Image(); im.decoding = 'async';
      im.onload = () => { if (dead) return; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im); 
        if (mip) { gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); }
        else { gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); }
        loaded++;
      };
      im.src = url;
    };
    const accent = () => { const v = getComputedStyle(cv).getPropertyValue('--accent-rgb').trim().split(/[\s,]+/).map(Number); return v.length >= 3 && v.every(Number.isFinite) ? [v[0] / 255, v[1] / 255, v[2] / 255] : [1, 0.55, 0.1]; };

    tex(src.replace('.bin', '-base.webp'), 0, [150, 120, 105, 255]); tex(src.replace('.bin', '-nrm.webp'), 1, [128, 128, 255, 255]);
    tex(src.replace('.bin', '-art.webp'), 2, [0, 0, 0, 255], false); tex(src.replace('.bin', '-ids.png'), 3, [0, 0, 0, 255], false);
    tex(src.replace('.bin', '-side-art.webp'), 4, [0, 0, 0, 255], false); tex(src.replace('.bin', '-side-ids.png'), 5, [0, 0, 0, 255], false);
    gl.uniform1i(U('uBaseTex'), 0); gl.uniform1i(U('uNrmTex'), 1); gl.uniform1i(U('uArtTex'), 2); gl.uniform1i(U('uIdTex'), 3); gl.uniform1i(U('uSideArtTex'), 4); gl.uniform1i(U('uSideIdTex'), 5);
    // Where the arms start (distance from the centre line) and where the legs start (height), per figure.
    gl.uniform2fv(U('uSide'), src.includes('female') ? [0.108, 0.455] : [0.125, 0.40]);
    fetch(src).then((r) => { if (!r.ok) throw new Error(); return r.arrayBuffer(); }).then((buf) => {
      if (dead) return;
      const [nv, nt] = new Uint32Array(buf, 0, 2);
      const bind = (name: string, data: ArrayBufferView, type: number, size = 4) => {
        const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
        const loc = gl.getAttribLocation(pr, name); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, type, true, 0, 0);
      };
      bind('aPos', new Int16Array(buf, 8, nv * 4), gl.SHORT);
      bind('aNrm', new Int8Array(buf, 8 + nv * 8, nv * 4), gl.BYTE);
      bind('aUv', new Uint16Array(buf, 8 + nv * 12, nv * 2), gl.UNSIGNED_SHORT, 2);
      const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(buf, 8 + nv * 16, nt * 3), gl.STATIC_DRAW);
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
      const { heat: ht, sore: so, selected: sel } = live.current;
      const sr = new Float32Array(13); MUSCLES.forEach((m, i) => { sr[i + 1] = so?.[m] ?? 0; }); gl.uniform1fv(U('uSore[0]'), sr);
      const base = accent(); gl.uniform3fv(U('uAccent'), base); gl.uniform1f(U('uDeriv'), deriv ? 1 : 0);
      gl.uniform1f(U('uUseHeat'), ht ? 1 : 0);
      const arr = new Float32Array(39);
      MUSCLES.forEach((m, i) => { arr.set(ht?.[m] ? rgb(ht[m] as string) : [-1, -1, -1], (i + 1) * 3); }); // no colour: that muscle stays plain skin
      gl.uniform3fv(U('uHeat[0]'), arr);
      gl.uniform1f(U('uSel'), sel ? MUSCLES.indexOf(sel) + 1 : 0);
      gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
      return true;
    };
    const loop = () => {
      if (dead) return;
      if (ready && loaded >= 6 && !document.hidden) {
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

  return <canvas ref={ref} role="img" aria-label="3D body scan coloured by muscle recovery. Drag to turn it, tap a muscle for details." className="absolute inset-0 w-full h-full cursor-grab active:cursor-grabbing" style={{ touchAction: 'pan-y', filter: 'drop-shadow(0 0 14px rgb(var(--accent-rgb) / 0.28))' }} />;
}
