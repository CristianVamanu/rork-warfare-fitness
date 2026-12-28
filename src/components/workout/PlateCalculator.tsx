'use client';

import { useState } from 'react';
import { Calculator, ChevronRight, Database } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';

// 15kg/35lb and 25kg/25lb plates are excluded by default — most gyms and
// home setups have far fewer pairs of those than the round, standard
// denominations, so a mathematically-optimal-but-uncommon combo (e.g. 25+15
// for 40kg/side) isn't actually what most people can rack. Common plates
// only by default; the odd ones are opt-in via "I also have odd plates".
const PLATES_KG_COMMON = [20, 10, 5, 2.5, 1.25];
const PLATES_KG_ALL = [25, 20, 15, 10, 5, 2.5, 1.25];
const PLATES_LBS_COMMON = [45, 10, 5, 2.5];
const PLATES_LBS_ALL = [45, 35, 25, 10, 5, 2.5];
const PLATE_COLOR_KG: Record<number, string> = {
  25: 'bg-red-500',
  20: 'bg-blue-500',
  15: 'bg-yellow-500',
  10: 'bg-green-500',
  5: 'bg-white',
  2.5: 'bg-gray-400',
  1.25: 'bg-gray-500',
};
const PLATE_COLOR_LBS: Record<number, string> = {
  45: 'bg-blue-500',
  35: 'bg-yellow-500',
  25: 'bg-green-500',
  10: 'bg-white',
  5: 'bg-gray-400',
  2.5: 'bg-gray-500',
};

function calculatePlates(perSide: number, available: number[]): number[] {
  const result: number[] = [];
  let remaining = perSide;
  for (const plate of available) {
    while (remaining >= plate - 0.01) {
      result.push(plate);
      remaining -= plate;
    }
  }
  return result;
}

interface Props {
  /** Shown as a line of the workout menu. */
  row?: boolean;
  targetWeight: number;
  unit: string;
}

export function PlateCalculatorButton({ targetWeight, unit, row }: Props) {
  const [open, setOpen] = useState(false);
  const [barWeight, setBarWeight] = useState(unit === 'lbs' ? 45 : 20);
  const [includeOddPlates, setIncludeOddPlates] = useState(false);

  const perSide = Math.max(0, (targetWeight - barWeight) / 2);
  const plateColor = unit === 'lbs' ? PLATE_COLOR_LBS : PLATE_COLOR_KG;
  const availablePlates = unit === 'lbs'
    ? (includeOddPlates ? PLATES_LBS_ALL : PLATES_LBS_COMMON)
    : (includeOddPlates ? PLATES_KG_ALL : PLATES_KG_COMMON);
  const plates = calculatePlates(perSide, availablePlates);
  const usedWeight = plates.reduce((s, p) => s + p, 0) * 2 + barWeight;
  const shortBy = targetWeight - usedWeight;

  const label = 'text-[10px] font-bold uppercase tracking-[0.18em] text-text-secondary';

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        type="button"
        className={row ? undefined : 'flex items-center gap-1 px-3 h-9 rounded-full text-xs font-semibold ws-chip transition-colors'}
      >
        {row ? <><Database aria-hidden /><span><b>Plates</b><small>See what to load on the bar</small></span><ChevronRight aria-hidden /></>
          : <><Calculator className="w-3.5 h-3.5" /> Plates</>}
      </button>

      <Modal open={open} onClose={() => setOpen(false)} title="Plate Calculator">
        <div className="space-y-5">
          <div className="text-center">
            <p className={label}>Target weight</p>
            <p className="mt-1 leading-none">
              <span className="text-[56px] font-black tabular-nums ws-weight">{targetWeight}</span>
              <span className="ml-1.5 text-xl font-bold text-text-secondary">{unit}</span>
            </p>
          </div>

          <div className="flex flex-col items-center gap-2" role="group" aria-label={`Bar weight (${unit})`}>
            <span className={label}>Bar weight</span>
            <div className="flex gap-2 w-full">
              {(unit === 'lbs' ? [35, 45] : [15, 20]).map((b) => (
                <button
                  key={b}
                  type="button"
                  aria-pressed={barWeight === b}
                  onClick={() => setBarWeight(b)}
                  className={`flex-1 h-11 rounded-full text-sm font-bold transition-all ${barWeight === b ? 'ws-chip-on' : 'ws-chip-off'}`}
                >
                  {b} {unit}
                </button>
              ))}
            </div>
          </div>

          {perSide <= 0 ? (
            <p className="text-center text-sm text-text-secondary py-4">Target weight is at or below the bar — no plates needed.</p>
          ) : (
            <div className="rounded-3xl ws-num px-4 py-4 text-center">
              <p className={label}>Load each side with</p>
              {plates.length === 0 ? (
                <p className="text-sm text-text-secondary mt-3">No exact plate combination — try a different target.</p>
              ) : (
                <>
                  <div className="flex items-center justify-center gap-1.5 flex-wrap py-3">
                    {plates.map((p, i) => (
                      <div
                        key={i}
                        className={`${plateColor[p] ?? 'bg-gray-400'} rounded-lg flex items-center justify-center font-black text-black text-[11px] flex-shrink-0 shadow-[inset_0_-3px_0_rgba(0,0,0,.18)]`}
                        style={{ width: Math.max(24, Math.min(48, 18 + p)), height: Math.max(40, Math.min(64, 30 + p)) }}
                      >
                        {p}
                      </div>
                    ))}
                  </div>
                  <p className="text-xs text-text-secondary">{plates.join(' + ')} per side</p>
                </>
              )}
              {Math.abs(shortBy) > 0.05 && (
                <p className="text-[11px] text-yellow-400 mt-2">
                  Closest possible: {usedWeight}{unit} ({shortBy > 0 ? `${shortBy.toFixed(2)}${unit} short` : `${Math.abs(shortBy).toFixed(2)}${unit} over`})
                </p>
              )}
            </div>
          )}

          <button
            type="button"
            aria-pressed={includeOddPlates}
            onClick={() => setIncludeOddPlates((v) => !v)}
            className={`w-full h-11 rounded-full text-xs font-bold transition-all ${includeOddPlates ? 'ws-chip-on' : 'ws-chip-off'}`}
          >
            {includeOddPlates ? 'Using' : 'I also have'} {unit === 'lbs' ? '25 lb and 35 lb' : '15 kg and 25 kg'} plates
          </button>

          <button onClick={() => setOpen(false)} className="w-full h-14 rounded-full ws-cta font-black text-base flex items-center justify-center gap-2 transition-transform">
            Done
          </button>
        </div>
      </Modal>
    </>
  );
}
