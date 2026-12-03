import React from 'react';
import { AbsoluteFill, Img, interpolate, random, spring, staticFile, useCurrentFrame, useVideoConfig, Easing } from 'remotion';

export const ORANGE = '#FF7A1A';
export const ORANGE_SOFT = '#FF8A2A';

const fontCss = `
@font-face{font-family:IX;src:url(${staticFile('fonts/Inter-ExtraBold.otf')})}
@font-face{font-family:IS;src:url(${staticFile('fonts/Inter-SemiBold.otf')})}`;
export const Fonts: React.FC = () => <style>{fontCss}</style>;

export const clamp = (x: number) => Math.min(1, Math.max(0, x));
export const easeOut = (x: number) => 1 - Math.pow(1 - clamp(x), 3);

/** Fade a scene in and out over `fade` frames. */
export const sceneOpacity = (f: number, from: number, to: number, fade = 6, last = false) =>
  clamp((f - from) / fade) * (last ? 1 : 1 - clamp((f - (to - fade)) / fade));

/** The house background: orange haze, moving grid floor, drifting stars, vignette. */
export const Backdrop: React.FC = () => {
  const f = useCurrentFrame();
  const stars = React.useMemo(() => Array.from({ length: 90 }, (_, i) => ({
    x: random(`x${i}`) * 1080, y: random(`y${i}`) * 1920, s: 1 + random(`s${i}`) * 3, o: .15 + random(`o${i}`) * .5, v: 6 + random(`v${i}`) * 18,
  })), []);
  return (
    <AbsoluteFill style={{ background: '#030303' }}>
      <AbsoluteFill style={{ background: 'radial-gradient(760px 900px at 50% 48%,rgba(255,120,20,.17),transparent 70%)' }} />
      <div style={{ position: 'absolute', left: -600, right: -600, bottom: -40, height: 900, transformOrigin: '50% 100%', transform: 'perspective(900px) rotateX(64deg)',
        backgroundImage: 'linear-gradient(rgba(255,140,40,.2) 2px,transparent 2px),linear-gradient(90deg,rgba(255,140,40,.2) 2px,transparent 2px)', backgroundSize: '120px 120px',
        backgroundPosition: `0 ${f * 2}px`, WebkitMaskImage: 'linear-gradient(180deg,transparent 0,#000 55%,transparent 100%)' }} />
      {stars.map((s, i) => <div key={i} style={{ position: 'absolute', left: s.x, top: s.y - (f / 30) * s.v, width: s.s, height: s.s, borderRadius: '50%', background: '#ffd9a8', opacity: s.o }} />)}
      <AbsoluteFill style={{ background: 'radial-gradient(900px 1400px at 50% 50%,transparent 55%,rgba(0,0,0,.78))' }} />
    </AbsoluteFill>
  );
};

/** Lines of big type, each glitching in on its own beat; the last line in orange. */
export const Hook: React.FC<{ lines: string[]; at?: number; size?: number; top?: number }> = ({ lines, at = 0, size = 124, top = 660 }) => {
  const f = useCurrentFrame();
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top, textAlign: 'center', textTransform: 'uppercase', fontFamily: 'IX', fontSize: size, lineHeight: 1.1, letterSpacing: '-.02em' }}>
      {lines.map((l, i) => {
        const lt = f - at - 4 - i * 21; const g = Math.max(0, 1 - lt / 10) * 14;
        return <div key={i} style={{ opacity: lt < 0 ? 0 : 1, color: i === lines.length - 1 ? ORANGE : '#fff',
          textShadow: g > .3 ? `${g}px 0 rgba(255,40,60,.9),${-g}px 0 rgba(40,220,255,.9)` : 'none', transform: `scale(${1 + .04 * clamp((f - at) / 80)})` }}>{l}</div>;
      })}
    </div>
  );
};

export const Mono: React.FC<{ children: React.ReactNode; top: number; style?: React.CSSProperties }> = ({ children, top, style }) => (
  <div style={{ position: 'absolute', left: 0, right: 0, top, textAlign: 'center', font: '600 30px ui-monospace,Menlo,monospace', letterSpacing: '.3em', color: ORANGE_SOFT, textTransform: 'uppercase', ...style }}>{children}</div>
);

/** A real app screen in a glowing phone frame, turning in from one side. */
export const Phone: React.FC<{ src: string; from: number; dur: number; dir?: 1 | -1; pan?: number }> = ({ src, from, dur, dir = 1, pan = 0 }) => {
  const f = useCurrentFrame(); const lt = (f - from) / 30, k = easeOut(lt / .6), u = clamp(lt / (dur / 30));
  return (
    <div style={{ position: 'absolute', left: 540, top: 1130, width: 600, height: 1298, margin: '-649px 0 0 -300px', borderRadius: 80, overflow: 'hidden', background: '#0b0b0d',
      border: '3px solid rgba(255,170,70,.9)', boxShadow: '0 0 0 1px rgba(255,200,120,.35),0 0 34px rgba(255,130,20,.75),0 0 120px rgba(255,110,10,.45),0 60px 120px rgba(0,0,0,.8)',
      filter: `blur(${(1 - easeOut(lt / .35)) * 16}px)`,
      transform: `perspective(2400px) translate3d(${dir * (1 - k) * 240}px,${30 - u * 20}px,0) rotateY(${dir * (22 - 12 * k - 7 * u)}deg) rotateX(5deg) rotateZ(${dir * -1.2}deg) scale(${.9 + .07 * k + .03 * u})` }}>
      <Img src={staticFile(src)} style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: `50% ${easeOut((lt - 1.2) / 2.2) * pan}%` }} />
    </div>
  );
};

