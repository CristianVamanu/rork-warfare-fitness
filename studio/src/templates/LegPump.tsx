import React from 'react';
import { AbsoluteFill, Audio, Img, staticFile, useCurrentFrame } from 'remotion';
import { Fonts, clamp, easeOut } from '../components/brand';
import vo from '../../data/legpump_vo.json';

/**
 * "Don't stop the bounce": a bright cartoon explainer with voiceover and
 * word captions. Why a bouncing leg helps blood flow when you sit
 * (Morishima et al. 2016). All drawing is SVG, built here.
 */
const FPS = 30;
export const LEGPUMP_FRAMES = Math.round(vo.total * FPS);
const INK = '#2B1B0A', OR = '#F59E0B', ORD = '#D97706', RED = '#E5484D', BLUE = '#3B82F6', SKIN = '#FFFFFF', SHADE = '#EADFCB', MUS = '#F58A8A';
const L = Object.fromEntries(vo.lines.map((l) => [l.key, { a: Math.round(l.start * FPS), b: Math.round((l.start + l.dur) * FPS) }])) as Record<string, { a: number; b: number }>;
const START = { hook: 0, uphill: L.uphill.a - 5, pump: L.pump.a - 5, valves: L.valves.a - 5, study: L.study.a - 5, result: L.result.a - 5, cta: L.cta.a - 5, end: L.cta.b + 8 };
const ORDER = ['hook', 'uphill', 'pump', 'valves', 'study', 'result', 'cta', 'end'] as const;
const vis = (f: number, k: (typeof ORDER)[number]) => { const i = ORDER.indexOf(k), a = START[k], b = i < ORDER.length - 1 ? START[ORDER[i + 1]] : 1e9; return clamp((f - a) / 6) * (1 - clamp((f - (b - 6)) / 6)); };
const bounce = (f: number, on = true) => (on ? Math.max(0, Math.sin(f * 0.75)) : 0); // heel lift 0..1, ~3.5 a second

const Tag: React.FC<{ x: number; y: number; children: string; c?: string; bg?: string }> = ({ x, y, children, c = INK, bg = '#fff' }) => (
  <g transform={`translate(${x},${y})`}>
    <rect x={-children.length * 11.5 - 18} y={-28} width={children.length * 23 + 36} height={56} rx={28} fill={bg} stroke={c} strokeWidth={4} />
    <text textAnchor="middle" y={11} fontFamily="IX" fontSize={30} fill={c} letterSpacing={1.5}>{children}</text>
  </g>
);

/** Our mannequin, seated side-on at a desk. `lift` raises the heel. */
const Seated: React.FC<{ lift: number; flow?: number; heart?: boolean }> = ({ lift, flow = -1, heart }) => {
  const ang = -lift * 16; // shin swings about the toe
  const path = 'M 505 1010 C 470 860 420 760 430 700 L 440 560';
  return (
    <g>
      {/* chair */}
      <rect x={250} y={640} width={34} height={330} rx={17} fill={ORD} />
      <rect x={230} y={930} width={330} height={44} rx={22} fill={OR} />
      <rect x={380} y={974} width={26} height={150} fill="#B45309" />
      <rect x={300} y={1118} width={190} height={22} rx={11} fill="#B45309" />
      {/* desk + laptop */}
      <rect x={600} y={820} width={400} height={30} rx={12} fill="#8B5E34" />
      <rect x={930} y={850} width={30} height={290} fill="#8B5E34" />
      <path d="M 690 815 L 800 815 L 850 660 L 838 656 L 790 800 L 690 800 Z" fill="#3A3A40" />
      {/* torso, arm, head */}
      <rect x={330} y={600} width={170} height={350} rx={80} fill={SKIN} stroke={SHADE} strokeWidth={6} />
      <rect x={420} y={690} width={280} height={56} rx={28} fill={SKIN} stroke={SHADE} strokeWidth={6} transform="rotate(14 420 718)" />
      <circle cx={420} cy={500} r={104} fill={SKIN} stroke={SHADE} strokeWidth={6} />
      <path d="M 320 478 Q 420 440 522 478 L 520 514 Q 420 478 322 514 Z" fill={OR} />
      {/* thigh */}
      <rect x={400} y={880} width={300} height={84} rx={42} fill={SKIN} stroke={SHADE} strokeWidth={6} />
      <rect x={380} y={872} width={150} height={100} rx={40} fill={INK} />
      {/* shin + foot, swinging on the toe */}
      <g transform={`rotate(${ang} 760 1130)`}>
        <rect x={620} y={900} width={80} height={230} rx={40} fill={SKIN} stroke={SHADE} strokeWidth={6} />
        <path d="M 618 1092 h 130 a 30 30 0 0 1 30 30 v 14 h -160 z" fill={INK} />
      </g>
      {lift > 0.25 && [0, 1, 2].map((i) => <path key={i} d={`M ${560 - i * 16} ${1050 + i * 24} q -18 10 -6 26`} stroke={ORD} strokeWidth={6} fill="none" strokeLinecap="round" opacity={lift} />)}
      {heart && <path d="M 440 640 c -22 -30 -62 -6 -40 28 l 40 40 l 40 -40 c 22 -34 -18 -58 -40 -28 z" fill={RED} transform={`translate(440 660) scale(${1 + 0.12 * Math.max(0, Math.sin(flow * 40))}) translate(-440 -660)`} />}
      {flow >= 0 && (
        <g>
          <path d="M 660 1090 L 660 930 L 470 925 L 440 700" stroke={BLUE} strokeWidth={16} fill="none" strokeLinecap="round" strokeLinejoin="round" opacity={0.85} strokeDasharray={900} strokeDashoffset={900 * (1 - clamp(flow * 2.2))} />
          {[0, 0.25, 0.5, 0.75].map((o) => { const u = (flow * 1.6 + o) % 1; const pts = [[660, 1090], [660, 930], [470, 925], [440, 700]]; const s = u * 3, i = Math.min(2, Math.floor(s)), k = s - i;
            return <circle key={o} cx={pts[i][0] + (pts[i + 1][0] - pts[i][0]) * k} cy={pts[i][1] + (pts[i + 1][1] - pts[i][1]) * k} r={13} fill={RED} opacity={clamp(flow * 3)} />; })}
        </g>
      )}
      <path d={path} fill="none" />
    </g>
  );
};

