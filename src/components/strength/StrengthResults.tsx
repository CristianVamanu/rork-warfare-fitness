'use client';

import { useState } from 'react';
import Link from 'next/link';
import { RankAward } from './RankAward';
import { motion } from 'framer-motion';
import type { WorkoutScore } from '@/lib/strength/server';
import { RankBadge } from './StrengthBits';

/** Shown once a saved workout has been rated: one row per ranked lift, with a
 *  bigger moment only when a new rank was reached. */
export function StrengthResults({ score }: { score: WorkoutScore | null }) {
  // The award moment plays once per result: the first new rank, or a first rating that lands above Recruit.
  const [seen, setSeen] = useState<WorkoutScore | null>(null);
  const top = score?.results.find((r) => !r.held && (r.rankUp || (r.prevBest === null && r.rank > 0))) ?? null;
  const award = score && seen !== score && top ? { lift: top.name, rank: top.rank, rankName: top.rankName, score: top.score, prevScore: top.prevBest, first: top.prevBest === null, nextLine: top.nextRankName ? `${top.toNext} points to ${top.nextRankName}` : 'Top rank reached' } : null;
  const award$ = <RankAward award={award} onClose={() => setSeen(score)} />;
  if (!score) return null;
  if (!score.results.length) {
    if (!score.needs.length) return null;
    return (
      <div className="mb-4 rounded-2xl border border-white/10 bg-surface-elevated p-3.5 text-left">
        <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-accent">Strength ranks</p>
        <p className="text-sm text-text-secondary mt-1">
          Add your {score.needs.join(' and ')} to your profile and your lifts will be rated next time.{' '}
          <Link href="/profile" className="font-bold text-accent">Open profile</Link>
        </p>
      </div>
    );
  }
  return (
    <div className="mb-4 space-y-2 text-left">
      {award$}
      <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-accent">Strength result</p>
      {score.results.map((r) => r.held ? (
        <div key={r.exerciseId} className="rounded-2xl border border-white/10 bg-surface-elevated p-3.5">
          <p className="text-sm font-bold text-white">{r.name}</p>
          <p className="text-xs text-text-secondary mt-0.5">This lift is far above the top standard, so it is being checked before it counts toward your rank.</p>
        </div>
      ) : (
        <motion.div key={r.exerciseId} initial={r.rankUp ? { scale: 0.9, opacity: 0 } : false} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', bounce: 0.45 }}
          className={`rounded-2xl border p-3.5 flex items-center gap-3 ${r.rankUp ? 'border-accent/60 bg-accent/10' : 'border-white/10 bg-surface-elevated'}`}>
          <RankBadge rank={r.rank} size={r.rankUp ? 72 : 52} />
          <div className="flex-1 min-w-0">
            {r.rankUp && <p className="text-[10px] font-black uppercase tracking-[0.2em] text-accent">New rank unlocked</p>}
            <p className="text-sm font-bold text-white truncate">{r.name}</p>
            <p className="text-xs text-text-secondary">
              <b className="text-white">{r.rankName}</b>
              {r.prevBest !== null && r.score !== r.prevBest && <span className={r.score > r.prevBest ? 'text-success' : ''}> · {r.score > r.prevBest ? '+' : ''}{r.score - r.prevBest} vs your best</span>}
              {r.prevBest === null && ' · first rating'}
            </p>
            {r.nextRankName && <p className="text-[11px] text-text-tertiary mt-0.5">{r.toNext} points to {r.nextRankName}</p>}
          </div>
          <div className="text-right">
            <p className="text-2xl font-black text-white leading-none tabular-nums">{r.score}</p>
            <p className="text-[10px] text-text-tertiary">/ 1000</p>
          </div>
        </motion.div>
      ))}
      <Link href="/strength" className="block text-center text-xs font-bold text-accent pt-1">See your strength ranks</Link>
    </div>
  );
}
