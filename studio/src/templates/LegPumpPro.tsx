import React from 'react';
import { AbsoluteFill, Audio, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig, Easing } from 'remotion';
import { Fonts } from '../components/brand';
import words from '../../data/legpump_words.json';

/**
 * "Don't stop the bounce" — illustrated explainer in the house cartoon style:
 * thick ink outlines, flat fills with soft shading, a character with a face,
 * magnifier insets, labelled close-ups. Timed to the voiceover word by word.
 * Science: Morishima et al. 2016 (fidgeting during 3 h of sitting).
 */
const FPS = 30;
const W = words as [string, number, number][];
const t = (i: number) => Math.round(W[i][1] * FPS);          // frame a word starts
const find = (w: string, from = 0) => { for (let i = from; i < W.length; i++) if (W[i][0].toLowerCase().replace(/[^a-z-]/g, '') === w) return i; return -1; };
// Scene starts, from the words that open them
const SC = {
  hook: 0,
  sit: t(find('when')) - 6,
  calf: t(find('your', find('uphill'))) - 8,
  valve: t(find('and', find('pushes'))) - 6,
  sci: t(find('scientists')) - 8,
  result: t(find('afterwards')) - 6,
  cta: t(find('so', find('not'))) - 6,
};
export const LEGPUMP_PRO_FRAMES = Math.round((W[W.length - 1][2] + 2.6) * FPS);
const END = Math.round((W[W.length - 1][2] + 0.25) * FPS);

export const INK = '#1F1A17', SKIN = '#FFFFFF', SKIN2 = '#EFE7DC', OR = '#F59E0B', ORD = '#D97706', CHAIR = '#5B6270', CHAIR2 = '#3F4550';
const WOOD = '#B9733B', WOOD2 = '#94582A', MUS = '#F1777A', MUS2 = '#DC5A5E', VEIN = '#4A7BF7', ART = '#E5484D', CELL = '#D72C3B', SKY1 = '#FFF7EA', SKY2 = '#FFE4BC', FLOOR = '#F6C887', FLOOR2 = '#E8AE62';
const ease = Easing.bezier(0.45, 0, 0.2, 1);
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const cl = (x: number) => Math.max(0, Math.min(1, x));
const ramp = (f: number, a: number, d: number) => ease(cl((f - a) / d));

// ── drawing helpers ────────────────────────────────────────────────────
type P = [number, number];
/** A limb: an ink outline with a white core, round ends. */
export const Limb: React.FC<{ a: P; b: P; w: number; fill?: string }> = ({ a, b, w, fill = SKIN }) => (
  <g strokeLinecap="round">
    <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={INK} strokeWidth={w + 14} />
    <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={fill} strokeWidth={w} />
  </g>
);
export const Pill: React.FC<{ x: number; y: number; text: string; s?: number; color?: string; bg?: string; o?: number }> = ({ x, y, text, s = 1, color = INK, bg = '#fff', o = 1 }) => {
  const w = text.length * 17 + 44;
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} opacity={o}>
      <rect x={-w / 2} y={-27} width={w} height={54} rx={27} fill={bg} stroke={INK} strokeWidth={5} />
      <text textAnchor="middle" y={10} fontFamily="IX" fontSize={27} fill={color} letterSpacing={1}>{text}</text>
    </g>
  );
};
const pop = (f: number, a: number) => { const k = cl((f - a) / 9); return k <= 0 ? 0 : 1 + 0.18 * Math.sin(k * Math.PI) * (1 - k) + 0 * k - (1 - k) * (1 - k) * 0.9; };

/** Red blood cells as discs with a darker dimple. */
export const Cell: React.FC<{ x: number; y: number; r?: number; rot?: number }> = ({ x, y, r = 16, rot = 0 }) => (
  <g transform={`translate(${x} ${y}) rotate(${rot})`}>
    <ellipse rx={r} ry={r * 0.78} fill={CELL} stroke={INK} strokeWidth={3} />
    <ellipse rx={r * 0.45} ry={r * 0.3} fill="#A81E2B" opacity={0.65} />
  </g>
);

