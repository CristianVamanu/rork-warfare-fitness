import React from 'react';

/**
 * A jointed 2D character. Every limb hangs off its parent joint
 * (pelvis → hip → knee → ankle, chest → shoulder → elbow → wrist), so the
 * figure always has exactly two arms, two hands and two legs, joined in the
 * right places. Limbs are drawn as one continuous outline per chain, so
 * joints never show seams or gaps.
 *
 * Angles are in degrees. Side view faces +x: 0 points straight down and a
 * positive angle swings the limb forward. Front view: 0 is down and a
 * positive angle swings the limb out, away from the body.
 * Feet rest at y = 0; x is the body's centre.
 */
const INK = '#1F1A17';
type P = [number, number];
const rad = (d: number) => (d * Math.PI) / 180;

// Bone lengths at scale 1.
const L = { thigh: 172, shin: 166, ankle: 24, spine: 196, neck: 34, headR: 74, upper: 140, fore: 130 };

export type LimbPose = { a: number; b: number };          // a: upper bone angle, b: bend at the middle joint
export type Pose = {
  view: 'side' | 'front';
  lean?: number;                                          // torso tilt, degrees (side: + forward)
  armL: LimbPose; armR: LimbPose; legL: LimbPose; legR: LimbPose;
  lift?: number;                                          // raise the whole body (px), e.g. for the walk bob
};

/** Side-view walk at phase p (radians). Opposite arm swings with each leg. */
export function walkPose(p: number): Pose {
  const leg = (q: number): LimbPose => ({ a: 24 * Math.sin(q), b: 6 + 46 * Math.pow(Math.max(0, Math.cos(q)), 1.6) });
  const arm = (q: number): LimbPose => ({ a: -20 * Math.sin(q), b: 14 + 12 * Math.max(0, -Math.sin(q)) });
  return { view: 'side', lean: 4, legR: leg(p), legL: leg(p + Math.PI), armR: arm(p), armL: arm(p + Math.PI) };
}
/** How far the body travels per radian of walk phase, so the planted foot does not slide. */
export const WALK_STRIDE = ((L.thigh + L.shin) * Math.sin(rad(24)) * 2) / Math.PI;

export const POSES: Record<string, Pose> = {
  stand: { view: 'side', lean: 0, armL: { a: 4, b: 10 }, armR: { a: -2, b: 10 }, legL: { a: 2, b: 2 }, legR: { a: -2, b: 2 } },
  front: { view: 'front', armL: { a: 9, b: 6 }, armR: { a: 9, b: 6 }, legL: { a: 4, b: 0 }, legR: { a: 4, b: 0 } },
  press: { view: 'front', armL: { a: 128, b: 46 }, armR: { a: 128, b: 46 }, legL: { a: 6, b: 0 }, legR: { a: 6, b: 0 } },
  hang: { view: 'front', armL: { a: 168, b: 0 }, armR: { a: 168, b: 0 }, legL: { a: 3, b: 0 }, legR: { a: 3, b: 0 } },
  sit: { view: 'side', lean: -12, armL: { a: 30, b: 70 }, armR: { a: 34, b: 74 }, legL: { a: 92, b: 92 }, legR: { a: 88, b: 88 } },
  carry: { view: 'front', armL: { a: 14, b: 0 }, armR: { a: 14, b: 0 }, legL: { a: 5, b: 0 }, legR: { a: 5, b: 0 } },
};

function dir(view: 'side' | 'front', side: 1 | -1, angle: number): P {
  // side view: forward is +x. front view: outward is side * x.
  const s = Math.sin(rad(angle)), c = Math.cos(rad(angle));
  return view === 'side' ? [s, c] : [side * s, c];
}
const add = (p: P, d: P, l: number): P => [p[0] + d[0] * l, p[1] + d[1] * l];

