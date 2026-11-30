'use client';

/**
 * The days of a daily challenge. Up to 35 days show as the full grid, the
 * way the 30-day Ripz challenge does. Longer runs (75, 90 ...) show this
 * week large with a progress bar, and open into the whole grid on a tap.
 */
import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { DailyView } from '@/lib/challengeDaily';

const CELL: Record<DailyView['grid'][number], string> = {
  done: 'bg-accent text-black border-accent',
  missed: 'bg-red-500/15 text-red-300 border-red-500/30',
  today: 'bg-white/5 text-white border-accent ring-1 ring-accent',
  ahead: 'bg-white/[0.06] text-text-tertiary border-transparent',
};

function Cells({ grid, from, to, cols, big }: { grid: DailyView['grid']; from: number; to: number; cols: number; big?: boolean }) {
  return (
    <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
      {grid.slice(from, to).map((s, i) => (
        <div key={from + i} className={`${big ? 'h-10 text-sm' : 'h-7 text-[11px]'} rounded-lg border flex items-center justify-center font-black tabular-nums ${CELL[s]}`}>{from + i + 1}</div>
      ))}
    </div>
  );
}

export function DayGrid({ view }: { view: DailyView }) {
  const [open, setOpen] = useState(false);
  const total = view.total;
  if (total <= 35) return <Cells grid={view.grid} from={0} to={total} cols={total <= 14 ? 7 : 10} />;
  const weekStart = Math.floor((view.day - 1) / 7) * 7;
  const pct = Math.round((view.doneCount / total) * 100);
  return (
    <div>
      <Cells grid={view.grid} from={weekStart} to={Math.min(total, weekStart + 7)} cols={7} big />
      <button type="button" onClick={() => setOpen((o) => !o)} className="w-full mt-2.5 flex items-center gap-3" aria-expanded={open}>
        <span className="flex-1 h-2 rounded-full bg-white/[0.08] overflow-hidden"><span className="block h-full rounded-full bg-accent" style={{ width: `${pct}%` }} /></span>
        <span className="text-[11px] font-bold text-text-secondary tabular-nums whitespace-nowrap">{view.doneCount} of {total} days</span>
        <ChevronDown className={`w-4 h-4 text-text-tertiary transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <div className="mt-3"><Cells grid={view.grid} from={0} to={total} cols={10} /></div>}
    </div>
  );
}
