import React from 'react';
import { AbsoluteFill, Audio, Img, spring, staticFile, useCurrentFrame, Easing } from 'remotion';
import { Fonts } from '../components/brand';
import { Limb, Pill, Cell, Face, Scientist, INK } from './LegPumpPro';
import walkW from '../../data/ex_walk_words.json';
import sleepW from '../../data/ex_sleep_words.json';
import gripW from '../../data/ex_grip_words.json';

type Words = [string, number, number][];
const FPS = 30;
const SKIN = '#FFFFFF', SKIN2 = '#EFE7DC', OR = '#F59E0B', ORD = '#D97706', ART = '#E5484D', VEIN = '#4A7BF7', MUS = '#F1777A', MUS2 = '#DC5A5E',
  GREEN = '#22C55E', GREEND = '#15803D', SKY1 = '#FFF7EA', SKY2 = '#FFE4BC', FLOOR = '#F6C887', FLOOR2 = '#E8AE62', WOOD = '#B9733B', FAT = '#FCD34D', PURP = '#7C3AED';
const ease = Easing.bezier(0.45, 0, 0.2, 1);
const cl = (x: number) => Math.max(0, Math.min(1, x));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const ramp = (f: number, a: number, d: number) => ease(cl((f - a) / d));

function timing(W: Words) {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9-]/g, '');
  const find = (w: string, from = 0) => { for (let i = from; i < W.length; i++) if (norm(W[i][0]) === w) return i; throw new Error('word ' + w); };
  const t = (i: number) => Math.round(W[i][1] * FPS);
  const at = (w: string, after?: string) => t(find(w, after ? find(after) : 0));
  const end = Math.round((W[W.length - 1][2] + 0.25) * FPS);
  return { at, end, total: end + 75 };
}

/** Captions, 2-3 words, current word highlighted. */
const Captions: React.FC<{ f: number; W: Words }> = ({ f, W }) => {
  const s = f / FPS;
  let i = W.findIndex(([, a, b]) => s >= a - 0.05 && s < b + 0.25);
  if (i < 0) { const prev = W.findIndex(([, a]) => a > s) - 1; if (prev < 0 || s - W[prev][2] > 0.6) return null; i = prev; }
  let g0 = i; while (g0 > 0 && i - g0 < 2 && !/[.,?!]$/.test(W[g0 - 1][0])) g0--;
  const grp: number[] = []; for (let k = g0; k < W.length && grp.length < 3; k++) { grp.push(k); if (/[.,?!]$/.test(W[k][0]) && k >= i) break; }
  const k = spring({ frame: f - Math.round(W[g0][1] * FPS), fps: FPS, config: { damping: 14, stiffness: 220 } });
  return (
    <div style={{ position: 'absolute', left: 30, right: 30, top: 1560, textAlign: 'center', fontFamily: 'IX', fontSize: 88, lineHeight: 1.05, textTransform: 'uppercase', transform: `scale(${0.85 + 0.15 * k})` }}>
      {grp.map((j) => (
        <span key={j} style={{ display: 'inline-block', margin: '0 12px', color: j === i ? '#FFB020' : '#fff', WebkitTextStroke: `10px ${INK}`, paintOrder: 'stroke fill', textShadow: '0 6px 0 rgba(31,26,23,.25)' }}>
          {W[j][0].replace(/[,]$/, '')}
        </span>
      ))}
    </div>
  );
};

const Shell: React.FC<{ f: number; W: Words; audio: string; end: number; cite: string; children: React.ReactNode }> = ({ f, W, audio, end, cite, children }) => (
  <AbsoluteFill style={{ background: `linear-gradient(180deg, ${SKY1} 0%, ${SKY2} 70%)`, fontFamily: 'IX' }}>
    <Fonts />
    <Audio src={staticFile(audio)} />
    <Audio src={staticFile('audio/bed20.wav')} volume={0.08} loop />
    <div style={{ position: 'absolute', left: -160, top: -200, width: 700, height: 700, borderRadius: '50%', background: 'radial-gradient(circle,#FFD58A88,transparent 66%)' }} />
    <div style={{ position: 'absolute', right: -220, top: 380, width: 760, height: 760, borderRadius: '50%', background: 'radial-gradient(circle,#FFC46A44,transparent 66%)' }} />
    <svg viewBox="0 0 1080 1920" style={{ position: 'absolute', inset: 0 }}>{children}</svg>
    {f < end && <Captions f={f} W={W} />}
    <AbsoluteFill style={{ opacity: cl((f - end) / 10), alignItems: 'center', justifyContent: 'center', flexDirection: 'column', background: `linear-gradient(180deg, ${SKY1}, ${SKY2})` }}>
      <Img src={staticFile('brand/logo-wf-light.webp')} style={{ width: 760 }} />
      <div style={{ marginTop: 60, fontSize: 86, textAlign: 'center', lineHeight: 1.05, color: INK }}>TRAIN WITH<br /><span style={{ color: ORD }}>PROOF.</span></div>
      <div style={{ marginTop: 40, fontFamily: 'IS', fontSize: 28, color: '#7A5A2A' }}>{cite}</div>
      <div style={{ marginTop: 40, padding: '22px 46px', borderRadius: 60, background: OR, color: '#fff', fontSize: 34, letterSpacing: '.16em', border: `5px solid ${INK}` }}>FOLLOW FOR MORE</div>
    </AbsoluteFill>
  </AbsoluteFill>
);

