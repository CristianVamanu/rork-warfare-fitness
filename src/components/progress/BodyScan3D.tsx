'use client';

/**
 * The body scan as a real 3D figure: drag to spin it, tap a muscle to pick it.
 *
 * What is drawn
 *   The figure is one scanned mesh with its real skin and cloth. On top of it
 *   sits the muscle map, baked onto the model's own surface: for every point
 *   of the surface the map says which muscle region it is (or none) and how
 *   light or dark the painted muscle is there. Because the map lives on the
 *   surface, it is complete from every angle; nothing is projected at draw time.
 *
 * Colours and states (all from lib/muscleMap, the single table of regions)
 *   default     each region in its own colour; skin, hands, feet, head and
 *               cloth untouched; the glutes a quiet graphite
 *   recovering  a region whose muscle is still recovering pulses gently
 *               (`fatigue`, 0 to 1); neutral regions never do
 *   selected    the tapped muscle is lifted and the others step back (the
 *               neutral glutes take the brand amber); clearing the
 *               selection returns it to exactly its default, because nothing
 *               is stored on the model: every state is a value passed per frame
 *
 * Files beside the model (public/progress/body-<figure>…)
 *   .bin              positions, normals, texture coordinates, triangles
 *   -base.webp        skin and cloth colour      -nrm.webp   fine surface detail
 *   -muscle.webp      red = light and dark of the painted muscle,
 *                     green = how strongly coloured, blue = is-a-muscle
 *   -muscle-ids.png   red = region number × 16 (read unfiltered)
 *
 * Plain WebGL, no 3D library. If WebGL or a file is unavailable, `onFail`
 * lets the caller fall back to the flat artwork.
 */
import { useEffect, useRef } from 'react';
import type { Muscle } from '@/lib/muscleRecovery';
import { REGION_ID_STEP, SELECT_COLOUR, hexToLinear, muscleOfRegion, regionColourArray, regionPulseArray, regionSelectArray } from '@/lib/muscleMap';

const VS = `
attribute vec4 aPos; attribute vec4 aNrm; attribute vec2 aUv;
uniform float uRot, uTilt, uAspect, uScale;
varying vec3 vN, vP; varying vec2 vUv;
void main() {
  vec3 p = aPos.xyz * 0.5; vec3 n = aNrm.xyz;
  float c = cos(uRot), s = sin(uRot);
  p = vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c); n = vec3(n.x * c + n.z * s, n.y, -n.x * s + n.z * c);
  float ct = cos(uTilt), st = sin(uTilt);
  p = vec3(p.x, p.y * ct - p.z * st, p.y * st + p.z * ct); n = vec3(n.x, n.y * ct - n.z * st, n.y * st + n.z * ct);
  vN = n; vP = p; vUv = aUv;
  float persp = 1.0 / (1.0 - p.z * 0.35);
  gl_Position = vec4(p.x * uScale / uAspect * persp, (p.y - 0.01) * uScale * persp, -p.z, 1.0);
}`;