/** Close-up of the lower leg: calf muscle squeezing a vein. `sq` 0..1 squeeze, `valves` shows the flaps. */
const Calf: React.FC<{ f: number; valves?: boolean }> = ({ f, valves }) => {
  const cyc = (f % 26) / 26, sq = Math.max(0, Math.sin(cyc * Math.PI * 2)) ** 1.5; // one squeeze per cycle
  const rise = f * 6 + sq * 60;
  return (
    <g>
      <rect x={300} y={420} width={480} height={900} rx={200} fill={SKIN} stroke={SHADE} strokeWidth={8} />
      {/* muscle either side of the vein, bulging inward on a squeeze */}
      {[-1, 1].map((s) => <rect key={s} x={s < 0 ? 350 + sq * 26 : 566 - sq * 26} y={520} width={164} height={700} rx={82} fill={MUS} stroke="#E46A6A" strokeWidth={6} />)}
      <rect x={514 + sq * 14} y={440} width={52 - sq * 28} height={860} rx={20} fill={BLUE} />
      <clipPath id="vein"><rect x={506} y={440} width={68} height={860} /></clipPath>
      <g clipPath="url(#vein)">
        {Array.from({ length: 9 }, (_, i) => { const y = 1300 - ((i * 110 + rise) % 880); return <circle key={i} cx={540} cy={y} r={15} fill={RED} />; })}
        {valves && [640, 980].map((vy) => { const open = sq; return (
          <g key={vy}>
            <path d={`M 512 ${vy + 40} L ${536 - open * 20} ${vy - 30} L 512 ${vy - 34} Z`} fill="#fff" stroke={INK} strokeWidth={4} />
            <path d={`M 568 ${vy + 40} L ${544 + open * 20} ${vy - 30} L 568 ${vy - 34} Z`} fill="#fff" stroke={INK} strokeWidth={4} />
          </g>); })}
      </g>
      <Tag x={250} y={860} c="#C0392B">CALF MUSCLE</Tag>
      <Tag x={830} y={560} c="#1D4ED8">VEIN</Tag>
      {valves && <Tag x={800} y={980}>ONE-WAY VALVE</Tag>}
      {/* up arrow pulses with the squeeze */}
      <g transform={`translate(880 ${760 - sq * 40})`} opacity={0.35 + 0.65 * sq}><path d="M 0 -70 L 46 -10 H 18 V 70 H -18 V -10 H -46 Z" fill={OR} stroke={ORD} strokeWidth={5} /></g>
    </g>
  );
};