/** Scene window: fade + slight rise. */
const Scene: React.FC<{ f: number; a: number; b: number; children: React.ReactNode }> = ({ f, a, b, children }) => {
  if (f < a - 1 || f > b + 1) return null;
  const k = cl((f - a) / 8) * (1 - cl((f - (b - 8)) / 8));
  const y = (1 - ease(cl((f - a) / 12))) * 40;
  return <g opacity={k} transform={`translate(0 ${y})`}>{children}</g>;
};
const Floor: React.FC<{ y?: number }> = ({ y = 1395 }) => (<><rect x={-100} y={y} width={1300} height={700} fill={FLOOR} /><rect x={-100} y={y} width={1300} height={12} fill={FLOOR2} /></>);
const pop = (f: number, a: number) => { const k = spring({ frame: f - a, fps: FPS, config: { damping: 10, stiffness: 180 } }); return f < a ? 0 : k; };
const Pop: React.FC<{ f: number; a: number; x: number; y: number; children: React.ReactNode }> = ({ f, a, x, y, children }) => (
  <g transform={`translate(${x} ${y}) scale(${pop(f, a)})`} opacity={f < a ? 0 : 1}>{children}</g>
);
const Arrow: React.FC<{ color: string; up?: boolean; s?: number }> = ({ color, up = true, s = 1 }) => (
  <g transform={`scale(${s}) rotate(${up ? 0 : 180})`}><path d="M 0 -120 L 60 -40 L 24 -40 L 24 110 L -24 110 L -24 -40 L -60 -40 Z" fill={color} stroke={INK} strokeWidth={7} strokeLinejoin="round" /></g>
);
const Sugar: React.FC<{ x: number; y: number; s?: number; r?: number }> = ({ x, y, s = 26, r = 0 }) => (
  <g transform={`translate(${x} ${y}) rotate(${r})`}><rect x={-s / 2} y={-s / 2} width={s} height={s} rx={5} fill="#fff" stroke={INK} strokeWidth={4} />
    <circle cx={-s / 5} cy={-s / 5} r={2.5} fill="#C9BBA6" /><circle cx={s / 5} cy={s / 6} r={2.5} fill="#C9BBA6" /></g>
);

/** A standing person, feet at (0,0). walk: phase in radians or null. */
const Person: React.FC<{ f: number; x: number; y: number; s?: number; walk?: number | null; mood?: 'calm' | 'happy' | 'focus'; arms?: 'down' | 'up' | 'carry' | 'hang' | 'lift'; tint?: string; flip?: boolean }> = ({ f, x, y, s = 1, walk = null, mood = 'calm', arms = 'down', tint = SKIN, flip }) => {
  const sw = walk === null ? 0 : Math.sin(walk) * 34;
  const bob = walk === null ? 0 : Math.abs(Math.cos(walk)) * -10;
  const blink = Math.max(0, 1 - Math.abs(((f % 110) - 55) / 3));
  const sh: [number, number] = [0, -440];
  const hand = (side: number): [number, number] => arms === 'up' || arms === 'hang' ? [side * 70, -720] : arms === 'carry' ? [side * 95, -200] : arms === 'lift' ? [side * 120, -660] : [side * 40 - sw * side * 1.2, -230];
  return (
    <g transform={`translate(${x} ${y + bob}) scale(${flip ? -s : s} ${s})`}>
      <ellipse cx={0} cy={6} rx={120} ry={14} fill="#00000018" />
      <Limb a={[-22, -250]} b={[-22 - sw, -30]} w={78} fill={SKIN2} />
      <ellipse cx={-2 - sw} cy={-16} rx={56} ry={18} fill={INK} />
      <path d="M -82 -240 C -100 -350 -90 -460 -40 -500 C -10 -520 40 -520 60 -500 C 100 -460 104 -350 84 -240 Z" fill={tint} stroke={INK} strokeWidth={7} strokeLinejoin="round" />
      <path d="M -60 -280 C -74 -360 -66 -430 -36 -470" stroke={SKIN2} strokeWidth={12} fill="none" strokeLinecap="round" />
      <Limb a={[22, -250]} b={[22 + sw, -30]} w={78} />
      <ellipse cx={42 + sw} cy={-16} rx={56} ry={18} fill={INK} />
      <circle cx={0} cy={-610} r={100} fill={SKIN} stroke={INK} strokeWidth={7} />
      <Face x={-22} y={-610} mood={mood} blink={blink} look={0.3} />
      <Limb a={[sh[0] - 20, sh[1]]} b={hand(-1)} w={46} />
      <Limb a={[sh[0] + 20, sh[1]]} b={hand(1)} w={46} />
      <circle cx={hand(1)[0]} cy={hand(1)[1]} r={26} fill={SKIN} stroke={INK} strokeWidth={6} />
    </g>
  );
};