export const Pill: React.FC<{ children: React.ReactNode; top: number; opacity?: number }> = ({ children, top, opacity = 1 }) => (
  <div style={{ position: 'absolute', left: 0, right: 0, top, textAlign: 'center', opacity }}>
    <span style={{ display: 'inline-block', padding: '16px 30px', borderRadius: 40, background: 'rgba(10,6,3,.9)', border: '2px solid rgba(255,150,50,.8)', fontFamily: 'IS', fontSize: 30, letterSpacing: '.05em', textTransform: 'uppercase', boxShadow: '0 0 30px rgba(255,110,10,.4)' }}>{children}</span>
  </div>
);

/** Logo, a typed-out tagline, a small line and the website pill. */
export const EndCard: React.FC<{ from: number; tag: [string, string]; line?: string }> = ({ from, tag, line }) => {
  const f = useCurrentFrame(); const lt = (f - from) / 30, o = clamp(lt / .3), k = easeOut(lt / .8);
  const full = tag[0] + '\n' + tag[1], n = Math.floor(clamp((lt - .5) / .7) * full.length), [a, b] = full.slice(0, n).split('\n');
  const pk = easeOut((lt - 1.6) / .4);
  const embers = React.useMemo(() => Array.from({ length: 46 }, (_, i) => ({ x: 240 + random(`ex${i}`) * 600, ph: random(`ep${i}`), v: .25 + random(`ev${i}`) * .5, w: random(`ew${i}`) * 6, s: 3 + random(`es${i}`) * 6 })), []);
  const t = f / 30;
  return (
    <AbsoluteFill style={{ opacity: o, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ position: 'absolute', left: '50%', top: '50%', width: 760, height: 760, margin: '-600px 0 0 -380px', borderRadius: '50%', transform: `scale(${.6 + .5 * k + .04 * Math.sin(t * 3)})`,
        background: 'radial-gradient(circle,rgba(255,120,20,.42),rgba(255,90,0,.12) 45%,transparent 68%)' }} />
      {embers.map((m, i) => { const p = (t * m.v + m.ph) % 1; return <div key={i} style={{ position: 'absolute', left: m.x + Math.sin(t * 2 + m.w) * 40, top: 1250 - p * 900, width: m.s, height: m.s, borderRadius: '50%', background: '#FFB060', boxShadow: `0 0 12px ${ORANGE}`, opacity: (1 - p) * .9 }} />; })}
      <Img src={staticFile('brand/logo-wf.webp')} style={{ width: 760, position: 'relative', transform: `scale(${1.25 - .25 * k})`, filter: 'drop-shadow(0 0 40px rgba(255,120,20,.7))' }} />
      <div style={{ position: 'relative', marginTop: 90, fontFamily: 'IX', fontSize: 96, lineHeight: 1.05, textAlign: 'center', textTransform: 'uppercase', letterSpacing: '-.02em' }}>
        {a || ' '}<br /><span style={{ color: ORANGE }}>{b || ' '}</span></div>
      {line && <div style={{ position: 'relative', marginTop: 34, padding: '0 60px', textAlign: 'center', lineHeight: 1.5, font: '600 30px ui-monospace,Menlo,monospace', letterSpacing: '.3em', color: ORANGE_SOFT, textTransform: 'uppercase', opacity: clamp((lt - 1.3) / .3) }}>{line}</div>}
      <div style={{ position: 'relative', marginTop: 50, padding: '22px 46px', borderRadius: 60, background: 'linear-gradient(180deg,#FF8A2A,#F06A0C)', fontFamily: 'IX', fontSize: 34, letterSpacing: '.18em', color: '#140800',
        boxShadow: '0 0 50px rgba(255,120,20,.6)', opacity: pk, transform: `translateY(${(1 - pk) * 30}px)` }}>WARFAREFITNESS.COM</div>
    </AbsoluteFill>
  );
};

/** White flash on each cut. */
export const Flash: React.FC<{ cuts: number[] }> = ({ cuts }) => {
  const f = useCurrentFrame(); let v = 0; cuts.forEach((c) => { v = Math.max(v, 1 - Math.abs(f - c) / 4); });
  return <AbsoluteFill style={{ background: '#fff', opacity: Math.max(0, v) * .6, pointerEvents: 'none' }} />;
};

export { spring, interpolate, Easing, useVideoConfig };