const FS = `
#extension GL_OES_standard_derivatives : enable
precision highp float;
uniform sampler2D uBaseTex, uNrmTex, uMuscleTex, uIdTex;
uniform vec3 uCol[16]; uniform float uPulse[16]; uniform float uSelect[16];
uniform vec3 uSelCol; uniform float uTime, uPick, uDeriv, uAnySel;
varying vec3 vN, vP; varying vec2 vUv;
float ggx(float nh, float r) { float a = r * r; float d = nh * nh * (a * a - 1.0) + 1.0; return a * a / (3.14159 * d * d); }
void main() {
  // The muscle map, read from the model's own surface.
  vec3 mus = texture2D(uMuscleTex, vUv).rgb;
  float region = floor(texture2D(uIdTex, vUv).r * 255.0 / ${REGION_ID_STEP}.0 + 0.5);
  float isMuscle = step(0.5, region) * smoothstep(0.35, 0.65, mus.b);
  if (uPick > 0.5) { gl_FragColor = vec4((isMuscle > 0.5 ? region : 0.0) / 255.0, 0.0, 0.0, 1.0); return; }

  vec3 ng = normalize(vN); vec3 n = ng;
  if (uDeriv > 0.5) {
    vec3 dp1 = dFdx(vP), dp2 = dFdy(vP); vec2 du1 = dFdx(vUv), du2 = dFdy(vUv);
    vec3 dp2p = cross(dp2, n), dp1p = cross(n, dp1);
    vec3 T = dp2p * du1.x + dp1p * du2.x, B = dp2p * du1.y + dp1p * du2.y;
    float inv = inversesqrt(max(dot(T, T), dot(B, B)) + 1e-12);
    vec3 m = texture2D(uNrmTex, vUv).xyz * 2.0 - 1.0;
    n = normalize(T * inv * m.x + B * inv * m.y + n * m.z);
  }
  // Soft studio light: a warm key, a cool fill, and a faint neutral rim. Nothing emits light.
  vec3 alb = pow(texture2D(uBaseTex, vUv).rgb, vec3(2.2));
  vec3 V = vec3(0.0, 0.0, 1.0);
  vec3 L1 = normalize(vec3(0.55, 0.55, 0.75)), L2 = normalize(vec3(-0.7, 0.15, 0.5)), L3 = normalize(vec3(-0.35, 0.5, -0.8));
  float d1 = max(dot(n, L1), 0.0), d2 = max(dot(n, L2), 0.0);
  float wrap = max((dot(n, L1) + 0.35) / 1.35, 0.0);
  float fres = pow(1.0 - max(dot(ng, V), 0.0), 3.5);
  float rim = max(dot(ng, L3), 0.0) * 0.16 + fres * 0.10;
  float skin = smoothstep(0.02, 0.25, dot(alb, vec3(0.3, 0.6, 0.1)));           // skin catches light, dark cloth does not
  vec3 c = alb * (vec3(1.0, 0.95, 0.88) * (0.7 * d1 + 0.4 * wrap) * 0.95 + vec3(0.55, 0.68, 0.9) * d2 * 0.26 + vec3(0.06, 0.065, 0.08) * (0.6 + 0.4 * n.y));
  c += vec3(0.9, 0.25, 0.15) * alb * pow(wrap, 3.0) * (1.0 - d1) * 0.14;
  c += vec3((ggx(max(dot(n, normalize(L1 + V)), 0.0), 0.55) * d1 * 0.022 + ggx(max(dot(n, normalize(L2 + V)), 0.0), 0.6) * d2 * 0.008) * skin);
  c += vec3(0.62, 0.68, 0.78) * rim * skin;
  c = c / (c + vec3(0.62)) * 1.5;                                               // tone map

  if (isMuscle > 0.0) {
    vec3 col = vec3(0.0); float pulse = 0.0, sel = 0.0;
    int id = int(region + 0.5);
    for (int i = 1; i < 16; i++) if (i == id) { col = uCol[i]; pulse = uPulse[i]; sel = uSelect[i]; }
    // The region's colour, shaded by the painting's light and dark and by the scene lights.
    float light = 0.46 + 0.50 * d1 + 0.14 * d2;
    float beat = 1.0 + pulse * (0.06 + 0.12 * sin(uTime * 3.0));
    vec3 paint = mus.r * mix(mix(col, vec3(1.0), 0.10), col, smoothstep(0.05, 0.42, mus.g)) * light * beat + col * fres * 0.08;
    // Selected: the tapped muscle is lifted and every other muscle steps back, so it reads on any
    // colour (an amber tint alone cannot show on an amber muscle). A dark, neutral region has no
    // colour of its own to lift, so it takes the brand amber instead.
    float dark = 1.0 - smoothstep(0.02, 0.10, dot(col, vec3(0.3, 0.6, 0.1)));
    vec3 lifted = mix(paint * 1.28 + col * 0.10, uSelCol * (0.30 + 0.80 * mus.r * light), dark);
    paint = mix(paint * mix(1.0, 0.38, uAnySel), lifted * (0.96 + 0.06 * sin(uTime * 4.0)), sel) + uSelCol * fres * 0.22 * sel;
    c = mix(c, paint, isMuscle);
  }
  gl_FragColor = vec4(pow(c, vec3(1.0 / 2.2)), 1.0);
}`;