// ═════════════════════════ 1. WALK AFTER MEALS ═════════════════════════
const WT = timing(walkW as Words);
export const WALK_FRAMES = WT.total;
const Sofa: React.FC = () => (
  <g>
    <rect x={120} y={1060} width={720} height={260} rx={50} fill="#6D8BE8" stroke={INK} strokeWidth={8} />
    <rect x={120} y={860} width={720} height={240} rx={60} fill="#5B79D6" stroke={INK} strokeWidth={8} />
    <rect x={70} y={980} width={130} height={340} rx={50} fill="#6D8BE8" stroke={INK} strokeWidth={8} />
    <rect x={760} y={980} width={130} height={340} rx={50} fill="#6D8BE8" stroke={INK} strokeWidth={8} />
    <rect x={150} y={1320} width={30} height={70} fill={INK} /><rect x={780} y={1320} width={30} height={70} fill={INK} />
  </g>
);
const SugarChart: React.FC<{ f: number; a: number; walk: number; bars: number; standK: number }> = ({ f, a, walk, bars, standK }) => {
  const k = ramp(f, a, 40);
  const curve = (h: number) => { const pts: string[] = []; for (let i = 0; i <= 40; i++) { const x = i / 40; const y = h * Math.exp(-((x - 0.32) ** 2) / 0.03); pts.push(`${80 + x * 680},${560 - y * 380}`); } return 'M ' + pts.join(' L '); };
  return (
    <g transform="translate(120 360)">
      <rect x={0} y={0} width={840} height={660} rx={40} fill="#FFFDF8" stroke={INK} strokeWidth={7} />
      <line x1={80} y1={80} x2={80} y2={560} stroke={INK} strokeWidth={6} /><line x1={80} y1={560} x2={780} y2={560} stroke={INK} strokeWidth={6} />
      <text x={100} y={70} fontFamily="IX" fontSize={28} fill={INK}>BLOOD SUGAR</text>
      <text x={780} y={610} textAnchor="end" fontFamily="IX" fontSize={26} fill={INK}>TIME AFTER MEAL →</text>
      <path d={curve(1)} stroke={ART} strokeWidth={14} fill="none" strokeLinecap="round" strokeDasharray={1400} strokeDashoffset={1400 * (1 - k)} />
      <path d={curve(0.55)} stroke={GREEN} strokeWidth={14} fill="none" strokeLinecap="round" strokeDasharray={1400} strokeDashoffset={1400 * (1 - walk)} />
      <g opacity={k}><Pill x={460} y={150} text="SITTING" color={ART} /></g>
      <g opacity={walk}><Pill x={560} y={380} text="2-5 MIN WALK" color={GREEND} bg="#DCFCE7" /></g>
      {bars > 0 && (
        <g transform="translate(0 700)">
          {[['SIT', 1, ART], ['STAND', 0.8, OR], ['WALK', 0.55, GREEN]].map(([l, h, c], i) => {
            const show = i === 2 ? standK : bars;
            return (
              <g key={i as number} transform={`translate(${130 + i * 270} 0)`} opacity={cl(show * 2)}>
                <rect x={0} y={260 - 240 * (h as number) * show} width={160} height={240 * (h as number) * show} rx={14} fill={c as string} stroke={INK} strokeWidth={6} />
                <text x={80} y={310} textAnchor="middle" fontFamily="IX" fontSize={34} fill={INK}>{l as string}</text>
              </g>
            );
          })}
          <text x={420} y={-10} textAnchor="middle" fontFamily="IX" fontSize={26} fill={INK} opacity={bars}>SUGAR SPIKE</text>
        </g>
      )}
    </g>
  );
};
export const ExplainerWalk: React.FC = () => {
  const f = useCurrentFrame(); const { at, end } = WT;
  const S1 = 0, S2 = at('when') - 6, S3 = at('your', 'blood') - 6, S4 = at('a', 'working') - 6, S5 = at('researchers') - 6, S6 = at('so', 'more') - 6;
  const slump = ramp(f, 6, 14);
  return (
    <Shell f={f} W={walkW as Words} audio="audio/ex_a.wav" end={end} cite="Buffey et al. 2022 · Sports Medicine">
      <Scene f={f} a={S1} b={S2}>
        <Floor />
        <rect x={60} y={300} width={300} height={220} rx={16} fill="#BFE3FF" stroke={INK} strokeWidth={7} /><line x1={210} y1={300} x2={210} y2={520} stroke={INK} strokeWidth={6} />
        <Sofa />
        {/* person flopping onto the sofa, plate in hand */}
        <g transform={`translate(${lerp(240, 0, slump)} ${lerp(-120, 0, slump)}) rotate(${lerp(0, -8, slump)} 480 1100)`}>
          <Limb a={[420, 1080]} b={[700, 1110]} w={84} /><Limb a={[700, 1110]} b={[740, 1370]} w={70} />
          <ellipse cx={770} cy={1380} rx={58} ry={18} fill={INK} />
          <path d="M 330 1100 C 300 980 320 860 380 820 C 420 800 470 806 490 840 C 520 900 510 1010 470 1100 Z" fill={SKIN} stroke={INK} strokeWidth={7} />
          <circle cx={420} cy={700} r={100} fill={SKIN} stroke={INK} strokeWidth={7} />
          <Face x={420} y={700} mood="calm" blink={0} look={0.5} />
          <Limb a={[440, 880]} b={[600, 960]} w={46} />
          <ellipse cx={640} cy={958} rx={90} ry={22} fill="#fff" stroke={INK} strokeWidth={6} />
          <ellipse cx={640} cy={948} rx={50} ry={14} fill={OR} stroke={INK} strokeWidth={4} />
        </g>
        <Pop f={f} a={at('dont') - 2} x={830} y={600}>
          <circle r={110} fill={ART} stroke={INK} strokeWidth={8} /><path d="M -46 -46 L 46 46 M 46 -46 L -46 46" stroke="#fff" strokeWidth={22} strokeLinecap="round" />
        </Pop>
      </Scene>
      <Scene f={f} a={S2} b={S3}>
        {/* vessel close-up flooding with sugar */}
        <g transform="translate(540 820)">
          <clipPath id="vw"><circle r={420} /></clipPath>
          <g clipPath="url(#vw)">
            <rect x={-420} y={-420} width={840} height={840} fill="#FDE2E2" />
            <rect x={-420} y={-180} width={840} height={360} fill="#F7B4B4" stroke={INK} strokeWidth={7} />
            {Array.from({ length: 9 }, (_, i) => <Cell key={i} x={((i * 120 + (f - S2) * 6) % 960) - 480} y={-110 + (i % 3) * 110} r={34} rot={i * 40} />)}
            {Array.from({ length: 16 }, (_, i) => { const k = cl((f - S2 - i * 3) / 20); return <g key={'s' + i} opacity={k}><Sugar x={((i * 61 + (f - S2) * 6) % 960) - 480} y={-140 + ((i * 53) % 280)} s={34} r={i * 23} /></g>; })}
          </g>
          <circle r={420} fill="none" stroke={INK} strokeWidth={10} />
          <Pill x={-180} y={-430} text="BLOOD" color={ART} />
          <Pop f={f} a={at('sugar', 'when') - 2} x={200} y={-430}><Pill x={0} y={0} text="SUGAR" /></Pop>
        </g>
      </Scene>
      <Scene f={f} a={S3} b={S4}>
        {(() => {
          const work = f >= at('working') - 4; const sq = work ? Math.max(0, Math.sin((f - S3) * 0.35)) : 0;
          return (
            <g transform="translate(540 860)">
              <path d={`M -300 -380 C ${-380 - sq * 30} -120 ${-380 - sq * 30} 140 -300 380 L 300 380 C ${380 + sq * 30} 140 ${380 + sq * 30} -120 300 -380 Z`} fill={MUS} stroke={INK} strokeWidth={9} />
              {Array.from({ length: 9 }, (_, i) => <path key={i} d={`M ${-240 + i * 60} -370 C ${-260 + i * 60 - sq * 20} -100 ${-260 + i * 60 - sq * 20} 100 ${-240 + i * 60} 370`} stroke={MUS2} strokeWidth={5} fill="none" opacity={0.7} />)}
              {/* sugar being pulled in */}
              {Array.from({ length: 10 }, (_, i) => { const p = work ? cl(((f - at('working') + i * 7) % 60) / 60) : 0; const sx = (i % 2 ? 1 : -1) * lerp(520, 140, p); return <g key={i} opacity={work ? 1 - p * 0.8 : 1}><Sugar x={sx} y={-300 + i * 64} s={34} r={i * 30 + f * 2} /></g>; })}
              <Pill x={0} y={-450} text="MUSCLE" color={MUS2} />
              <g opacity={work ? 1 : 0}><Pill x={0} y={460} text="WORKING = SOAKING SUGAR" color={GREEND} bg="#DCFCE7" /></g>
              <g opacity={work ? 0 : ramp(f, at('only') - 4, 6)}><Pill x={0} y={460} text="RESTING = NOT MUCH" color={ART} /></g>
            </g>
          );
        })()}
      </Scene>
      <Scene f={f} a={S4} b={S5}>
        <Floor y={1300} />
        <Person f={f} x={lerp(220, 640, cl((f - S4) / (S5 - S4)))} y={1310} s={1.2} walk={f * 0.3} mood="happy" />
        {/* sponge legs: dots on the legs, sugar pulled in */}
        <Pop f={f} a={at('sponge') - 2} x={830} y={520}>
          <rect x={-130} y={-90} width={260} height={180} rx={34} fill={FAT} stroke={INK} strokeWidth={8} />
          {[[-70, -30], [10, -50], [70, 20], [-30, 40], [40, 60]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r={16} fill="#E0A800" stroke={INK} strokeWidth={4} />)}
          <Pill x={0} y={140} text="LEGS = SPONGE" />
        </Pop>
        {Array.from({ length: 8 }, (_, i) => { const p = cl(((f - at('pulling') + i * 8) % 50) / 50); return f > at('pulling') - 4 ? <g key={i} opacity={1 - p}><Sugar x={lerp(200 + i * 90, lerp(220, 640, cl((f - S4) / (S5 - S4))) * 1, p)} y={lerp(700 + (i % 3) * 120, 1120, p)} s={30} r={f * 3 + i * 20} /></g> : null; })}
      </Scene>
      <Scene f={f} a={S5} b={S6}>
        {f < at('even') - 4 ? (
          <g>
            <Scientist f={f} x={540} y={760} s={1.4} />
            {[0, 1, 2, 3].map((i) => <Pop key={i} f={f} a={at('pooled') + i * 4} x={170 + i * 30} y={1160 - i * 26}><rect x={-90} y={-60} width={180} height={120} rx={8} fill="#fff" stroke={INK} strokeWidth={6} /><line x1={-60} y1={-20} x2={60} y2={-20} stroke={INK} strokeWidth={5} /><line x1={-60} y1={10} x2={30} y2={10} stroke={INK} strokeWidth={5} /></Pop>)}
            <Pop f={f} a={at('studies') - 2} x={190} y={940}><Pill x={0} y={0} text="MANY STUDIES" /></Pop>
          </g>
        ) : (
          <SugarChart f={f} a={at('even') - 4} walk={ramp(f, at('walking', 'light') - 4, 30)} bars={ramp(f, at('standing') - 4, 10)} standK={ramp(f, at('walking', 'little') - 4, 10)} />
        )}
      </Scene>
      <Scene f={f} a={S6} b={end}>
        <Floor />
        <rect x={80} y={980} width={440} height={30} rx={8} fill={WOOD} stroke={INK} strokeWidth={6} />
        <rect x={110} y={1008} width={26} height={390} fill={WOOD} stroke={INK} strokeWidth={5} /><rect x={464} y={1008} width={26} height={390} fill={WOOD} stroke={INK} strokeWidth={5} />
        <ellipse cx={300} cy={968} rx={100} ry={20} fill="#fff" stroke={INK} strokeWidth={5} />
        <Person f={f} x={lerp(560, 1180, ramp(f, at('take') - 6, 60))} y={1400} s={1.15} walk={f >= at('take') - 6 ? f * 0.32 : null} mood="happy" />
        <Pop f={f} a={at('walk', 'short') - 4} x={300} y={600}><Pill x={0} y={0} text="WALK AFTER EATING" color={GREEND} bg="#DCFCE7" s={1.3} /></Pop>
      </Scene>
    </Shell>
  );
};