// ── the office scene: character seated at a desk, side view, facing right ─
const HIP: P = [372, 1050], TOE: P = [770, 1352];
function legPose(lift: number) {
  // heel lifts, foot pivots on the toe, knee rises; thigh pivots at the hip
  const ankle: P = [672, 1318 - lift * 46];
  const knee: P = [652, 1046 - lift * 34];
  return { ankle, knee };
}
const Chair: React.FC = () => (
  <g>
    {/* base: five-star legs on wheels */}
    <ellipse cx={360} cy={1405} rx={190} ry={18} fill="#00000014" />
    {[-1, -0.45, 0.45, 1].map((s, i) => <line key={i} x1={360} y1={1340} x2={360 + s * 150} y2={1378} stroke={INK} strokeWidth={22} strokeLinecap="round" />)}
    {[-1, -0.45, 0.45, 1].map((s, i) => <line key={'c' + i} x1={360} y1={1340} x2={360 + s * 150} y2={1378} stroke={CHAIR2} strokeWidth={10} strokeLinecap="round" />)}
    {[-1, -0.45, 0.45, 1].map((s, i) => <circle key={'w' + i} cx={360 + s * 150} cy={1384} r={17} fill="#2A2E35" stroke={INK} strokeWidth={5} />)}
    <rect x={346} y={1150} width={28} height={196} fill={CHAIR2} stroke={INK} strokeWidth={6} />
    <rect x={318} y={1170} width={84} height={26} rx={8} fill={CHAIR} stroke={INK} strokeWidth={5} />
    {/* seat and back */}
    <rect x={230} y={1092} width={300} height={70} rx={30} fill={CHAIR} stroke={INK} strokeWidth={7} />
    <rect x={244} y={1100} width={272} height={20} rx={10} fill="#ffffff22" />
    <rect x={186} y={760} width={74} height={350} rx={34} fill={CHAIR} stroke={INK} strokeWidth={7} transform="rotate(-6 223 935)" />
    <rect x={250} y={1060} width={26} height={60} fill={CHAIR2} stroke={INK} strokeWidth={5} transform="rotate(-6 263 1090)" />
  </g>
);
const Desk: React.FC = () => (
  <g>
    <rect x={640} y={930} width={460} height={40} rx={10} fill={WOOD} stroke={INK} strokeWidth={7} />
    <rect x={650} y={936} width={440} height={10} rx={5} fill="#ffffff30" />
    <rect x={1010} y={968} width={44} height={420} fill={WOOD2} stroke={INK} strokeWidth={7} />
    <ellipse cx={1032} cy={1395} rx={60} ry={10} fill="#00000014" />
    {/* laptop */}
    <path d="M 730 928 L 900 928 L 900 918 L 730 918 Z" fill="#9AA3AF" stroke={INK} strokeWidth={6} strokeLinejoin="round" />
    <path d="M 896 924 L 952 730 L 970 734 L 916 926 Z" fill="#7C8592" stroke={INK} strokeWidth={6} strokeLinejoin="round" />
    <circle cx={934} cy={826} r={6} fill="#ffffffaa" />
  </g>
);
export const Face: React.FC<{ x: number; y: number; mood?: 'calm' | 'happy' | 'focus'; blink?: number; look?: number }> = ({ x, y, mood = 'calm', blink = 0, look = 0 }) => (
  <g transform={`translate(${x} ${y})`}>
    <ellipse cx={42 + look * 6} cy={-6} rx={9} ry={14 * (1 - 0.9 * blink)} fill={INK} />
    <circle cx={45 + look * 6} cy={-11} r={3.2} fill="#fff" opacity={blink > 0.5 ? 0 : 1} />
    <path d={mood === 'focus' ? 'M 26 -30 L 58 -26' : 'M 28 -30 Q 44 -38 60 -30'} stroke={INK} strokeWidth={6} strokeLinecap="round" fill="none" />
    {mood === 'happy'
      ? <path d="M 30 34 Q 50 52 70 32" stroke={INK} strokeWidth={6} strokeLinecap="round" fill="none" />
      : <path d="M 38 36 L 64 34" stroke={INK} strokeWidth={6} strokeLinecap="round" />}
  </g>
);
/** The seated character. `lift` heel lift 0..1; vessels drawn when asked. */
const Sitter: React.FC<{ f: number; lift: number; mood?: 'calm' | 'happy' | 'focus'; vessels?: { art: number; vein: number; pool: number } ; heart?: number }> = ({ f, lift, mood = 'calm', vessels, heart = 0 }) => {
  const { ankle, knee } = legPose(lift);
  const blink = Math.max(0, 1 - Math.abs(((f % 110) - 55) / 3));
  const footAng = Math.atan2(TOE[1] - ankle[1], TOE[0] - ankle[0]) * 180 / Math.PI;
  return (
    <g>
      {/* back leg, a touch darker */}
      <Limb a={[HIP[0] + 20, HIP[1] + 6]} b={[knee[0] - 30, knee[1] + 8]} w={92} fill={SKIN2} />
      <Limb a={[knee[0] - 30, knee[1] + 8]} b={[ankle[0] - 40, 1322]} w={74} fill={SKIN2} />
      <ellipse cx={ankle[0] + 20} cy={1350} rx={70} ry={20} fill={INK} />
      {/* torso */}
      <path d="M 300 1086 C 270 950 290 790 360 730 C 400 700 470 702 500 744 C 540 800 530 960 470 1086 Z" fill={SKIN} stroke={INK} strokeWidth={7} strokeLinejoin="round" />
      <path d="M 330 1040 C 312 940 324 830 370 776" stroke={SKIN2} strokeWidth={14} fill="none" strokeLinecap="round" />
      {/* head */}
      <circle cx={420} cy={600} r={112} fill={SKIN} stroke={INK} strokeWidth={7} />
      <path d="M 336 650 Q 352 690 398 706" stroke={SKIN2} strokeWidth={12} fill="none" strokeLinecap="round" />
      <Face x={430} y={600} mood={mood} blink={blink} look={0.4} />
      {/* front leg: thigh, shin, foot */}
      <Limb a={HIP} b={knee} w={100} />
      <Limb a={knee} b={ankle} w={80} />
      <g transform={`translate(${ankle[0]} ${ankle[1]}) rotate(${footAng})`}>
        <path d="M -40 -30 L 112 -24 Q 136 -22 136 2 L 136 22 L -40 26 Q -58 0 -40 -30 Z" fill={INK} />
        <path d="M -30 16 L 128 14" stroke="#ffffff33" strokeWidth={6} strokeLinecap="round" />
      </g>
      {vessels && (
        <g strokeLinecap="round" strokeLinejoin="round" fill="none">
          {/* artery: heart → down the leg (red); vein: foot → up to the heart (blue) */}
          <path d={`M 430 860 L ${HIP[0] + 30} ${HIP[1] - 12} L ${knee[0] - 10} ${knee[1] - 14} L ${ankle[0] - 8} ${ankle[1] - 6}`} stroke={ART} strokeWidth={13}
            strokeDasharray={1200} strokeDashoffset={1200 * (1 - vessels.art)} />
          <path d={`M ${ankle[0] + 14} ${ankle[1] + 2} L ${knee[0] + 16} ${knee[1] + 12} L ${HIP[0] + 20} ${HIP[1] + 16} L 448 870`} stroke={VEIN} strokeWidth={13}
            strokeDasharray={1200} strokeDashoffset={1200 * (1 - vessels.vein)} />
          {vessels.pool > 0 && <ellipse cx={ankle[0]} cy={ankle[1] - 20} rx={70} ry={90} fill="#8B5CF6" opacity={0.28 * vessels.pool} stroke="none" />}
        </g>
      )}
      {/* arms reaching to the keyboard */}
      <Limb a={[420, 790]} b={[560, 900]} w={56} />
      <Limb a={[560, 900]} b={[760, 905]} w={50} />
      <circle cx={770} cy={905} r={30} fill={SKIN} stroke={INK} strokeWidth={7} />
      {heart > 0 && (
        <g transform={`translate(450 846) scale(${heart * (1 + 0.1 * Math.max(0, Math.sin(f * 0.42)))})`}>
          <path d="M 0 18 C -36 -8 -30 -40 -8 -40 C 2 -40 0 -30 0 -26 C 0 -30 -2 -40 8 -40 C 30 -40 36 -8 0 18 Z" fill={ART} stroke={INK} strokeWidth={5} transform="scale(1.1)" />
        </g>
      )}
      {lift > 0.2 && [0, 1, 2].map((i) => <path key={i} d={`M ${600 - i * 22} ${1220 + i * 30} q -22 12 -8 32`} stroke={INK} strokeWidth={6} fill="none" strokeLinecap="round" opacity={lift} />)}
    </g>
  );
};