const LegCard: React.FC<{ x: number; label: string; color: string; lift: number; artery?: number; good?: boolean; res?: number }> = ({ x, label, color, lift, artery = 0, good, res = 0 }) => (
  <g transform={`translate(${x} 620)`}>
    <rect width={420} height={760} rx={44} fill="#fff" stroke={color} strokeWidth={8} />
    <Tag x={210} y={0} c={color}>{label}</Tag>
    <g transform={`rotate(${-lift * 10} 330 640)`}>
      <path d="M 140 80 h 130 v 440 q 0 40 40 40 h 60 a 34 34 0 0 1 0 84 h -200 a 30 30 0 0 1 -30 -30 z" fill={SKIN} stroke={SHADE} strokeWidth={8} />
      {artery > 0 && <path d="M 205 110 V 520 Q 205 590 290 600" fill="none" stroke={good ? RED : '#C9A0A0'} strokeWidth={(good ? 26 : 26 - 14 * res) * artery} strokeLinecap="round" opacity={artery} />}
    </g>
    {lift > 0.25 && [0, 1, 2].map((i) => <path key={i} d={`M ${96 - i * 14} ${560 + i * 22} q -16 10 -5 24`} stroke={color} strokeWidth={6} fill="none" strokeLinecap="round" />)}
    {res > 0 && (
      <g transform={`translate(210 700) scale(${easeOut(res)})`}>
        <rect x={-185} y={-36} width={370} height={72} rx={36} fill={good ? '#16A34A' : RED} />
        <text textAnchor="middle" y={12} fontFamily="IX" fontSize={32} fill="#fff">{good ? '✓ HELD UP' : '✗ WORKED WORSE'}</text>
      </g>
    )}
  </g>
);

/** Captions: up to three words at a time, timed across each spoken line. */
const Captions: React.FC = () => {
  const f = useCurrentFrame();
  const line = vo.lines.find((l) => f >= l.start * FPS - 2 && f < (l.start + l.dur) * FPS + 6);
  if (!line) return null;
  const words = line.text.split(' '); const chunks: string[][] = [];
  for (let i = 0; i < words.length; i += 3) chunks.push(words.slice(i, i + 3));
  const total = words.join('').length; let acc = 0; const u = clamp((f - line.start * FPS) / (line.dur * FPS));
  let idx = 0; for (let i = 0; i < chunks.length; i++) { const w = chunks[i].join('').length / total; if (u >= acc) idx = i; acc += w; }
  const ch = chunks[idx]; const hi = ch.reduce((b, w, i) => (w.replace(/\W/g, '').length > ch[b].replace(/\W/g, '').length ? i : b), 0);
  return (
    <div style={{ position: 'absolute', left: 40, right: 40, top: 1500, textAlign: 'center', fontFamily: 'IX', fontSize: 76, lineHeight: 1.1, textTransform: 'uppercase', color: '#fff', WebkitTextStroke: `9px ${INK}`, paintOrder: 'stroke fill', letterSpacing: '0.02em' }}>
      {ch.map((w, i) => <span key={i} style={{ color: i === hi ? '#FFC53D' : '#fff', margin: '0 11px', display: 'inline-block' }}>{w}</span>)}
    </div>
  );
};

