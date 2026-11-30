'use client';

/**
 * The days of a daily challenge, every one of them on screen, ten to a
 * row: the same grid as the 30-day Ripz challenge, however long the run
 * (75 days is eight rows, 90 is nine). Done days fill in, missed days turn
 * red, today is outlined.
 */
import { Check } from 'lucide-react';
import type { DailyView } from '@/lib/challengeDaily';

export function DayGrid({ view }: { view: DailyView }) {
  return (
    <div className="grid grid-cols-10 gap-1.5">
      {view.grid.map((g, i) => (
        <div key={i} title={`Day ${i + 1}`}
          className={`aspect-square rounded-md flex items-center justify-center text-[10px] font-black tabular-nums ${
            g === 'done' ? 'bg-accent text-black' : g === 'missed' ? 'bg-red-500/15 text-red-400 border border-red-500/30'
            : g === 'today' ? 'border-2 border-accent text-white' : 'bg-white/5 text-text-tertiary'}`}>
          {g === 'done' ? <Check className="w-3 h-3" /> : i + 1}
        </div>
      ))}
    </div>
  );
}
