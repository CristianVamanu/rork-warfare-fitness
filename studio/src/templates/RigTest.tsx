import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { Rig, POSES, walkPose, WALK_STRIDE } from './Rig';

/** Quality check: the walk cycle in 8 phases, plus every other pose. */
export const RigTest: React.FC = () => {
  const f = useCurrentFrame();
  const phases = Array.from({ length: 8 }, (_, i) => (i / 8) * Math.PI * 2);
  return (
    <AbsoluteFill style={{ background: '#FFF4E4' }}>
      <svg viewBox="0 0 2400 1500" style={{ width: '100%', height: '100%' }}>
        <line x1={0} y1={700} x2={2400} y2={700} stroke="#C9A57A" strokeWidth={4} />
        {phases.map((p, i) => <Rig key={i} pose={walkPose(p)} x={150 + i * 290} y={700} s={0.7} f={f} mood="happy" />)}
        <line x1={0} y1={1450} x2={2400} y2={1450} stroke="#C9A57A" strokeWidth={4} />
        {(['stand', 'front', 'press', 'hang', 'carry', 'sit'] as const).map((k, i) => <Rig key={k} pose={POSES[k]} x={220 + i * 390} y={1450} s={0.7} f={f} />)}
        <text x={20} y={40} fontSize={30}>stride per radian {WALK_STRIDE.toFixed(1)}</text>
      </svg>
    </AbsoluteFill>
  );
};