export const LegPump: React.FC = () => {
  const f = useCurrentFrame();
  const S = (k: (typeof ORDER)[number]) => ({ opacity: vis(f, k) });
  const fl = (k: keyof typeof L) => f - L[k].a;
  const hours = clamp(fl('study') / (L.study.b - L.study.a));
  const fidgetOn = Math.floor(fl('study') / 18) % 2 === 0;
  const res = clamp((f - (L.result.a + 40)) / 12), res2 = clamp((f - (L.result.a + 100)) / 12);
  return (
    <AbsoluteFill style={{ background: 'linear-gradient(180deg,#FFF9EC 0%,#FFEFD0 62%,#FFDFA6 100%)', fontFamily: 'IX', color: INK }}>
      <Fonts />
      <Audio src={staticFile('audio/legpump_vo.wav')} />
      <Audio src={staticFile('audio/bed20.wav')} volume={0.12} loop />
      <div style={{ position: 'absolute', left: -200, top: -260, width: 760, height: 760, borderRadius: '50%', background: 'radial-gradient(circle,#FFD27A66,transparent 68%)' }} />
      <div style={{ position: 'absolute', right: -260, top: 900, width: 820, height: 820, borderRadius: '50%', background: 'radial-gradient(circle,#F59E0B33,transparent 68%)' }} />
      {/* floor */}
      <div style={{ position: 'absolute', left: 0, right: 0, top: 1340, height: 14, background: '#E9C27A', opacity: Math.max(vis(f, 'hook'), vis(f, 'uphill'), vis(f, 'cta')) }} />
      <div style={{ position: 'absolute', left: 0, right: 0, top: 110, textAlign: 'center', fontSize: 34, letterSpacing: '.3em', color: ORD, opacity: 1 - vis(f, 'end') }}>WARFARE FITNESS · EXPLAINED</div>

      <svg viewBox="0 0 1080 1920" style={{ position: 'absolute', inset: 0, ...S('hook') }}><g transform="translate(-20 200)"><Seated lift={bounce(f)} /></g></svg>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 210, textAlign: 'center', fontSize: 108, lineHeight: 1.02, ...S('hook') }}>DON'T STOP<br /><span style={{ color: ORD }}>THE BOUNCE.</span></div>

      <svg viewBox="0 0 1080 1920" style={{ position: 'absolute', inset: 0, ...S('uphill') }}>
        <g transform="translate(-20 200)"><Seated lift={0} flow={clamp(fl('uphill') / 110)} heart />
          <g opacity={clamp((fl('uphill') - 95) / 10)}><Tag x={830} y={560} c={RED}>UPHILL</Tag><path d="M 830 760 V 640 M 800 676 L 830 636 L 860 676" stroke={RED} strokeWidth={12} fill="none" strokeLinecap="round" strokeLinejoin="round" /></g>
        </g>
      </svg>

      <svg viewBox="0 0 1080 1920" style={{ position: 'absolute', inset: 0, ...S('pump') }}><Calf f={fl('pump')} /></svg>
      <svg viewBox="0 0 1080 1920" style={{ position: 'absolute', inset: 0, ...S('valves') }}><g transform="translate(540 870) scale(1.18) translate(-540 -870)"><Calf f={fl('valves') + 40} valves /></g></svg>

      <svg viewBox="0 0 1080 1920" style={{ position: 'absolute', inset: 0, opacity: Math.max(vis(f, 'study'), vis(f, 'result')) }}>
        {/* clock */}
        <g transform="translate(540 380)">
          <circle r={110} fill="#fff" stroke={INK} strokeWidth={8} />
          <path d={`M 0 0 L ${Math.sin(hours * Math.PI * 2 * 3) * 78} ${-Math.cos(hours * Math.PI * 2 * 3) * 78}`} stroke={INK} strokeWidth={8} strokeLinecap="round" />
          <path d={`M 0 0 L ${Math.sin(hours * Math.PI / 2) * 52} ${-Math.cos(hours * Math.PI / 2) * 52}`} stroke={ORD} strokeWidth={10} strokeLinecap="round" />
          <Tag x={0} y={160} bg="#FFE7B3">3 HOURS SITTING</Tag>
        </g>
        <LegCard x={90} label="STILL" color={RED} lift={0} artery={clamp((f - L.result.a) / 15)} res={res} />
        <LegCard x={570} label="FIDGETING" color="#16A34A" lift={f < L.result.a ? bounce(f, fidgetOn && fl('study') > 80) : 0} artery={clamp((f - L.result.a) / 15)} good res={res2} />
        <g opacity={clamp((fl('study') - 130) / 10) * (f < L.result.a ? 1 : 0)}><Tag x={780} y={1440} bg="#DCFCE7" c="#166534">1 MIN IN EVERY 5</Tag></g>
        <text x={540} y={1452} textAnchor="middle" fontFamily="IS" fontSize={28} fill="#7A5A2A" opacity={res}>Morishima et al. 2016 · 11 healthy adults · popliteal artery</text>
      </svg>

      <svg viewBox="0 0 1080 1920" style={{ position: 'absolute', inset: 0, ...S('cta') }}><g transform="translate(-20 200)"><Seated lift={bounce(f)} heart flow={0.99} /></g></svg>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 210, textAlign: 'center', fontSize: 96, lineHeight: 1.04, ...S('cta') }}>BOUNCE IT.<br /><span style={{ color: ORD }}>OR GO WALK.</span></div>

      <AbsoluteFill style={{ ...S('end'), alignItems: 'center', justifyContent: 'center', flexDirection: 'column' }}>
        <Img src={staticFile('brand/logo-wf-light.webp')} style={{ width: 760, transform: `scale(${0.9 + 0.1 * easeOut((f - START.end) / 20)})` }} />
        <div style={{ marginTop: 70, fontSize: 84, textAlign: 'center', lineHeight: 1.05 }}>TRAIN WITH<br /><span style={{ color: ORD }}>PROOF.</span></div>
        <div style={{ marginTop: 50, padding: '22px 46px', borderRadius: 60, background: OR, color: '#fff', fontSize: 34, letterSpacing: '.16em' }}>FOLLOW FOR MORE</div>
      </AbsoluteFill>
      {f < START.end && <Captions />}
    </AbsoluteFill>
  );
};
