'use client';
/** The member's lasting swaps in this program, each with a way back to the original. */
import { useState } from 'react';
import toast from 'react-hot-toast';
import { Undo2 } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { removeProgramSwap } from '@/lib/programSwapsStore';
import type { SwapMap } from '@/lib/programSwaps';

export function YourSwaps({ uid, programId, swaps }: { uid: string; programId: string; swaps: SwapMap }) {
  const [busy, setBusy] = useState<string | null>(null);
  const list = Object.entries(swaps).filter(([, s]) => s?.name).sort(([, a], [, b]) => a.from.localeCompare(b.from));
  if (!list.length) return null;
  const undo = async (key: string, from: string) => {
    setBusy(key);
    // The profile streams live, so the row and every session below update on their own.
    try { await removeProgramSwap(uid, programId, from); toast.success(`${from} is back in your program`); }
    catch { toast.error('Could not undo that. Try again.'); }
    finally { setBusy(null); }
  };
  return (
    <div data-testid="your-swaps">
      <h2 className="text-base font-bold text-white mb-3">Your swaps</h2>
      <Card className="!p-0 divide-y divide-white/[0.06]">
        {list.map(([key, s]) => (
          <div key={key} className="flex items-center gap-3 pl-4 pr-2 py-2">
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-white leading-tight">{s.name}</p>
              <p className="text-xs text-text-secondary mt-0.5">Instead of {s.from}</p>
            </div>
            <button type="button" disabled={busy === key} onClick={() => undo(key, s.from)} aria-label={`Undo: back to ${s.from}`} className="h-11 px-3 flex items-center gap-1.5 text-sm font-semibold text-accent disabled:opacity-40"><Undo2 className="w-4 h-4" /> Undo</button>
          </div>
        ))}
      </Card>
    </div>
  );
}