/** Joint positions for a pose, before the body is dropped onto the ground. */
function solve(pose: Pose) {
  const v = pose.view, lean = pose.lean ?? 0;
  const pelvis: P = [0, 0];
  const up = dir('side', 1, 180 + lean);                 // spine direction (up, tilted by lean)
  const spineDir: P = v === 'side' ? [-up[0], up[1]] : [0, -1];
  const chest = add(pelvis, spineDir, L.spine);
  const neckTop = add(chest, spineDir, L.neck);
  const head: P = add(neckTop, spineDir, L.headR * 0.9);
  const hipOff = v === 'front' ? 34 : 0, shOff = v === 'front' ? 70 : 0;
  const legChain = (side: 1 | -1, lp: LimbPose) => {
    const hip: P = [pelvis[0] + side * hipOff, pelvis[1]];
    const knee = add(hip, dir(v, side, lp.a), L.thigh);
    // the knee bends backward in side view; in front view a bend points the shin back in
    const ankle = add(knee, dir(v, side, v === 'side' ? lp.a - lp.b : lp.a - lp.b * 0.3), L.shin);
    return { hip, knee, ankle };
  };
  const armChain = (side: 1 | -1, ap: LimbPose) => {
    const sh: P = [chest[0] + side * shOff, chest[1] + 10];
    const elbow = add(sh, dir(v, side, ap.a), L.upper);
    const wrist = add(elbow, dir(v, side, v === 'side' ? ap.a + ap.b : ap.a + ap.b), L.fore);
    return { sh, elbow, wrist };
  };
  return { pelvis, chest, neckTop, head, legL: legChain(-1, pose.legL), legR: legChain(1, pose.legR), armL: armChain(-1, pose.armL), armR: armChain(1, pose.armR) };
}

/** One continuous limb: an outline pass, then the fill, so joints never show a seam. */
function Chain({ pts, w, fill, sleeve, sleeveLen = 0.55 }: { pts: P[]; w: number[]; fill: string; sleeve?: string; sleeveLen?: number }) {
  const seg = (o: number, color: string, sl?: boolean) => (
    <g>
      {pts.slice(0, -1).map((p, i) => {
        const q = pts[i + 1];
        const end: P = sl && i === 0 ? [p[0] + (q[0] - p[0]) * sleeveLen, p[1] + (q[1] - p[1]) * sleeveLen] : q;
        if (sl && i > 0) return null;
        return <line key={i} x1={p[0]} y1={p[1]} x2={end[0]} y2={end[1]} stroke={color} strokeWidth={(w[i] + w[i + 1]) / 2 + o} strokeLinecap="round" />;
      })}
      {!sl && pts.map((p, i) => <circle key={'j' + i} cx={p[0]} cy={p[1]} r={w[i] / 2 + o / 2} fill={color} />)}
    </g>
  );
  return (<g>{seg(12, INK)}{seg(0, fill)}{sleeve && seg(0, sleeve, true)}</g>);
}

function Hand({ at, toward, fill, r = 25 }: { at: P; toward: P; fill: string; r?: number }) {
  const a = Math.atan2(at[1] - toward[1], at[0] - toward[0]) * 180 / Math.PI;
  return (
    <g transform={`translate(${at[0]} ${at[1]}) rotate(${a - 90})`}>
      <ellipse cx={0} cy={r * 0.5} rx={r * 0.92} ry={r * 1.1} fill={fill} stroke={INK} strokeWidth={6} />
      <ellipse cx={r * 0.78} cy={r * 0.2} rx={r * 0.32} ry={r * 0.55} fill={fill} stroke={INK} strokeWidth={5} transform={`rotate(-28 ${r * 0.78} ${r * 0.2})`} />
    </g>
  );
}
function Shoe({ at, view, side, flip }: { at: P; view: 'side' | 'front'; side: 1 | -1; flip?: number }) {
  if (view === 'front') return <path d={`M ${at[0] - 30} ${at[1] + 22} Q ${at[0] - 32} ${at[1] - 6} ${at[0]} ${at[1] - 8} Q ${at[0] + 32} ${at[1] - 6} ${at[0] + 30} ${at[1] + 22} Z`} fill="#2563EB" stroke={INK} strokeWidth={5} />;
  const t = flip ?? 0;
  return (
    <g transform={`translate(${at[0]} ${at[1]}) rotate(${t})`}>
      <path d="M -26 -14 Q -30 22 -18 24 L 70 24 Q 82 22 78 8 Q 70 -6 34 -10 L 10 -22 Q -16 -26 -26 -14 Z" fill="#2563EB" stroke={INK} strokeWidth={5} strokeLinejoin="round" />
      <path d="M -20 22 L 72 22" stroke="#fff" strokeWidth={6} strokeLinecap="round" />
      {side < 0 && <path d="M -26 -14 Q -30 22 -18 24 L 70 24 Q 82 22 78 8 Q 70 -6 34 -10 L 10 -22 Q -16 -26 -26 -14 Z" fill="#00000030" />}
    </g>
  );
}

