/**
 * The badge a daily challenge pays at each level: bronze for beginner,
 * silver for intermediate, gold for advanced. A small medal and the word.
 */
import { Medal } from 'lucide-react';
import { TIER_COLOR, TIER_LABEL, LEVEL_TIER, type LevelTier, type DailyLevel } from '@/lib/challengeDaily';

export function TierBadge({ tier, level, size = 'sm', className = '' }: { tier?: LevelTier | null; level?: DailyLevel | null; size?: 'sm' | 'lg'; className?: string }) {
  const t = tier ?? (level ? LEVEL_TIER[level] : null);
  if (!t) return null;
  const color = TIER_COLOR[t];
  // With a tier it is an earned badge; with only a level it says what is being played for.
  const text = tier ? TIER_LABEL[t] : level!.charAt(0).toUpperCase() + level!.slice(1);
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border font-bold uppercase tracking-wide ${size === 'lg' ? 'px-3 py-1 text-xs' : 'px-1.5 py-0.5 text-[9px]'} ${className}`}
      style={{ color, borderColor: `${color}66`, backgroundColor: `${color}1A` }}>
      <Medal className={size === 'lg' ? 'w-4 h-4' : 'w-2.5 h-2.5'} aria-hidden />{text}
    </span>
  );
}