export function BodyScan3D({ src, fatigue, selected, onSelect, onFail, startAngle = 0 }: {
  /** The model file, e.g. /progress/body-male.bin; its images sit beside it. */
  src: string;
  /** How fatigued each muscle is, 0 (recovered) to 1; drives the pulse. */
  fatigue?: Partial<Record<Muscle, number>>;
  selected: Muscle | null;
  onSelect: (m: Muscle | null) => void;
  onFail: () => void;
  /** The angle the figure starts at, in radians: 0 is the front, π the back. */
  startAngle?: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  // Latest props, read by the draw loop without restarting it.
  const live = useRef({ fatigue, selected, onSelect, onFail });
  useEffect(() => { live.current = { fatigue, selected, onSelect, onFail }; });

  useEffect(() => {
    const cv = ref.current; if (!cv) return;
    const gl = cv.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: false });
    if (!gl) { live.current.onFail(); return; }
    let dead = false, raf = 0, count = 0, ready = false, loaded = 0, visible = true;
    let rot = startAngle, vel = 0, dragging = false, lastX = 0, downX = 0, downY = 0, touched = 0;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Everything created on the graphics card, so it can be released when the page goes.
    const textures: WebGLTexture[] = [], buffers: WebGLBuffer[] = [], shaders: WebGLShader[] = [];

    const deriv = !!gl.getExtension('OES_standard_derivatives'); // must be on before the shader compiles
    const sh = (t: number, s: string) => { const o = gl.createShader(t)!; gl.shaderSource(o, s); gl.compileShader(o); shaders.push(o); return o; };
    const pr = gl.createProgram()!; gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { live.current.onFail(); return; }
    gl.useProgram(pr);
    const U = (n: string) => gl.getUniformLocation(pr, n);
    const TEXTURES = 4;
    const tex = (url: string, unit: number, fallback: number[], kind: 'photo' | 'ids') => {
      const t = gl.createTexture()!; textures.push(t); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(fallback));
      const im = new Image(); im.decoding = 'async';
      im.onerror = () => { if (!dead) live.current.onFail(); };
      im.onload = () => {
        if (dead) return;
        gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
        gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, kind === 'ids' ? gl.NONE : gl.BROWSER_DEFAULT_WEBGL); // region numbers must arrive untouched
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im);
        if (kind === 'ids') { gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); }
        else { gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); }
        loaded++;
      };
      im.src = url;
    };
    tex(src.replace('.bin', '-base.webp'), 0, [150, 120, 105, 255], 'photo'); tex(src.replace('.bin', '-nrm.webp'), 1, [128, 128, 255, 255], 'photo');
    tex(src.replace('.bin', '-muscle.webp'), 2, [0, 0, 0, 255], 'photo'); tex(src.replace('.bin', '-muscle-ids.png'), 3, [0, 0, 0, 255], 'ids');
    gl.uniform1i(U('uBaseTex'), 0); gl.uniform1i(U('uNrmTex'), 1); gl.uniform1i(U('uMuscleTex'), 2); gl.uniform1i(U('uIdTex'), 3);
    gl.uniform3fv(U('uCol[0]'), regionColourArray()); gl.uniform3fv(U('uSelCol'), hexToLinear(SELECT_COLOUR));

    fetch(src).then((r) => { if (!r.ok) throw new Error(); return r.arrayBuffer(); }).then((buf) => {
      if (dead) return;
      const [nv, nt] = new Uint32Array(buf, 0, 2);
      const bind = (name: string, data: ArrayBufferView, type: number, size = 4) => {
        const b = gl.createBuffer()!; buffers.push(b); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
        const loc = gl.getAttribLocation(pr, name); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, type, true, 0, 0);
      };
      bind('aPos', new Int16Array(buf, 8, nv * 4), gl.SHORT);
      bind('aNrm', new Int8Array(buf, 8 + nv * 8, nv * 4), gl.BYTE);
      bind('aUv', new Uint16Array(buf, 8 + nv * 12, nv * 2), gl.UNSIGNED_SHORT, 2);
      const ib = gl.createBuffer()!; buffers.push(ib); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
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
      gl.uniform1f(U('uTime'), still ? 0 : performance.now() / 1000); gl.uniform1f(U('uPick'), pick ? 1 : 0); gl.uniform1f(U('uDeriv'), deriv ? 1 : 0);
      gl.uniform1fv(U('uPulse[0]'), regionPulseArray(live.current.fatigue));
      gl.uniform1fv(U('uSelect[0]'), regionSelectArray(live.current.selected)); gl.uniform1f(U('uAnySel'), live.current.selected ? 1 : 0);
      gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
      return true;
    };
    const loop = () => {
      if (dead) return;
      if (ready && loaded >= TEXTURES && visible && !document.hidden) {
        if (!dragging) { rot += vel; vel *= 0.94; if (!still && Math.abs(vel) < 0.0005 && performance.now() - touched > 2500) rot += 0.004; }
        draw(false);
        cv.dataset.ready = '1';
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    // Scrolled out of view: keep the loop but draw nothing.
    const io = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver((es) => { visible = es.some((e) => e.isIntersecting); }) : null;
    io?.observe(cv);

    const down = (e: PointerEvent) => { dragging = true; lastX = downX = e.clientX; downY = e.clientY; vel = 0; touched = performance.now(); cv.setPointerCapture?.(e.pointerId); };
    const move = (e: PointerEvent) => { if (!dragging) return; const dx = e.clientX - lastX; lastX = e.clientX; rot += dx * 0.012; vel = Math.max(-0.12, Math.min(0.12, dx * 0.012)); touched = performance.now(); };
    const up = (e: PointerEvent) => {
      if (!dragging) return; dragging = false; touched = performance.now();
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6 || !ready || loaded < TEXTURES) return;
      // A tap: draw the region numbers once and read the one under the finger.
      vel = 0; if (!draw(true)) return;
      const r = cv.getBoundingClientRect(), px = new Uint8Array(4);
      gl.readPixels(Math.floor((e.clientX - r.left) / r.width * cv.width), Math.floor((1 - (e.clientY - r.top) / r.height) * cv.height), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      draw(false);
      const m = px[3] > 0 ? muscleOfRegion(px[0]) : null;
      live.current.onSelect(m && m === live.current.selected ? null : m);
    };
    const cancel = () => { dragging = false; };
    cv.addEventListener('pointerdown', down); cv.addEventListener('pointermove', move); cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', cancel);
    return () => {
      dead = true; cancelAnimationFrame(raf); io?.disconnect();
      cv.removeEventListener('pointerdown', down); cv.removeEventListener('pointermove', move); cv.removeEventListener('pointerup', up); cv.removeEventListener('pointercancel', cancel);
      // Release what was put on the graphics card. The context itself is left alone:
      // React may mount this canvas again straight away and would get the same one back.
      textures.forEach((t) => gl.deleteTexture(t)); buffers.forEach((b) => gl.deleteBuffer(b)); shaders.forEach((s) => gl.deleteShader(s)); gl.deleteProgram(pr);
    };
    // startAngle is only the opening pose; turning afterwards is the member's.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src]);

  return <canvas ref={ref} role="img" aria-label="3D body scan. Drag to turn it, tap a muscle for details." className="absolute inset-0 w-full h-full cursor-grab active:cursor-grabbing" style={{ touchAction: 'pan-y' }} />;
}