// ═════════════════════════ 2. SLEEP ═════════════════════════
const ST = timing(sleepW as Words);
export const SLEEP_FRAMES = ST.total;
const Bed: React.FC<{ f: number; x: number; y: number; s?: number; awake?: boolean; label?: string; tone?: string }> = ({ f, x, y, s = 1, awake, label, tone = INK }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <rect x={-300} y={-40} width={600} height={160} rx={20} fill={WOOD} stroke={INK} strokeWidth={8} />
    <rect x={-320} y={-200} width={60} height={360} rx={20} fill={WOOD} stroke={INK} strokeWidth={8} />
    <rect x={-270} y={-90} width={560} height={70} rx={30} fill="#fff" stroke={INK} strokeWidth={7} />
    <ellipse cx={-180} cy={-120} rx={80} ry={40} fill="#fff" stroke={INK} strokeWidth={7} />
    <circle cx={-160} cy={-180} r={70} fill={SKIN} stroke={INK} strokeWidth={7} />
    {awake ? (<g><circle cx={-130} cy={-196} r={10} fill={INK} /><circle cx={-178} cy={-196} r={10} fill={INK} /><path d="M -170 -150 L -130 -152" stroke={INK} strokeWidth={6} strokeLinecap="round" /></g>)
      : (<g><path d="M -190 -194 q 12 10 24 0 M -142 -194 q 12 10 24 0" stroke={INK} strokeWidth={6} fill="none" strokeLinecap="round" /><path d="M -168 -150 q 14 8 28 0" stroke={INK} strokeWidth={5} fill="none" strokeLinecap="round" /></g>)}
    <path d="M -120 -110 C 0 -170 200 -150 290 -100 L 290 -20 L -120 -20 Z" fill="#7FA6F5" stroke={INK} strokeWidth={7} strokeLinejoin="round" />
    {!awake && [0, 1, 2].map((i) => { const p = ((f / 40 + i / 3) % 1); return <text key={i} x={-90 + p * 80} y={-260 - p * 120} fontFamily="IX" fontSize={40 + i * 8} fill={VEIN} opacity={1 - p}>Z</text>; })}
    {label && <Pill x={0} y={190} text={label} color={tone} s={1.1} />}
  </g>
);
const Moon: React.FC<{ x: number; y: number; r?: number }> = ({ x, y, r = 70 }) => (
  <g transform={`translate(${x} ${y})`}><circle r={r} fill="#FDE68A" stroke={INK} strokeWidth={7} /><circle cx={r * 0.45} cy={-r * 0.25} r={r * 0.85} fill={SKY1} /></g>
);
const Body: React.FC<{ f: number; x: number; fat: number; mus: number; label: string; tone: string }> = ({ f, x, fat, mus, label, tone }) => (
  <g transform={`translate(${x} 0)`}>
    <Person f={f} x={0} y={1300} s={0.95} mood="calm" />
    <g transform="translate(-120 430)">
      <text x={-10} y={-20} fontFamily="IX" fontSize={30} fill={INK}>LOST</text>
      <rect x={0} y={0} width={260 * fat} height={54} rx={12} fill={FAT} stroke={INK} strokeWidth={5} />
      <text x={12 + 260 * fat} y={38} fontFamily="IX" fontSize={26} fill={INK}>FAT</text>
      <rect x={0} y={74} width={Math.max(4, 260 * mus)} height={54} rx={12} fill={MUS} stroke={INK} strokeWidth={5} />
      <text x={12 + Math.max(4, 260 * mus)} y={112} fontFamily="IX" fontSize={26} fill={INK}>MUSCLE</text>
    </g>
    <Pill x={0} y={1390} text={label} color={tone} />
  </g>
);
export const ExplainerSleep: React.FC = () => {
  const f = useCurrentFrame(); const { at, end } = ST;
  const S2 = at('scientists') - 6, S3 = at('one', 'weeks') - 6, S4 = at('both') - 6, S6 = at('less', 'muscle') - 6, S7 = at('same', 'fat') - 6, S8 = at('want') - 6;
  const res = ramp(f, at('but', 'weight') - 4, 30);
  return (
    <Shell f={f} W={sleepW as Words} audio="audio/ex_b.wav" end={end} cite="Nedeltcheva et al. 2010 · Annals of Internal Medicine">
      <Scene f={f} a={0} b={S2}>
        <Moon x={860} y={360} />
        <Bed f={f} x={560} y={1100} s={1.2} awake />
        <g transform={`translate(300 820) rotate(-12)`}><rect x={-34} y={-60} width={68} height={120} rx={12} fill={INK} /><rect x={-26} y={-50} width={52} height={96} rx={6} fill="#BFE3FF" /></g>
        <circle cx={300} cy={820} r={150} fill="#BFE3FF" opacity={0.25} />
        <Pop f={f} a={at('wrong') - 2} x={540} y={560}>
          <rect x={-150} y={-80} width={300} height={140} rx={24} fill="#fff" stroke={INK} strokeWidth={7} />
          <text x={0} y={-10} textAnchor="middle" fontFamily="IX" fontSize={34} fill={INK}>WEIGHT LOST</text>
          <text x={0} y={40} textAnchor="middle" fontFamily="IX" fontSize={40} fill={ART}>? ? ?</text>
        </Pop>
      </Scene>
      <Scene f={f} a={S2} b={S3}>
        <Scientist f={f} x={300} y={760} s={1.1} />
        {[0, 1].map((i) => <Pop key={i} f={f} a={at('exact') + i * 5} x={760} y={620 + i * 300}>
          <ellipse rx={150} ry={40} fill="#fff" stroke={INK} strokeWidth={7} /><ellipse cx={-40} cy={-14} rx={46} ry={18} fill={GREEN} stroke={INK} strokeWidth={4} /><ellipse cx={40} cy={-14} rx={40} ry={16} fill={OR} stroke={INK} strokeWidth={4} />
        </Pop>)}
        <Pop f={f} a={at('diet') - 2} x={760} y={790}><text textAnchor="middle" y={20} fontFamily="IX" fontSize={70} fill={INK}>=</text></Pop>
        <Pop f={f} a={at('two', 'for') - 2} x={760} y={1230}><Pill x={0} y={0} text="2 WEEKS" bg="#FFE8B8" s={1.3} /></Pop>
      </Scene>
      <Scene f={f} a={S3} b={S4}>
        <Moon x={540} y={300} r={60} />
        <g opacity={ramp(f, S3, 8)}><Bed f={f} x={560} y={700} s={0.85} label="8.5 HOURS" tone={GREEND} /></g>
        <g opacity={ramp(f, at('other') - 4, 8)}><Bed f={f} x={560} y={1220} s={0.85} awake label="5.5 HOURS" tone={ART} /></g>
      </Scene>
      <Scene f={f} a={S4} b={S6}>
        {f < at('but', 'weight') - 4 ? (
          [0, 1].map((i) => <Pop key={i} f={f} a={S4 + i * 4} x={300 + i * 480} y={900}>
            <rect x={-150} y={-60} width={300} height={140} rx={30} fill="#E5E7EB" stroke={INK} strokeWidth={8} />
            <circle cx={0} cy={0} r={40} fill="#fff" stroke={INK} strokeWidth={6} /><line x1={0} y1={0} x2={-26} y2={-22} stroke={ART} strokeWidth={6} strokeLinecap="round" />
            <g transform="translate(0 -230)"><Arrow color={GREEN} up={false} s={0.8} /></g>
            <Pill x={0} y={150} text={i ? '5.5 H' : '8.5 H'} color={i ? ART : GREEND} />
          </Pop>)
        ) : (
          <g>
            <Body f={f} x={290} fat={0.85 * res} mus={0.15 * res} label="8.5 H SLEEP" tone={GREEND} />
            <Body f={f} x={790} fat={0.4 * res} mus={0.6 * res} label="5.5 H SLEEP" tone={ART} />
          </g>
        )}
      </Scene>
      <Scene f={f} a={S6} b={S7}>
        {/* hunger hormones and fat clinging */}
        <g transform="translate(540 760)">
          <ellipse rx={260} ry={200} fill="#F9A8B8" stroke={INK} strokeWidth={8} />
          <path d="M -120 -20 q 30 -30 60 0 q 30 30 60 0 q 30 -30 60 0" stroke={INK} strokeWidth={8} fill="none" strokeLinecap="round" transform={`translate(0 ${Math.sin(f * 0.6) * 6})`} />
          <Pill x={0} y={-250} text="HUNGER HORMONES ↑" color={ART} s={1.1} />
          {Array.from({ length: 6 }, (_, i) => { const p = ((f / 30 + i / 6) % 1); return <circle key={i} cx={-200 + i * 80} cy={-200 - p * 200} r={18} fill={PURP} stroke={INK} strokeWidth={4} opacity={1 - p} />; })}
        </g>
        <Pop f={f} a={at('cling') - 3} x={540} y={1200}>
          <ellipse rx={170} ry={130} fill={FAT} stroke={INK} strokeWidth={8} />
          <circle cx={-50} cy={-20} r={12} fill={INK} /><circle cx={50} cy={-20} r={12} fill={INK} /><path d="M -30 40 q 30 20 60 0" stroke={INK} strokeWidth={6} fill="none" />
          <Limb a={[-160, 0]} b={[-240, -120]} w={34} fill={FAT} /><Limb a={[160, 0]} b={[240, -120]} w={34} fill={FAT} />
          <Pill x={0} y={190} text="FAT HOLDS ON" color={ORD} />
        </Pop>
      </Scene>
      <Scene f={f} a={S7} b={S8}>
        {[['FOOD', '=', GREEND], ['EFFORT', '=', GREEND], ['SLEEP', '≠', ART]].map(([l, s, c], i) => (
          <Pop key={i} f={f} a={at(i === 2 ? 'different' : 'same', i === 0 ? 'fat' : i === 1 ? 'food' : undefined) - 3} x={540} y={560 + i * 300}>
            <rect x={-330} y={-100} width={660} height={200} rx={40} fill="#FFFDF8" stroke={INK} strokeWidth={8} />
            <text x={-260} y={26} fontFamily="IX" fontSize={80} fill={INK}>{l as string}</text>
            <circle cx={230} cy={0} r={70} fill={c as string} stroke={INK} strokeWidth={6} />
            <text x={230} y={30} textAnchor="middle" fontFamily="IX" fontSize={90} fill="#fff">{s as string}</text>
          </Pop>
        ))}
      </Scene>
      <Scene f={f} a={S8} b={end}>
        <Moon x={820} y={380} />
        {[[200, 300], [420, 220], [640, 420], [300, 520]].map(([x, y], i) => <text key={i} x={x} y={y} fontSize={40} fill="#F59E0B" opacity={0.5 + 0.5 * Math.sin(f * 0.2 + i)}>✦</text>)}
        <Bed f={f} x={560} y={1150} s={1.2} />
        <Pop f={f} a={at('protect') - 3} x={540} y={700}><Pill x={0} y={0} text="PROTECT YOUR SLEEP" color={GREEND} bg="#DCFCE7" s={1.4} /></Pop>
      </Scene>
    </Shell>
  );
};

