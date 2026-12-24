import { tierOdds, type RipzLevel } from '@/lib/ripz';

/** What each tier can deal and how often, on the member pages. */
export function RipzOdds({ level = 'advanced' }: { level?: RipzLevel }) {
  const tiers = tierOdds(level);
  const top = Math.max(...tiers.map((t) => t.percent));
  return (
    <div className="rounded-2xl border border-white/8 bg-surface p-3">
      <p className="wf-readout text-[10px] font-bold text-text-tertiary mb-2">What a pack can deal</p>
      <div className="space-y-1.5">
        {tiers.map((t) => (
          <div key={t.id} className="flex items-center gap-2 text-xs">
            <span className="w-16 font-bold" style={{ color: t.color }}>{t.label}</span>
            <span className="w-24 whitespace-nowrap text-text-secondary tabular-nums">{t.reps} reps</span>
            <span className="flex-1 h-1.5 rounded-full bg-white/5 overflow-hidden"><span className="block h-full rounded-full" style={{ width: `${(t.percent / top) * 100}%`, background: t.color }} /></span>
            <span className="w-9 text-right text-text-tertiary tabular-nums">{t.percent}%</span>
          </div>
        ))}
      </div>
    </div>
  );
}