/** Vein close-up inside a circle: muscle, vein, rising cells. */
const VeinView: React.FC<{ f: number; speed: number; squeeze?: number; valves?: boolean; r: number }> = ({ f, speed, squeeze = 0, valves, r }) => {
  const id = `vv${r}`;
  const fibers = Array.from({ length: 22 }, (_, i) => -r + (i * 2 * r) / 21);
  return (
    <g>
      <clipPath id={id}><circle r={r} /></clipPath>
      <g clipPath={`url(#${id})`}>
        <rect x={-r} y={-r} width={2 * r} height={2 * r} fill={MUS} />
        {fibers.map((x, i) => <path key={i} d={`M ${x} ${-r} C ${x + 10} ${-r / 3} ${x - 10} ${r / 3} ${x} ${r}`} stroke={MUS2} strokeWidth={3} opacity={0.55} fill="none" />)}
        <rect x={-r * 0.2 + squeeze * r * 0.05} y={-r} width={r * 0.4 - squeeze * r * 0.1} height={2 * r} fill={VEIN} stroke={INK} strokeWidth={5} />
        {Array.from({ length: 7 }, (_, i) => { const y = r - ((i * (2 * r) / 6 + f * speed) % (2 * r + 40)); return <Cell key={i} x={(i % 2 ? 1 : -1) * r * 0.04} y={y} r={r * 0.12} rot={i * 30} />; })}
        {valves && [-r * 0.35, r * 0.45].map((vy, i) => (
          <g key={i}>
            <path d={`M ${-r * 0.2} ${vy + 30} L ${-r * 0.03 + squeeze * -r * 0.12} ${vy - 34} L ${-r * 0.2} ${vy - 26} Z`} fill="#fff" stroke={INK} strokeWidth={4} strokeLinejoin="round" />
            <path d={`M ${r * 0.2} ${vy + 30} L ${r * 0.03 + squeeze * r * 0.12} ${vy - 34} L ${r * 0.2} ${vy - 26} Z`} fill="#fff" stroke={INK} strokeWidth={4} strokeLinejoin="round" />
          </g>
        ))}
      </g>
      <circle r={r} fill="none" stroke={INK} strokeWidth={8} />
    </g>
  );
};