// ═════════════════════════ 3. GRIP ═════════════════════════
const GT = timing(gripW as Words);
export const GRIP_FRAMES = GT.total;
const Fist: React.FC<{ sq: number }> = ({ sq }) => (
  <g transform={`scale(${1 - sq * 0.06} ${1 + sq * 0.03})`}>
    <rect x={-80} y={140} width={160} height={260} rx={40} fill={SKIN} stroke={INK} strokeWidth={9} />
    <rect x={-170} y={-150} width={330} height={320} rx={90} fill={SKIN} stroke={INK} strokeWidth={9} />
    {[0, 1, 2, 3].map((i) => <rect key={i} x={-160 + i * 78} y={-190} width={86} height={140} rx={40} fill={SKIN} stroke={INK} strokeWidth={8} />)}
    <path d="M -180 40 C -120 -20 -20 -40 60 -10 C 90 0 90 50 50 60 C -20 70 -120 90 -180 120" fill={SKIN} stroke={INK} strokeWidth={8} strokeLinejoin="round" />
    <path d="M -140 140 C -80 160 40 160 120 130" stroke={SKIN2} strokeWidth={12} fill="none" strokeLinecap="round" />
  </g>
);
const Globe: React.FC<{ f: number; pins: number }> = ({ f, pins }) => {
  const rot = (f * 1.2) % 360;
  return (
    <g>
      <circle r={300} fill="#7DB8F7" stroke={INK} strokeWidth={9} />
      <clipPath id="gl"><circle r={296} /></clipPath>
      <g clipPath="url(#gl)">
        {[0, 1].map((k) => <g key={k} transform={`translate(${((-rot * 3) % 1200) + k * 1200} 0)`}>
          <path d="M -380 -160 C -300 -240 -180 -200 -160 -120 C -140 -40 -240 0 -260 80 C -280 160 -380 120 -400 40 Z" fill="#7AD38A" stroke={INK} strokeWidth={6} />
          <path d="M -40 -220 C 60 -260 180 -200 160 -120 C 140 -60 60 -80 40 -20 C 20 60 100 120 60 200 C 20 260 -60 200 -60 120 C -60 40 -120 -40 -40 -220 Z" fill="#7AD38A" stroke={INK} strokeWidth={6} />
          <path d="M 260 -180 C 380 -220 520 -160 480 -60 C 450 20 340 0 300 -60 Z" fill="#7AD38A" stroke={INK} strokeWidth={6} />
        </g>)}
      </g>
      {Array.from({ length: 17 }, (_, i) => { const a = i * 2.4, r = 60 + (i * 37) % 220; const k = cl(pins * 17 - i); return <g key={i} transform={`translate(${Math.cos(a) * r} ${Math.sin(a) * r * 0.8}) scale(${k})`}><path d="M 0 0 C -18 -24 -18 -44 0 -48 C 18 -44 18 -24 0 0 Z" fill={ART} stroke={INK} strokeWidth={4} /></g>; })}
    </g>
  );
};
const Dyno: React.FC<{ v: number; tone: string; label: string }> = ({ v, tone, label }) => (
  <g>
    <rect x={-150} y={-160} width={300} height={320} rx={50} fill="#E5E7EB" stroke={INK} strokeWidth={8} />
    <circle cx={0} cy={-40} r={100} fill="#fff" stroke={INK} strokeWidth={7} />
    <path d="M -80 -40 A 80 80 0 0 1 80 -40" stroke={ART} strokeWidth={14} fill="none" />
    <path d="M 20 -118 A 80 80 0 0 1 80 -40" stroke={GREEN} strokeWidth={14} fill="none" />
    <line x1={0} y1={-40} x2={Math.cos(Math.PI - v * Math.PI) * 80} y2={-40 - Math.sin(Math.PI - v * Math.PI) * 80} stroke={INK} strokeWidth={9} strokeLinecap="round" />
    <circle cx={0} cy={-40} r={10} fill={INK} />
    <rect x={-60} y={160} width={120} height={160} rx={30} fill="#9CA3AF" stroke={INK} strokeWidth={7} />
    <Pill x={0} y={110} text={label} color={tone} />
  </g>
);
export const ExplainerGrip: React.FC = () => {
  const f = useCurrentFrame(); const { at, end } = GT;
  const S2 = at('a', 'think') - 6, S3 = at('people') - 6, S4 = at('grip', 'death') - 6, S5 = at('grip', 'did') - 6, S6 = at('so', 'is') - 6;
  const sq = Math.max(0, Math.sin(f * 0.25)) ** 1.5;
  return (
    <Shell f={f} W={gripW as Words} audio="audio/ex_c.wav" end={end} cite="Leong et al. 2015 · The Lancet (PURE study)">
      <Scene f={f} a={0} b={S2}>
        <g transform="translate(540 900)">
          <circle r={420} fill="#FFE1A8" opacity={0.6} />
          <Fist sq={sq} />
          {[0, 1, 2].map((i) => <path key={i} d={`M ${-260 - i * 30} ${-120 + i * 90} l -60 ${-20 + i * 20}`} stroke={INK} strokeWidth={9} strokeLinecap="round" opacity={sq} />)}
          {[0, 1, 2].map((i) => <path key={'r' + i} d={`M ${240 + i * 30} ${-120 + i * 90} l 60 ${-20 + i * 20}`} stroke={INK} strokeWidth={9} strokeLinecap="round" opacity={sq} />)}
        </g>
        <Pop f={f} a={at('says') - 2} x={540} y={360}><Pill x={0} y={0} text="A HEALTH CHECK?" s={1.3} /></Pop>
      </Scene>
      <Scene f={f} a={S2} b={S3}>
        <g transform="translate(540 760)"><Globe f={f} pins={ramp(f, at('17') - 4, 24)} /></g>
        <Pop f={f} a={at('140000') - 2} x={540} y={1180}>
          {Array.from({ length: 14 }, (_, i) => <g key={i} transform={`translate(${-390 + i * 60} ${(i % 2) * 20})`}><circle cy={-40} r={22} fill={SKIN} stroke={INK} strokeWidth={4} /><rect x={-20} y={-16} width={40} height={50} rx={14} fill={[OR, VEIN, GREEN, ART][i % 4]} stroke={INK} strokeWidth={4} /></g>)}
          <Pill x={0} y={100} text="140,000 ADULTS" s={1.2} />
        </Pop>
        <Pop f={f} a={at('17') - 2} x={540} y={330}><Pill x={0} y={0} text="17 COUNTRIES" bg="#DBEAFE" color={VEIN} s={1.2} /></Pop>
      </Scene>
      <Scene f={f} a={S3} b={S4}>
        <g transform="translate(540 620)"><Dyno v={0.22 + Math.sin(f * 0.3) * 0.03} tone={ART} label="WEAKER GRIP" /></g>
        {[['HEART ATTACK', 'heart'], ['STROKE', 'stroke'], ['EARLY DEATH', 'early']].map(([l, w], i) => (
          <Pop key={i} f={f} a={at(w) - 3} x={540} y={1060 + i * 120}><Pill x={0} y={0} text={`${l} RISK ↑`} color={ART} bg="#FEE2E2" s={1.15} /></Pop>
        ))}
      </Scene>
      <Scene f={f} a={S4} b={S5}>
        <text x={540} y={380} textAnchor="middle" fontFamily="IX" fontSize={40} fill={INK}>WHICH PREDICTED DEATH BETTER?</text>
        <g transform="translate(290 820)">
          <rect x={-200} y={-300} width={400} height={600} rx={40} fill="#FFFDF8" stroke={INK} strokeWidth={8} />
          <g transform="scale(0.55) translate(0 -80)"><Fist sq={sq * 0.5} /></g>
          <Pill x={0} y={240} text="GRIP" color={GREEND} />
        </g>
        <g transform="translate(790 820)">
          <rect x={-200} y={-300} width={400} height={600} rx={40} fill="#FFFDF8" stroke={INK} strokeWidth={8} />
          <rect x={-120} y={-160} width={240} height={140} rx={30} fill="#9CA3AF" stroke={INK} strokeWidth={7} />
          <path d="M 0 -20 C 0 60 -80 60 -80 120" stroke={INK} strokeWidth={8} fill="none" />
          <circle cx={-80} cy={150} r={40} fill="#4B5563" stroke={INK} strokeWidth={6} />
          <Pill x={0} y={240} text="BLOOD PRESSURE" color={ART} />
        </g>
        <Pop f={f} a={at('better') - 2} x={290} y={460}>
          <circle r={70} fill={GREEN} stroke={INK} strokeWidth={7} /><path d="M -30 0 L -8 24 L 34 -24" stroke="#fff" strokeWidth={14} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </Pop>
      </Scene>
      <Scene f={f} a={S5} b={S6}>
        <Floor y={1320} />
        <Person f={f} x={540} y={1330} s={1.35} mood="focus" tint="#FFE4C4" arms="lift" />
        {/* glow of whole-body strength */}
        {[0, 1, 2].map((i) => <circle key={i} cx={540} cy={820} r={300 + i * 90 + Math.sin(f * 0.2) * 10} fill="none" stroke={OR} strokeWidth={6} opacity={ramp(f, at('sign') - 4, 10) * (0.5 - i * 0.14)} />)}
        <Pop f={f} a={at('magic') - 3} x={260} y={420}><Pill x={0} y={0} text="NOT MAGIC" color={ART} /></Pop>
        <Pop f={f} a={at('whole') - 3} x={760} y={420}><Pill x={0} y={0} text="WHOLE-BODY STRENGTH" color={GREEND} bg="#DCFCE7" /></Pop>
      </Scene>
      <Scene f={f} a={S6} b={end}>
        {/* three quick panels: carry, hang, lift */}
        {[['CARRY HEAVY', 'carry'], ['HANG', 'hang'], ['LIFT', 'lift']].map(([l, w], i) => {
          const a = at(w) - 4; const k = spring({ frame: f - a, fps: FPS, config: { damping: 12 } });
          return (
            <g key={i} transform={`translate(${190 + i * 350} ${lerp(1400, 0, f < a ? 0 : k)})`} opacity={f < a ? 0 : 1}>
              <rect x={-160} y={420} width={320} height={820} rx={40} fill="#FFFDF8" stroke={INK} strokeWidth={8} />
              {w === 'hang' && <><rect x={-150} y={500} width={300} height={22} rx={11} fill="#6B7280" stroke={INK} strokeWidth={5} /></>}
              <Person f={f} x={0} y={w === 'hang' ? 1250 : 1150} s={0.6} arms={w as 'carry' | 'hang' | 'lift'} mood="focus" walk={w === 'carry' ? f * 0.3 : null} />
              {w === 'carry' && [-1, 1].map((sd) => <g key={sd} transform={`translate(${sd * 57} 1060)`}><circle r={34} fill={INK} /><path d="M -18 -30 A 18 18 0 0 1 18 -30" stroke={INK} strokeWidth={10} fill="none" /></g>)}
              {w === 'lift' && <g transform="translate(0 754)"><rect x={-130} y={-6} width={260} height={12} fill="#6B7280" stroke={INK} strokeWidth={3} /><rect x={-150} y={-46} width={28} height={92} rx={8} fill={INK} /><rect x={122} y={-46} width={28} height={92} rx={8} fill={INK} /></g>}
              <Pill x={0} y={1180} text={l} color={GREEND} />
            </g>
          );
        })}
        <Pop f={f} a={at('build') - 3} x={540} y={300}><Pill x={0} y={0} text="BUILD A GRIP THAT LASTS" s={1.25} bg="#FFE8B8" /></Pop>
      </Scene>
    </Shell>
  );
};
