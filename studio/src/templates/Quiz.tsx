import React from 'react';
import { AbsoluteFill, Audio, staticFile, useCurrentFrame } from 'remotion';
import { Backdrop, EndCard, Flash, Fonts, Hook, Mono, ORANGE, clamp, easeOut, sceneOpacity } from '../components/brand';

/**
 * Quiz reel, 16 s: a question, three answers, a countdown that asks viewers to
 * comment their guess, then the reveal with the reason and its source.
 * Built for comments: people answer before the reveal.
 */
export type QuizProps = {
  hook: string[]; question: string; options: string[]; answer: number; why: string[]; source: string; music?: string;
};
export const QUIZ_FRAMES = 480;

export const Quiz: React.FC<QuizProps> = (p) => {
  const f = useCurrentFrame();
  const T = [0, 60, 300, 390, 480];
  const lt = (i: number) => (f - T[i]) / 30;
  const o = (i: number) => sceneOpacity(f, T[i], T[i + 1], 5, i === 3);
  const reveal = f >= 210; const rk = easeOut((f - 210) / 12);
  const count = Math.max(1, 3 - Math.floor((f - 120) / 30));
  return (
    <AbsoluteFill style={{ color: '#fff', fontFamily: 'IX' }}>
      <Fonts /><Backdrop />
      {p.music !== '' && <Audio src={staticFile(p.music || 'audio/bed20.wav')} volume={(fr) => 1 - clamp((fr - 456) / 24)} />}
      <AbsoluteFill style={{ opacity: o(0) }}><Hook lines={p.hook} size={130} top={720} /></AbsoluteFill>
      <AbsoluteFill style={{ opacity: o(1) }}>
        <Mono top={210}>▲ Warfare // Quiz</Mono>
        <div style={{ position: 'absolute', left: 70, right: 70, top: 300, textAlign: 'center', fontSize: p.question.length > 60 ? 70 : 84, lineHeight: 1.1, letterSpacing: '-.02em',
          opacity: easeOut(lt(1) / .3), transform: `translateY(${(1 - easeOut(lt(1) / .3)) * 30}px)` }}>{p.question}</div>
        {p.options.map((opt, i) => {
          const k = easeOut((lt(1) - .6 - i * .25) / .3), right = i === p.answer;
          const bg = reveal ? (right ? `rgba(255,122,26,${.15 + .35 * rk})` : 'rgba(255,255,255,.03)') : 'rgba(20,12,6,.85)';
          return (
            <div key={i} style={{ position: 'absolute', left: 90, right: 90, top: 820 + i * 210, height: 170, borderRadius: 34, display: 'flex', alignItems: 'center', padding: '0 40px', gap: 30,
              border: `3px solid ${reveal && right ? ORANGE : 'rgba(255,150,50,.45)'}`, background: bg, boxShadow: reveal && right ? `0 0 ${60 * rk}px rgba(255,120,20,.6)` : 'none',
              opacity: k * (reveal && !right ? 1 - .6 * rk : 1), transform: `translateX(${(1 - k) * (i % 2 ? 160 : -160)}px) scale(${reveal && right ? 1 + .04 * rk : 1})` }}>
              <span style={{ width: 90, height: 90, borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 50,
                background: reveal && right ? ORANGE : 'rgba(255,255,255,.08)', color: reveal && right ? '#140800' : '#fff' }}>{'ABC'[i]}</span>
              <span style={{ fontSize: opt.length > 22 ? 44 : 54, textTransform: 'uppercase', lineHeight: 1.05 }}>{opt}</span>
            </div>
          );
        })}
        {!reveal && f >= 120 && (
          <div style={{ position: 'absolute', left: 0, right: 0, top: 1500, textAlign: 'center' }}>
            <div style={{ fontSize: 190, color: ORANGE, lineHeight: 1, transform: `scale(${1.3 - .3 * easeOut(((f - 120) % 30) / 8)})` }}>{count}</div>
            <div style={{ fontFamily: 'IS', fontSize: 38, letterSpacing: '.08em', textTransform: 'uppercase', marginTop: 10 }}>Comment A, B or C</div>
          </div>
        )}
        {reveal && <div style={{ position: 'absolute', left: 0, right: 0, top: 1540, textAlign: 'center', fontSize: 92, color: ORANGE, opacity: rk, transform: `scale(${1.3 - .3 * rk})` }}>ANSWER: {'ABC'[p.answer]}</div>}
      </AbsoluteFill>
      <AbsoluteFill style={{ opacity: o(2) }}>
        <Mono top={330}>▲ Why</Mono>
        <div style={{ position: 'absolute', left: 80, right: 80, top: 450, textAlign: 'center', textTransform: 'uppercase' }}>
          {p.why.map((l, i) => { const k = easeOut((lt(2) - .1 - i * .35) / .3);
            return <div key={i} style={{ fontSize: i === 0 ? 96 : 60, lineHeight: 1.12, marginBottom: 26, color: i === 0 ? ORANGE : '#fff', opacity: k, transform: `translateY(${(1 - k) * 30}px)` }}>{l}</div>; })}
        </div>
        <Mono top={1560} style={{ fontSize: 26, opacity: clamp((lt(2) - 1.2) / .3), padding: '0 70px', lineHeight: 1.5 }}>{p.source}</Mono>
      </AbsoluteFill>
      {f >= T[3] && <EndCard from={T[3]} tag={['Got it right?', 'Follow for more.']} line="Warfare Fitness · train with proof" />}
      <Flash cuts={[T[1], 210, T[2], T[3]]} />
    </AbsoluteFill>
  );
};