/** Big lower-leg cross-section: skin, calf muscle bellies, vein with valves. */
const CalfSection: React.FC<{ f: number; squeeze: number; valves?: number; flow: number }> = ({ f, squeeze, valves = 0, flow }) => {
  const bulge = squeeze * 26;
  return (
    <g>
      {/* skin outline of the lower leg, heel at the bottom */}
      <path d="M 300 330 C 280 700 260 1000 330 1260 C 360 1380 420 1470 520 1500 L 860 1500 C 900 1500 920 1460 900 1420 L 820 1380 C 760 1290 780 1000 800 330 Z" fill={SKIN} stroke={INK} strokeWidth={9} strokeLinejoin="round" />
      {/* calf muscle (gastrocnemius) — bulges on the squeeze */}
      <path d={`M 330 360 C ${280 - bulge} 620 ${290 - bulge} 880 380 1080 C 430 1180 470 1180 492 1080 C 500 880 500 600 470 360 Z`} fill={MUS} stroke={INK} strokeWidth={7} />
      {Array.from({ length: 6 }, (_, i) => <path key={i} d={`M ${350 + i * 22} 390 C ${330 + i * 22 - bulge * 0.6} 650 ${350 + i * 20 - bulge * 0.5} 900 ${400 + i * 15} 1080`} stroke={MUS2} strokeWidth={4} fill="none" opacity={0.6} />)}
      {/* front muscle */}
      <path d={`M 640 360 C 660 600 ${680 + bulge * 0.4} 900 690 1160 C 700 1250 760 1250 770 1160 C 790 900 790 600 780 360 Z`} fill={MUS} stroke={INK} strokeWidth={7} />
      {/* bone */}
      <path d="M 712 360 L 728 1240" stroke="#F8EFD9" strokeWidth={46} strokeLinecap="round" />
      <path d="M 712 360 L 728 1240" stroke={INK} strokeWidth={6} strokeLinecap="round" opacity={0.0} />
      {/* deep vein between the muscles */}
      <path d={`M ${560 + bulge * 0.3} 340 L ${560 + bulge * 0.3} 1300`} stroke={INK} strokeWidth={64 - squeeze * 16} strokeLinecap="round" />
      <path d={`M ${560 + bulge * 0.3} 340 L ${560 + bulge * 0.3} 1300`} stroke={VEIN} strokeWidth={50 - squeeze * 16} strokeLinecap="round" />
      <clipPath id="vclip"><rect x={530} y={340} width={60} height={960} /></clipPath>
      <g clipPath="url(#vclip)">
        {Array.from({ length: 10 }, (_, i) => <Cell key={i} x={560 + bulge * 0.3} y={1300 - ((i * 100 + flow) % 980)} r={15} rot={i * 37} />)}
        {valves > 0 && [560, 900].map((vy) => (
          <g key={vy} opacity={valves}>
            <path d={`M 536 ${vy + 34} L ${552 - squeeze * 14} ${vy - 30} L 536 ${vy - 22} Z`} fill="#fff" stroke={INK} strokeWidth={4} strokeLinejoin="round" />
            <path d={`M 584 ${vy + 34} L ${568 + squeeze * 14} ${vy - 30} L 584 ${vy - 22} Z`} fill="#fff" stroke={INK} strokeWidth={4} strokeLinejoin="round" />
          </g>
        ))}
      </g>
      {/* squeeze arrows on the muscle */}
      <g opacity={squeeze}>
        <path d="M 230 760 l 40 0 m -16 -16 l 16 16 l -16 16" stroke={INK} strokeWidth={8} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M 230 880 l 40 0 m -16 -16 l 16 16 l -16 16" stroke={INK} strokeWidth={8} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </g>
  );
};

