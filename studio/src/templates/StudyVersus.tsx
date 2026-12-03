import React from 'react';
import { AbsoluteFill, Audio, staticFile, useCurrentFrame } from 'remotion';
import { Backdrop, EndCard, Flash, Fonts, Hook, Mono, ORANGE, clamp, easeOut, sceneOpacity } from '../components/brand';

/**
 * A versus B, measured: two bars race to a study's real result, the winner is
 * called, then the source. 15 s. Every number must come from the cited paper.
 */
type Side = { label: string; note: string; value: number; display: string };
export type StudyVersusProps = {
  hook: string[]; sub: string; metric: string; a: Side; b: Side; verdict: [string, string]; detail: string; source: string; music?: string;
};
export const VERSUS_FRAMES = 450;

export const StudyVersus: React.FC<StudyVersusProps> = (p) => {
  const f = useCurrentFrame();
  const T = [0, 72, 270, 360, 450];
  const lt = (i: number) => (f - T[i]) / 30;
  const o = (i: number) => sceneOpacity(f, T[i], T[i + 1], 5, i === 3);
  const max = Math.max(p.a.value, p.b.value) || 1;
  const grow = easeOut((lt(1) - .9) / 3.2);
  const done = lt(1) > 4.2;
  const win = p.b.value >= p.a.value ? 1 : 0;
  return (
    <AbsoluteFill style={{ color: '#fff', fontFamily: 'IX' }}>
      <Fonts /><Backdrop />
      {p.music !== '' && <Audio src={staticFile(p.music || 'audio/bed20.wav')} volume={(fr) => 1 - clamp((fr - 426) / 24)} />}
      <AbsoluteFill style={{ opacity: o(0) }}><Hook lines={p.hook} /></AbsoluteFill>
      <AbsoluteFill style={{ opacity: o(1) }}>
        <Mono top={200}>▲ {p.sub}</Mono>
        <div style={{ position: 'absolute', left: 0, right: 0, top: 290, textAlign: 'center', fontSize: 76, textTransform: 'uppercase', letterSpacing: '-.02em' }}>{p.metric}</div>
        {[p.a, p.b].map((s, i) => {
          const k = easeOut((lt(1) - .2 - i * .2) / .4), h = 900 * (s.value / max) * grow, isWin = done && i === win;
          const x = i ? 600 : 150;
          return (
            <React.Fragment key={i}>
              <div style={{ position: 'absolute', left: x, width: 330, top: 470, textAlign: 'center', opacity: k }}>
                <div style={{ fontSize: 50, textTransform: 'uppercase', color: i ? ORANGE : '#fff', lineHeight: 1.05 }}>{s.label}</div>
                <div style={{ fontFamily: 'IS', fontSize: 26, letterSpacing: '.12em', textTransform: 'uppercase', opacity: .75, marginTop: 10 }}>{s.note}</div>
              </div>
              <div style={{ position: 'absolute', left: x + 45, width: 240, bottom: 260, height: h, borderRadius: '26px 26px 8px 8px',
                background: i ? 'linear-gradient(180deg,#FFB060,#F06A0C)' : 'linear-gradient(180deg,#8a8a8a,#3a3a3a)', opacity: k,
                boxShadow: isWin ? '0 0 70px rgba(255,120,20,.7)' : 'none' }} />
              <div style={{ position: 'absolute', left: x, width: 330, bottom: 260 + h + 24, textAlign: 'center', fontSize: 84, opacity: clamp((lt(1) - 1) / .3), color: isWin ? ORANGE : '#fff' }}>
                {grow > .98 ? s.display : Math.round(s.value * grow * 10) / 10}</div>
            </React.Fragment>
          );
        })}
        <div style={{ position: 'absolute', left: 100, right: 100, bottom: 250, height: 4, background: 'rgba(255,255,255,.25)' }} />
      </AbsoluteFill>
      <AbsoluteFill style={{ opacity: o(2) }}>
        <div style={{ position: 'absolute', left: 0, right: 0, top: 560, textAlign: 'center', textTransform: 'uppercase', fontSize: 118, lineHeight: 1.06, letterSpacing: '-.02em' }}>
          {p.verdict.map((l, i) => { const k = easeOut((lt(2) - .1 - i * .3) / .3); return <div key={i} style={{ color: i ? ORANGE : '#fff', opacity: k, transform: `scale(${1.2 - .2 * k})` }}>{l}</div>; })}
        </div>
        <div style={{ position: 'absolute', left: 90, right: 90, top: 1020, textAlign: 'center', fontFamily: 'IS', fontSize: 40, lineHeight: 1.35, opacity: clamp((lt(2) - .9) / .3) }}>{p.detail}</div>
        <Mono top={1300} style={{ fontSize: 26, padding: '0 70px', lineHeight: 1.5, opacity: clamp((lt(2) - 1.3) / .3) }}>{p.source}</Mono>
      </AbsoluteFill>
      {f >= T[3] && <EndCard from={T[3]} tag={['Train with', 'proof.']} line="Follow for more studies" />}
      <Flash cuts={T.slice(1, 4)} />
    </AbsoluteFill>
  );
};
