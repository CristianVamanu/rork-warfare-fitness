'use client';

/**
 * A challenge result inside a community post: the challenge's pack, the
 * result in big type, and a way in for whoever is reading. Every result
 * posted is an invitation to take the same challenge.
 */
import Link from 'next/link';
import { ChevronRight, ShieldCheck } from 'lucide-react';
import { PrintedPack } from './PrintedPack';
import { isPackColor } from '@/lib/challengePack';
import { TierBadge } from './TierBadge';
import { isDailyLevel, isTier } from '@/lib/challengeDaily';
import type { ChallengeCard } from '@/types';

export function ChallengeResultCard({ card }: { card: ChallengeCard }) {
  const print = { color: isPackColor(card.color) ? card.color : 'gold' as const, big: card.big || '', mid: card.mid ?? '', small: 'Challenge pack' };
  return (
    <Link href={`/community/challenges/${card.challengeId}`} className="mt-3 flex items-center gap-3.5 rounded-2xl border border-accent/30 p-3 hover:border-accent/60 transition-colors"
      style={{ background: 'linear-gradient(135deg, rgb(var(--accent-rgb) / 0.14), rgba(0,0,0,0.25))' }}>
      <PrintedPack print={print} w={66} sheen={false} className="flex-shrink-0" />
      <div className="flex-1 min-w-0">
        <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-accent flex items-center gap-1.5">Challenge{card.verified && <ShieldCheck className="w-3 h-3" />}</p>
        <p className="text-sm font-bold text-white truncate">{card.title}</p>
        <p className="text-2xl font-black italic text-white uppercase leading-tight tabular-nums truncate">{card.line}</p>
        {card.sub && <p className="text-[11px] text-text-secondary truncate">{card.sub}</p>}
        {(isTier(card.tier) || isDailyLevel(card.level)) && <div className="mt-1"><TierBadge tier={isTier(card.tier) ? card.tier : null} level={isDailyLevel(card.level) ? card.level : null} /></div>}
        <p className="text-xs font-bold text-accent mt-1 flex items-center gap-0.5">Take the challenge <ChevronRight className="w-3.5 h-3.5" /></p>
      </div>
    </Link>
  );
}
