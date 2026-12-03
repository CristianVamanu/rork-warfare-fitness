import React from 'react';
import { AbsoluteFill, Audio, Img, staticFile, useCurrentFrame } from 'remotion';
import { Backdrop, EndCard, Flash, Fonts, Hook, Mono, ORANGE, Phone, Pill, clamp, easeOut, sceneOpacity } from '../components/brand';

/** A 20 s challenge reel for one programme: hook, cover, real week plan, real set screen, the dare, end card. */
export type ProgrammeChallengeProps = {
  name: string; sub: string; hook: string[]; level: string; goal: string; weeks: number; days: number;
  day1: string; exercise: string; cover: string; weekShot: string; setShot: string; music?: string;
};
export const PROGRAMME_FRAMES = 600;

export const ProgrammeChallenge: React.FC<ProgrammeChallengeProps> = (p) => {
  const f = useCurrentFrame();
  const T = [0, 81, 171, 291, 411, 498, 600];
  const o = (i: number) => sceneOpacity(f, T[i], T[i + 1], 5, i === 5);
  const lt = (i: number) => (f - T[i]) / 30;
  const k1 = easeOut(lt(1) / .7);
  const chips = [p.level, p.goal, `${p.weeks} weeks`, `${p.days} days/wk`];
  return (
    <AbsoluteFill style={{ color: '#fff', fontFamily: 'IX' }}>
      <Fonts /><Backdrop />
      {p.music !== '' && <Audio src={staticFile(p.music || 'audio/bed20.wav')} volume={(fr) => 1 - clamp((fr - 576) / 24)} />}
      <AbsoluteFill style={{ opacity: o(0) }}><Hook lines={p.hook} /></AbsoluteFill>
      <AbsoluteFill style={{ opacity: o(1) }}>
        <Mono top={270}>▲ Warfare // {p.sub}</Mono>
        <div style={{ position: 'absolute', left: 140, top: 380, width: 800, height: 800, borderRadius: 56, overflow: 'hidden', border: '3px solid rgba(255,170,70,.9)',
          boxShadow: '0 0 40px rgba(255,130,20,.75),0 0 140px rgba(255,110,10,.45),0 60px 120px #000', filter: `blur(${(1 - easeOut(lt(1) / .4)) * 18}px)`,
          transform: `perspective(1800px) rotateY(${(1 - k1) * 38 - 4 + lt(1) * 2.6}deg) rotateX(${4 - lt(1) * .8}deg) scale(${.8 + .2 * k1 + .012 * lt(1)})` }}>
          <Img src={staticFile(p.cover)} style={{ width: '100%', height: '100%' }} /></div>
        <div style={{ position: 'absolute', left: 40, right: 40, top: 1240, textAlign: 'center', textTransform: 'uppercase', letterSpacing: '-.03em', lineHeight: 1,
          fontSize: p.name.length > 17 ? 92 : p.name.length > 12 ? 112 : 140, opacity: easeOut((lt(1) - .5) / .45), transform: `translateY(${(1 - easeOut((lt(1) - .5) / .45)) * 40}px)` }}>{p.name}</div>
        <div style={{ position: 'absolute', left: 0, right: 0, top: 1520, textAlign: 'center' }}>
          {chips.map((c, i) => { const kk = easeOut((lt(1) - 1 - i * .16) / .35);
            return <span key={c} style={{ display: 'inline-block', margin: '0 8px', padding: '16px 26px', borderRadius: 50, border: '2px solid rgba(255,150,50,.8)', fontFamily: 'IS', fontSize: 29,
              letterSpacing: '.07em', background: 'rgba(255,120,20,.1)', textTransform: 'uppercase', opacity: kk, transform: `translateY(${(1 - kk) * 24}px)` }}>{c}</span>; })}
        </div>
      </AbsoluteFill>
      <AbsoluteFill style={{ opacity: o(2) }}>
        <Title a="Your week." b="Already planned." />
        <Phone src={p.weekShot} from={T[2]} dur={120} dir={1} pan={60} />
        <Pill top={1790} opacity={easeOut((lt(2) - .9) / .4)}>Day 1 · {p.day1}</Pill>
      </AbsoluteFill>
      <AbsoluteFill style={{ opacity: o(3) }}>
        <Title a="Every set." b="Logged." />
        <Phone src={p.setShot} from={T[3]} dur={120} dir={-1} />
        <Pill top={1790} opacity={easeOut((lt(3) - .9) / .4)}>Real workout · {p.exercise}</Pill>
      </AbsoluteFill>
      <AbsoluteFill style={{ opacity: o(4) }}>
        <Mono top={330}>▲ The challenge</Mono>
        <div style={{ position: 'absolute', left: 0, right: 0, top: 470, textAlign: 'center', textTransform: 'uppercase', fontSize: 132, lineHeight: 1.08, letterSpacing: '-.02em' }}>
          {[`${p.weeks} weeks.`, `${p.days} days a week.`, 'Finish it.'].map((l, i) => { const kk = easeOut((lt(4) - .15 - i * .45) / .3);
            return <div key={l} style={{ color: i === 2 ? ORANGE : '#fff', opacity: kk, transform: `scale(${1.25 - .25 * kk})` }}>{l}</div>; })}
        </div>
        <Dare at={lt(4)} />
      </AbsoluteFill>
      {f >= T[5] && <EndCard from={T[5]} tag={['Day 1', 'starts today.']} line={`${p.name} · in the Warfare Fitness app`} />}
      <Flash cuts={T.slice(1, 6)} />
    </AbsoluteFill>
  );
};

export const Title: React.FC<{ a: string; b: string; top?: number }> = ({ a, b, top = 150 }) => (
  <div style={{ position: 'absolute', left: 0, right: 0, top, textAlign: 'center', textTransform: 'uppercase', fontSize: 100, letterSpacing: '-.02em', lineHeight: 1.04 }}>
    {a}<br /><span style={{ color: ORANGE }}>{b}</span></div>
);

export const Dare: React.FC<{ at: number; text?: [string, string] }> = ({ at, text = ['Comment “IN”', "and tag who's doing it with you"] }) => {
  const k = easeOut((at - 1.5) / .4);
  return (
    <div style={{ position: 'absolute', left: 90, right: 90, top: 1330, padding: '38px 30px', borderRadius: 40, border: `3px solid ${ORANGE}`, background: 'rgba(255,120,20,.12)', textAlign: 'center',
      fontSize: 52, lineHeight: 1.2, textTransform: 'uppercase', boxShadow: '0 0 60px rgba(255,120,20,.45)', opacity: k, transform: `translateY(${(1 - k) * 40}px) scale(${1 + .02 * Math.sin(at * 6)})` }}>
      <span style={{ color: ORANGE }}>{text[0]}</span><br />{text[1]}</div>
  );
};