/** Lab-coat scientist with goggles, clipboard and a stopwatch. */
export const Scientist: React.FC<{ f: number; x: number; y: number; s: number }> = ({ f, x, y, s }) => {
  const blink = Math.max(0, 1 - Math.abs(((f % 95) - 40) / 3));
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <ellipse cx={0} cy={520} rx={150} ry={16} fill="#00000018" />
      <Limb a={[-40, 330]} b={[-48, 500]} w={56} /><Limb a={[40, 330]} b={[48, 500]} w={56} />
      <ellipse cx={-56} cy={510} rx={44} ry={18} fill={INK} /><ellipse cx={56} cy={510} rx={44} ry={18} fill={INK} />
      {/* coat */}
      <path d="M -110 90 C -130 200 -126 300 -110 380 L 110 380 C 126 300 130 200 110 90 C 70 60 -70 60 -110 90 Z" fill="#fff" stroke={INK} strokeWidth={7} strokeLinejoin="round" />
      <path d="M -40 70 L 0 170 L 40 70" fill="none" stroke={INK} strokeWidth={6} strokeLinejoin="round" />
      <line x1={0} y1={170} x2={0} y2={378} stroke={INK} strokeWidth={5} />
      <rect x={34} y={200} width={50} height={36} rx={6} fill="none" stroke={INK} strokeWidth={5} />
      {/* clipboard arm */}
      <Limb a={[-98, 120]} b={[-150, 250]} w={46} />
      <rect x={-222} y={190} width={110} height={140} rx={10} fill={WOOD} stroke={INK} strokeWidth={6} transform="rotate(-10 -167 260)" />
      <rect x={-208} y={212} width={82} height={100} fill="#fff" stroke={INK} strokeWidth={4} transform="rotate(-10 -167 260)" />
      {/* stopwatch arm */}
      <Limb a={[98, 120]} b={[160, 190]} w={46} />
      <g transform={`translate(190 170)`}>
        <circle r={40} fill="#fff" stroke={INK} strokeWidth={6} /><rect x={-8} y={-58} width={16} height={16} rx={3} fill={INK} />
        <line x1={0} y1={0} x2={Math.sin(f * 0.2) * 28} y2={-Math.cos(f * 0.2) * 28} stroke={ART} strokeWidth={5} strokeLinecap="round" />
      </g>
      {/* head with goggles */}
      <circle cx={0} cy={-30} r={104} fill={SKIN} stroke={INK} strokeWidth={7} />
      <g><rect x={-80} y={-118} width={160} height={14} fill={INK} />
        <circle cx={-36} cy={-108} r={30} fill="#BFE3FF" stroke={INK} strokeWidth={6} /><circle cx={36} cy={-108} r={30} fill="#BFE3FF" stroke={INK} strokeWidth={6} />
        <circle cx={-44} cy={-116} r={8} fill="#fff" /><circle cx={28} cy={-116} r={8} fill="#fff" /></g>
      <ellipse cx={-30} cy={-30} rx={9} ry={14 * (1 - 0.9 * blink)} fill={INK} /><ellipse cx={30} cy={-30} rx={9} ry={14 * (1 - 0.9 * blink)} fill={INK} />
      <path d="M -50 -62 L -14 -56 M 14 -56 L 50 -62" stroke={INK} strokeWidth={6} strokeLinecap="round" />
      <path d="M -16 20 L 16 20" stroke={INK} strokeWidth={6} strokeLinecap="round" />
    </g>
  );
};

/** One lower leg in a study panel, with its artery and a meter above. */
const StudyLeg: React.FC<{ x: number; f: number; label: string; tone: string; tap: number; artery: number; meter: number; verdict: number; good: boolean }> = ({ x, f, label, tone, tap, artery, meter, verdict, good }) => (
  <g transform={`translate(${x} 640)`}>
    <rect x={0} y={0} width={420} height={800} rx={42} fill="#FFFDF8" stroke={INK} strokeWidth={7} />
    <rect x={18} y={18} width={384} height={764} rx={30} fill="none" stroke={tone} strokeWidth={4} opacity={0.35} />
    <Pill x={210} y={0} text={label} color={tone} />
    <g transform={`rotate(${-tap * 9} 300 700)`}>
      <path d="M 150 70 L 270 70 L 266 560 Q 266 600 300 612 L 360 630 Q 392 642 386 672 Q 382 700 350 700 L 170 700 Q 140 700 140 668 L 150 70 Z" fill={SKIN} stroke={INK} strokeWidth={7} strokeLinejoin="round" />
      <path d="M 166 120 Q 140 300 170 520" stroke={SKIN2} strokeWidth={12} fill="none" strokeLinecap="round" />
      {artery > 0 && <path d="M 210 90 L 206 560 Q 206 620 290 650" stroke={good ? ART : '#C79B9B'} strokeWidth={good ? 22 : 13} fill="none" strokeLinecap="round" strokeDasharray={760} strokeDashoffset={760 * (1 - artery)} />}
      {artery > 0 && <path d="M 210 90 L 206 560 Q 206 620 290 650" stroke={INK} strokeWidth={good ? 30 : 21} fill="none" strokeLinecap="round" opacity={0.12} />}
    </g>
    {tap > 0.2 && [0, 1, 2].map((i) => <path key={i} d={`M ${110 - i * 14} ${600 + i * 24} q -16 10 -5 24`} stroke={INK} strokeWidth={5} fill="none" strokeLinecap="round" />)}
    {/* meter: how well the artery widens */}
    <g transform="translate(60 -120)" opacity={cl(meter * 3)}>
      <rect width={300} height={34} rx={17} fill="#fff" stroke={INK} strokeWidth={5} />
      <rect x={5} y={5} width={290 * meter * (good ? 0.92 : 0.34)} height={24} rx={12} fill={good ? '#22C55E' : ART} />
    </g>
    <g transform={`translate(210 740) scale(${verdict})`}>
      <rect x={-170} y={-34} width={340} height={68} rx={34} fill={good ? '#22C55E' : ART} stroke={INK} strokeWidth={5} />
      <text textAnchor="middle" y={11} fontFamily="IX" fontSize={30} fill="#fff">{good ? 'HELD UP' : 'WORKED WORSE'}</text>
    </g>
  </g>
);

