'use client';

/**
 * The days of a daily challenge. Up to 30 days shows as the whole grid,
 * the way the 30-day Ripz challenge does. A longer run (75, 90 ...) would
 * fill the screen with squares, so it shows this week and a progress bar,
 * and opens into the whole grid on a tap.
 */
import { useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import type { DailyView } from '@/lib/challengeDaily';

function Cells({ grid, from, to, cols }: { grid: DailyView['grid']; from: number; to: number; cols: number }) {
  return (
    <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
      {grid.slice(from, to).map((g, i) => (
        <div key={from + i} title={`Day ${from + i + 1}`}
          className={`${cols === 7 ? 'h-11 text-sm rounded-xl' : 'aspect-square text-[10px] rounded-md'} flex items-center justify-center font-black tabular-nums ${
            g === 'done' ? 'bg-accent text-black' : g === 'missed' ? 'bg-red-500/15 text-red-400 border border-red-500/30'
            : g === 'today' ? 'border-2 border-accent text-white' : 'bg-white/5 text-text-tertiary'}`}>
          {g === 'done' ? <Check className={cols === 7 ? 'w-4 h-4' : 'w-3 h-3'} /> : from + i + 1}
        </div>
      ))}
    </div>
  );
}

export function DayGrid({ view }: { view: DailyView }) {
  const [open, setOpen] = useState(false);
  const total = view.total;
  if (total <= 30) return <Cells grid={view.grid} from={0} to={total} cols={10} />;
  const weekStart = Math.floor((view.day - 1) / 7) * 7;
  const pct = Math.round((view.doneCount / total) * 100);
  return (
    <div>
      <Cells grid={view.grid} from={weekStart} to={Math.min(total, weekStart + 7)} cols={7} />
      <button type="button" onClick={() => setOpen((o) => !o)} className="w-full mt-3 flex items-center gap-3" aria-expanded={open} aria-label="Show all days">
        <span className="flex-1 h-2 rounded-full bg-white/[0.08] overflow-hidden"><span className="block h-full rounded-full bg-accent" style={{ width: `${pct}%` }} /></span>
        <span className="text-[11px] font-bold text-text-secondary tabular-nums whitespace-nowrap">{view.doneCount} of {total} days</span>
        <ChevronDown className={`w-4 h-4 text-text-tertiary transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <div className="mt-3"><Cells grid={view.grid} from={0} to={total} cols={10} /></div>}
    </div>
  );
}