export const Rig: React.FC<{
  pose: Pose; x: number; y: number; s?: number; f?: number;
  skin?: string; shade?: string; shirt?: string; shorts?: string; hair?: string; mood?: 'calm' | 'happy' | 'focus';
  grounded?: boolean; holding?: (hand: 'L' | 'R', at: P) => React.ReactNode;
}> = ({ pose, x, y, s = 1, f = 0, skin = '#F2C9A6', shade = '#D9A882', shirt = '#1E3A8A', shorts = '#2B2F3A', hair = '#3B2A20', mood = 'calm', grounded = true, holding }) => {
  const J = solve(pose);
  // Drop the body so the lowest ankle sits on the ground: no floating, no sinking.
  const low = Math.max(J.legL.ankle[1], J.legR.ankle[1]);
  const dy = grounded ? -(low + L.ankle) - (pose.lift ?? 0) : 0;
  const v = pose.view;
  const blink = Math.max(0, 1 - Math.abs(((f % 110) - 55) / 3));
  const shirtDark = shirt + 'CC';
  const torso = v === 'side'
    ? (() => { const [cx, cy] = J.chest, [px, py] = J.pelvis; return `M ${px - 52} ${py + 12} C ${px - 66} ${py - 70} ${cx - 80} ${cy + 40} ${cx - 58} ${cy - 10} Q ${cx} ${cy - 38} ${cx + 52} ${cy - 6} C ${cx + 80} ${cy + 50} ${px + 60} ${py - 60} ${px + 52} ${py + 12} Z`; })()
    : (() => { const [cx, cy] = J.chest; return `M ${cx - 92} ${cy - 2} Q ${cx} ${cy - 30} ${cx + 92} ${cy - 2} L ${cx + 72} ${cy + 120} Q ${cx + 58} ${cy + 180} ${cx + 66} ${J.pelvis[1] + 14} L ${cx - 66} ${J.pelvis[1] + 14} Q ${cx - 58} ${cy + 180} ${cx - 72} ${cy + 120} Z`; })();
  const legPts = (c: ReturnType<typeof solve>['legL']): P[] => [c.hip, c.knee, c.ankle];
  const armPts = (c: ReturnType<typeof solve>['armL']): P[] => [c.sh, c.elbow, c.wrist];
  const wLeg = [62, 50, 38], wArm = [40, 33, 28];
  const footTilt = (c: ReturnType<typeof solve>['legL']) => Math.max(-10, Math.min(30, (c.ankle[1] - Math.max(J.legL.ankle[1], J.legR.ankle[1])) * -0.25));
  const [hx, hy] = J.head;
  const head = v === 'side' ? (
    <g>
      <rect x={J.neckTop[0] - 18} y={J.neckTop[1] - 8} width={36} height={J.chest[1] - J.neckTop[1] + 14} rx={14} fill={shade} stroke={INK} strokeWidth={6} />
      <path d={`M ${hx - 66} ${hy + 6} C ${hx - 70} ${hy - 70} ${hx + 40} ${hy - 92} ${hx + 66} ${hy - 22} L ${hx + 80} ${hy + 6} L ${hx + 66} ${hy + 14} C ${hx + 66} ${hy + 50} ${hx + 40} ${hy + 78} ${hx + 4} ${hy + 76} C ${hx - 40} ${hy + 74} ${hx - 64} ${hy + 44} ${hx - 66} ${hy + 6} Z`} fill={skin} stroke={INK} strokeWidth={6} strokeLinejoin="round" />
      <path d={`M ${hx - 30} ${hy - 4} q -14 14 0 30`} stroke={INK} strokeWidth={5} fill={skin} strokeLinecap="round" />
      <path d={`M ${hx - 68} ${hy + 2} C ${hx - 76} ${hy - 80} ${hx + 26} ${hy - 104} ${hx + 64} ${hy - 30} C ${hx + 30} ${hy - 50} ${hx - 10} ${hy - 44} ${hx - 30} ${hy - 22} C ${hx - 46} ${hy - 30} ${hx - 60} ${hy - 14} ${hx - 68} ${hy + 2} Z`} fill={hair} stroke={INK} strokeWidth={5} strokeLinejoin="round" />
      <ellipse cx={hx + 38} cy={hy - 6} rx={7} ry={11 * (1 - 0.9 * blink)} fill={INK} />
      <path d={`M ${hx + 26} ${hy - 26} L ${hx + 54} ${hy - 24}`} stroke={INK} strokeWidth={5} strokeLinecap="round" />
      <path d={mood === 'happy' ? `M ${hx + 36} ${hy + 34} Q ${hx + 52} ${hy + 46} ${hx + 64} ${hy + 32}` : `M ${hx + 42} ${hy + 38} L ${hx + 62} ${hy + 36}`} stroke={INK} strokeWidth={5} fill="none" strokeLinecap="round" />
    </g>
  ) : (
    <g>
      <rect x={hx - 20} y={J.neckTop[1] - 8} width={40} height={J.chest[1] - J.neckTop[1] + 14} rx={14} fill={shade} stroke={INK} strokeWidth={6} />
      <ellipse cx={hx - 70} cy={hy + 8} rx={12} ry={20} fill={skin} stroke={INK} strokeWidth={5} /><ellipse cx={hx + 70} cy={hy + 8} rx={12} ry={20} fill={skin} stroke={INK} strokeWidth={5} />
      <ellipse cx={hx} cy={hy} rx={68} ry={80} fill={skin} stroke={INK} strokeWidth={6} />
      <path d={`M ${hx - 70} ${hy - 6} C ${hx - 74} ${hy - 96} ${hx + 74} ${hy - 96} ${hx + 70} ${hy - 6} C ${hx + 50} ${hy - 44} ${hx - 50} ${hy - 44} ${hx - 70} ${hy - 6} Z`} fill={hair} stroke={INK} strokeWidth={5} />
      {[-1, 1].map((k) => <ellipse key={k} cx={hx + k * 26} cy={hy + 4} rx={8} ry={12 * (1 - 0.9 * blink)} fill={INK} />)}
      {[-1, 1].map((k) => <path key={'b' + k} d={`M ${hx + k * 14} ${hy - 20} L ${hx + k * 40} ${hy - 22}`} stroke={INK} strokeWidth={5} strokeLinecap="round" />)}
      <path d={mood === 'happy' ? `M ${hx - 20} ${hy + 40} Q ${hx} ${hy + 56} ${hx + 20} ${hy + 40}` : `M ${hx - 16} ${hy + 44} L ${hx + 16} ${hy + 44}`} stroke={INK} strokeWidth={5} fill="none" strokeLinecap="round" />
    </g>
  );
  // side view: far limbs (left) first and darker, then torso, near limbs (right) last
  const far = v === 'side';
  return (
    <g transform={`translate(${x} ${y}) scale(${s}) translate(0 ${dy})`}>
      {grounded && <ellipse cx={(J.legL.ankle[0] + J.legR.ankle[0]) / 2 + (v === 'side' ? 20 : 0)} cy={-dy} rx={v === 'side' ? 140 : 120} ry={14} fill="#00000020" />}
      {far && <Chain pts={armPts(J.armL)} w={wArm} fill={shade} sleeve={shirtDark} />}
      {far && <Hand at={J.armL.wrist} toward={J.armL.elbow} fill={shade} />}
      {far && <Chain pts={legPts(J.legL)} w={wLeg} fill={shade} sleeve={shorts} sleeveLen={0.62} />}
      {far && <Shoe at={J.legL.ankle} view={v} side={-1} flip={footTilt(J.legL)} />}
      {!far && ['L', 'R'].map((k) => { const c = k === 'L' ? J.legL : J.legR; return (<g key={k}><Chain pts={legPts(c)} w={wLeg} fill={skin} sleeve={shorts} sleeveLen={0.62} /><Shoe at={c.ankle} view={v} side={k === 'L' ? -1 : 1} /></g>); })}
      <path d={torso} fill={shirt} stroke={INK} strokeWidth={7} strokeLinejoin="round" />
      <path d={v === 'side' ? `M ${J.pelvis[0] - 54} ${J.pelvis[1] - 30} L ${J.pelvis[0] + 54} ${J.pelvis[1] - 30} L ${J.pelvis[0] + 56} ${J.pelvis[1] + 34} L ${J.pelvis[0] - 56} ${J.pelvis[1] + 34} Z` : `M ${-70} ${J.pelvis[1] - 24} L 70 ${J.pelvis[1] - 24} L 74 ${J.pelvis[1] + 40} L -74 ${J.pelvis[1] + 40} Z`} fill={shorts} stroke={INK} strokeWidth={6} strokeLinejoin="round" />
      {far && <Chain pts={legPts(J.legR)} w={wLeg} fill={skin} sleeve={shorts} sleeveLen={0.62} />}
      {far && <Shoe at={J.legR.ankle} view={v} side={1} flip={footTilt(J.legR)} />}
      {head}
      {(far ? ['R'] : ['L', 'R']).map((k) => { const c = k === 'L' ? J.armL : J.armR; return (
        <g key={'a' + k}>
          <Chain pts={armPts(c)} w={wArm} fill={skin} sleeve={shirt} />
          <Hand at={c.wrist} toward={c.elbow} fill={skin} />
          {holding?.(k as 'L' | 'R', c.wrist)}
        </g>); })}
      {far && holding?.('L', J.armL.wrist)}
    </g>
  );
};