/** Captions: 2-3 words, the word being spoken highlighted. */
const Captions: React.FC<{ f: number }> = ({ f }) => {
  const s = f / FPS;
  let i = W.findIndex(([, a, b]) => s >= a - 0.05 && s < b + 0.25);
  if (i < 0) { const prev = W.findIndex(([, a]) => a > s) - 1; if (prev < 0 || s - W[prev][2] > 0.6) return null; i = prev; }
  // group: break at punctuation or every 3 words
  let g0 = i; while (g0 > 0 && i - g0 < 2 && !/[.,?!]$/.test(W[g0 - 1][0])) g0--;
  const grp: number[] = []; for (let k = g0; k < W.length && grp.length < 3; k++) { grp.push(k); if (/[.,?!]$/.test(W[k][0]) && k >= i) break; }
  const k = spring({ frame: f - Math.round(W[g0][1] * FPS), fps: FPS, config: { damping: 14, stiffness: 220 } });
  return (
    <div style={{ position: 'absolute', left: 30, right: 30, top: 1540, textAlign: 'center', fontFamily: 'IX', fontSize: 88, lineHeight: 1.05, textTransform: 'uppercase', transform: `scale(${0.85 + 0.15 * k})` }}>
      {grp.map((j) => (
        <span key={j} style={{ display: 'inline-block', margin: '0 12px', color: j === i ? '#FFB020' : '#fff', WebkitTextStroke: `10px ${INK}`, paintOrder: 'stroke fill', textShadow: '0 6px 0 rgba(31,26,23,.25)' }}>
          {W[j][0].replace(/[,]$/, '')}
        </span>
      ))}
    </div>
  );
};

export const LegPumpPro: React.FC = () => {
  const f = useCurrentFrame();
  const vis = (a: number, b: number) => cl((f - a) / 8) * (1 - cl((f - (b - 8)) / 8));
  const bounce = (on: boolean) => (on ? Math.max(0, Math.sin(f * 0.82)) ** 0.8 : 0);
  // camera on the office scene: wide, then push to the leg
  const zoomCalf = ramp(f, SC.calf - 24, 22);
  const camS = lerp(1, 2.4, zoomCalf), camX = lerp(0, -(560 * 2.4 - 540), zoomCalf), camY = lerp(0, -(1200 * 2.4 - 960), zoomCalf);
  const officeOn = f < SC.sci;
  const sitStill = f >= SC.sit;
  const lift = f < SC.sit ? bounce(true) : f >= SC.cta ? bounce(f < SC.cta + 50) : 0;
  const standK = ramp(f, SC.cta + 52, 26), walkK = ramp(f, SC.cta + 72, 50);
  const art = ramp(f, t(find('climb')) - 30, 26), vein = ramp(f, t(find('feet')) - 6, 30), pool = ramp(f, t(find('sit')), 30) * (1 - ramp(f, SC.cta, 20));
  // calf close-up: a circle opens from the leg
  const calfOpen = ramp(f, SC.calf, 18) * (1 - ramp(f, SC.sci - 10, 14));
  const sq = Math.max(0, Math.sin((f - SC.calf) * 0.2)) ** 1.6;
  const flow = (f - SC.calf) * 4 + sq * 40;
  const valveK = ramp(f, SC.valve + 6, 14);
  const sciOn = vis(SC.sci, SC.cta + 8), sciIn = spring({ frame: f - SC.sci, fps: FPS, config: { damping: 13 } });
  const panels = ramp(f, t(find('one', find('hours'))) - 10, 16);
  const tapOn = f >= t(find('fidgeted')) - 4 && f < SC.result + 10;
  const tap = tapOn && Math.floor((f - t(find('fidgeted'))) / 22) % 2 === 0 ? Math.max(0, Math.sin(f * 0.82)) : 0;
  const clockK = cl((f - SC.sci) / (SC.result - SC.sci));
  const artK = ramp(f, SC.result + 6, 20), meterK = ramp(f, t(find('worked')) - 6, 24);
  const v1 = spring({ frame: f - t(find('worse')), fps: FPS, config: { damping: 11 } });
  const v2 = spring({ frame: f - t(find('not')), fps: FPS, config: { damping: 11 } });
  const ctaOn = f >= SC.cta;
  return (
    <AbsoluteFill style={{ background: `linear-gradient(180deg, ${SKY1} 0%, ${SKY2} 70%)`, fontFamily: 'IX' }}>
      <Fonts />
      <Audio src={staticFile('audio/legpump_el.wav')} />
      <Audio src={staticFile('audio/bed20.wav')} volume={0.08} loop />
      {/* soft sun blobs */}
      <div style={{ position: 'absolute', left: -160, top: -200, width: 700, height: 700, borderRadius: '50%', background: 'radial-gradient(circle,#FFD58A88,transparent 66%)' }} />
      <div style={{ position: 'absolute', right: -220, top: 380, width: 760, height: 760, borderRadius: '50%', background: 'radial-gradient(circle,#FFC46A44,transparent 66%)' }} />
      <svg viewBox="0 0 1080 1920" style={{ position: 'absolute', inset: 0 }}>
        {/* ── office (hook, sit, cta) ── */}
        {((officeOn && calfOpen < 0.99) || ctaOn) && (
          <g transform={`translate(${camX} ${camY}) scale(${camS})`} opacity={ctaOn ? cl((f - SC.cta) / 8) : 1 - cl((f - (SC.sci - 8)) / 8)}>
            <rect x={-400} y={1395} width={1900} height={700} fill={FLOOR} />
            <rect x={-400} y={1395} width={1900} height={12} fill={FLOOR2} />
            <Desk />
            <g transform={`translate(${walkK * 900} 0)`}>
              {standK < 0.02 ? (
                <>
                  <Chair />
                  <Sitter f={f} lift={lift} mood={ctaOn ? 'happy' : f < SC.sit ? 'focus' : 'calm'} vessels={sitStill && !ctaOn ? { art, vein, pool } : ctaOn ? { art: 1, vein: 1, pool: 0 } : undefined} heart={sitStill ? ramp(f, t(find('heart')) - 8, 10) : 0} />
                </>
              ) : (
                <g>
                  <g transform={`translate(${-walkK * 900} 0)`}><Chair /></g>
                  {/* standing and walking out, happy */}
                  <g transform={`translate(${lerp(0, 120, standK)} ${lerp(0, -170, standK)})`}>
                    <path d="M 300 1086 C 270 950 290 790 360 730 C 400 700 470 702 500 744 C 540 800 530 960 470 1086 Z" fill={SKIN} stroke={INK} strokeWidth={7} />
                    <circle cx={420} cy={600} r={112} fill={SKIN} stroke={INK} strokeWidth={7} />
                    <Face x={430} y={600} mood="happy" />
                    {(() => { const ph = f * 0.35; const s1 = Math.sin(ph) * 26, s2 = -s1; return (<>
                      <Limb a={[370, 1080]} b={[370 + s1, 1380 + 150]} w={88} /><Limb a={[420, 1080]} b={[420 + s2, 1380 + 150]} w={88} />
                      <ellipse cx={400 + s1} cy={1545} rx={62} ry={18} fill={INK} /><ellipse cx={450 + s2} cy={1545} rx={62} ry={18} fill={INK} />
                      <Limb a={[410, 800]} b={[410 - s1 * 1.4, 1010]} w={52} />
                    </>); })()}
                  </g>
                </g>
              )}
            </g>
            {/* magnifier on the hook: the vein racing up while the leg bounces */}
            {f < SC.sit + 10 && (
              <g opacity={cl((f - 30) / 10) * (1 - cl((f - SC.sit) / 10))}>
                <line x1={610} y1={1190} x2={830} y2={1050} stroke={INK} strokeWidth={5} />
                <circle cx={610} cy={1190} r={8} fill={INK} />
                <g transform="translate(870 1010)"><VeinView f={f} speed={7} r={150} /></g>
              </g>
            )}
            {sitStill && f < SC.calf && (
              <g>
                <g opacity={cl((f - SC.sit - 10) / 10)}><Pill x={250} y={700} text="STILL" color={ART} /></g>
                <g opacity={ramp(f, t(find('heart')) - 8, 8)}><Pill x={600} y={790} text="HEART" /></g>
                <g opacity={ramp(f, t(find('feet')), 8)}><Pill x={860} y={1290} text="FEET" /></g>
                <g opacity={ramp(f, t(find('uphill')) - 4, 6)} transform={`translate(880 980) scale(${pop(f, t(find('uphill')) - 4)})`}>
                  <path d="M 0 -120 L 60 -40 L 24 -40 L 24 110 L -24 110 L -24 -40 L -60 -40 Z" fill={VEIN} stroke={INK} strokeWidth={7} strokeLinejoin="round" />
                  <Pill x={0} y={170} text="UPHILL" color={VEIN} />
                </g>
                <g opacity={pool}><Pill x={800} y={1180} text="POOLING" color="#7C3AED" /></g>
              </g>
            )}
          </g>
        )}
        {/* ── calf close-up opening as a circle from the leg ── */}
        {calfOpen > 0 && (
          <g>
            <clipPath id="open"><circle cx={560} cy={960} r={lerp(0, 1300, calfOpen)} /></clipPath>
            <g clipPath="url(#open)">
              <rect width={1080} height={1920} fill="#FFF3DF" />
              <g transform={`translate(0 ${lerp(30, 0, calfOpen)})`}>
                <CalfSection f={f} squeeze={sq} valves={valveK} flow={flow} />
              </g>
              <g opacity={ramp(f, t(find('calf')) - 4, 8)}><Pill x={200} y={520} text="CALF MUSCLE" color={MUS2} /><line x1={300} y1={540} x2={380} y2={620} stroke={INK} strokeWidth={5} /></g>
              <g opacity={ramp(f, t(find('pump')) - 6, 8)}><Pill x={880} y={460} text="VEIN" color={VEIN} /><line x1={830} y1={480} x2={590} y2={560} stroke={INK} strokeWidth={5} /></g>
              <g opacity={ramp(f, t(find('pushes')) - 6, 8) * (1 - valveK)} transform={`translate(900 820) scale(${0.9 + 0.1 * sq})`}>
                <path d="M 0 -120 L 60 -40 L 24 -40 L 24 110 L -24 110 L -24 -40 L -60 -40 Z" fill="#22C55E" stroke={INK} strokeWidth={7} strokeLinejoin="round" />
                <Pill x={0} y={170} text="BLOOD UP" color="#15803D" />
              </g>
              {/* valve zoom inset */}
              <g opacity={valveK} transform={`translate(880 900) scale(${lerp(0.6, 1, valveK)})`}>
                <line x1={-150} y1={-110} x2={-300} y2={-330} stroke={INK} strokeWidth={5} opacity={0} />
                <VeinView f={f - SC.valve} speed={4 * (1 - 0.6 * (1 - sq))} squeeze={sq} valves r={170} />
                <Pill x={0} y={-215} text="ONE-WAY VALVE" />
                <g transform={`translate(0 ${250 + Math.sin(f * 0.3) * 6})`} opacity={1 - sq}>
                  <circle r={40} fill={ART} stroke={INK} strokeWidth={6} />
                  <path d="M -16 -16 L 16 16 M 16 -16 L -16 16" stroke="#fff" strokeWidth={8} strokeLinecap="round" />
                </g>
              </g>
            </g>
            <circle cx={560} cy={960} r={lerp(0, 1300, calfOpen)} fill="none" stroke={INK} strokeWidth={10} opacity={calfOpen < 0.98 ? 1 : 0} />
          </g>
        )}
        {/* ── the study ── */}
        {sciOn > 0 && f < END && (
          <g opacity={sciOn}>
            <g transform={`translate(${lerp(-400, 0, sciIn)} 0)`} opacity={1 - panels}>
              <Scientist f={f} x={540} y={760} s={1.5} />
            </g>
            <g opacity={panels}>
              <g transform="translate(540 300)">
                <circle r={92} fill="#fff" stroke={INK} strokeWidth={8} />
                {Array.from({ length: 12 }, (_, i) => <line key={i} x1={Math.sin(i * Math.PI / 6) * 72} y1={-Math.cos(i * Math.PI / 6) * 72} x2={Math.sin(i * Math.PI / 6) * 82} y2={-Math.cos(i * Math.PI / 6) * 82} stroke={INK} strokeWidth={5} />)}
                <line x1={0} y1={0} x2={Math.sin(clockK * Math.PI * 6) * 64} y2={-Math.cos(clockK * Math.PI * 6) * 64} stroke={INK} strokeWidth={8} strokeLinecap="round" />
                <line x1={0} y1={0} x2={Math.sin(clockK * Math.PI) * 44} y2={-Math.cos(clockK * Math.PI) * 44} stroke={ORD} strokeWidth={10} strokeLinecap="round" />
                <circle r={9} fill={INK} />
                <Pill x={0} y={140} text="3 HOURS SITTING" bg="#FFE8B8" />
              </g>
              <StudyLeg x={90} f={f} label="STILL" tone={ART} tap={0} artery={artK} meter={meterK} verdict={v1} good={false} />
              <StudyLeg x={570} f={f} label="FIDGETING" tone="#16A34A" tap={tap} artery={artK} meter={meterK} verdict={v2} good />
              <g opacity={ramp(f, t(find('minute')) - 6, 8) * (1 - artK)}><Pill x={780} y={1480} text="1 MIN IN EVERY 5" color="#15803D" bg="#DCFCE7" /></g>
              <g opacity={meterK}><text x={540} y={500} textAnchor="middle" fontFamily="IX" fontSize={30} fill={INK} letterSpacing={1}>HOW WELL THE ARTERY WIDENS</text></g>
              <text x={540} y={1500} textAnchor="middle" fontFamily="IS" fontSize={26} fill="#7A5A2A" opacity={v1}>Morishima et al. 2016 · 11 healthy adults</text>
            </g>
          </g>
        )}
      </svg>
      {f < END && <Captions f={f} />}
      {/* end card */}
      <AbsoluteFill style={{ opacity: cl((f - END) / 10), alignItems: 'center', justifyContent: 'center', flexDirection: 'column', background: `linear-gradient(180deg, ${SKY1}, ${SKY2})` }}>
        <Img src={staticFile('brand/logo-wf-light.webp')} style={{ width: 760 }} />
        <div style={{ marginTop: 60, fontSize: 86, textAlign: 'center', lineHeight: 1.05, color: INK }}>TRAIN WITH<br /><span style={{ color: ORD }}>PROOF.</span></div>
        <div style={{ marginTop: 46, padding: '22px 46px', borderRadius: 60, background: OR, color: '#fff', fontSize: 34, letterSpacing: '.16em', border: `5px solid ${INK}` }}>FOLLOW FOR MORE</div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
