'use client';

/**
 * A month of training at a glance: each day you trained glows, brighter for
 * longer sessions. Tap a day to see its sessions. Only recent workouts are
 * loaded at first; stepping back to an older month loads the rest.
 */
import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Dumbbell } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { getUserWorkouts } from '@/lib/firestore';
import { toMillis } from '@/lib/combatStats';

const GLOW: React.CSSProperties = { border: '1px solid transparent', background: 'var(--hc-card-bg)', boxShadow: 'var(--hc-card-shadow)' };
type W = { id: string; completedAt: unknown; duration?: number; exercises?: unknown[] };
const key = (d: Date) => d.toLocaleDateString('sv-SE');
const FIRST = 80, ALL = 400;

export function TrainingCalendar() {
  const { user } = useAuth();
  const [rows, setRows] = useState<W[] | null>(null);
  const [limit, setLimit] = useState(FIRST);
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [sel, setSel] = useState<string | null>(() => key(new Date()));
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    let on = true;
    getUserWorkouts(user.uid, limit).then((w) => { if (on) setRows(w as unknown as W[]); }).catch(() => { if (on) setRows((x) => x ?? []); });
    return () => { on = false; };
  }, [user, limit]);

  const byDay = useMemo(() => {
    const m = new Map<string, W[]>();
    for (const w of rows ?? []) { const t = toMillis(w.completedAt); if (t === null) continue; const k = key(new Date(t)); m.set(k, [...(m.get(k) ?? []), w]); }
    return m;
  }, [rows]);
  const oldest = useMemo(() => Math.min(Date.now(), ...(rows ?? []).map((w) => toMillis(w.completedAt) ?? Date.now())), [rows]);
  // An older month than anything loaded, and the first batch was full: fetch the rest.
  useEffect(() => { if (rows && limit < ALL && rows.length >= limit && month.getTime() < oldest) setLimit(ALL); }, [month, oldest, rows, limit]);

  const now = new Date();
  const isThisMonth = month.getFullYear() === now.getFullYear() && month.getMonth() === now.getMonth();
  const canBack = month.getTime() > new Date(now.getFullYear(), now.getMonth() - 11, 1).getTime();
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const lead = (month.getDay() + 6) % 7; // Monday first
  const cells: (number | null)[] = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  const mins = (ws: W[]) => ws.reduce((a, w) => a + (w.duration ?? 0), 0);
  const monthDays = Array.from({ length: days }, (_, i) => byDay.get(key(new Date(month.getFullYear(), month.getMonth(), i + 1))) ?? []);
  const sessions = monthDays.reduce((a, d) => a + d.length, 0), trained = monthDays.filter((d) => d.length).length, total = monthDays.reduce((a, d) => a + mins(d), 0);
  const peak = Math.max(1, ...monthDays.map(mins));
  const picked = sel ? byDay.get(sel) ?? [] : [];
  const step = (n: number) => { setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1)); setSel(null); };
  const loading = rows === null;

  return (
    <div className="rounded-[20px] p-4" style={GLOW}>
      <div className="flex items-center justify-between">
        <button type="button" onClick={() => step(-1)} disabled={!canBack} aria-label="Previous month" className="w-9 h-9 rounded-full flex items-center justify-center disabled:opacity-30" style={{ background: 'var(--hc-tile-bg)', border: '1px solid var(--hc-tile-border)' }}><ChevronLeft className="w-4 h-4 text-white" /></button>
        <div className="text-center">
          <p className="text-sm font-bold text-white">{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</p>
          <p className="text-[11px] text-text-tertiary tabular-nums">{loading ? 'Loading…' : `${trained} day${trained === 1 ? '' : 's'} trained · ${sessions} session${sessions === 1 ? '' : 's'} · ${total} min`}</p>
        </div>
        <button type="button" onClick={() => step(1)} disabled={isThisMonth} aria-label="Next month" className="w-9 h-9 rounded-full flex items-center justify-center disabled:opacity-30" style={{ background: 'var(--hc-tile-bg)', border: '1px solid var(--hc-tile-border)' }}><ChevronRight className="w-4 h-4 text-white" /></button>
      </div>
      <div className="grid grid-cols-7 gap-1.5 mt-3 text-center">
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <span key={i} className="text-[10px] font-bold text-text-tertiary">{d}</span>)}
        {cells.map((d, i) => {
          if (d === null) return <span key={`e${i}`} />;
          const date = new Date(month.getFullYear(), month.getMonth(), d), k = key(date), ws = byDay.get(k) ?? [];
          const on = ws.length > 0, k01 = on ? 0.35 + 0.65 * (mins(ws) / peak) : 0;
          const today = k === key(now), future = date.getTime() > now.getTime();
          return (
            <button type="button" key={k} onClick={() => setSel(k)} disabled={future} aria-pressed={sel === k}
              aria-label={`${date.toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}: ${on ? `${ws.length} session${ws.length === 1 ? '' : 's'}, ${mins(ws)} minutes` : 'no training'}`}
              className={`aspect-square rounded-xl text-xs font-bold tabular-nums flex items-center justify-center transition-all ${future ? 'opacity-30' : ''}`}
              style={{
                background: on ? `rgb(var(--accent-rgb) / ${k01.toFixed(2)})` : 'var(--hc-tile-bg)',
                color: on && k01 > 0.6 ? '#fff' : 'var(--foreground)',
                border: `1px solid ${sel === k ? 'var(--foreground)' : today ? 'var(--accent)' : on ? 'rgb(var(--accent-rgb) / 0.6)' : 'var(--hc-tile-border)'}`,
                boxShadow: on ? `0 0 ${Math.round(4 + k01 * 10)}px rgb(var(--accent-rgb) / ${(k01 * 0.6).toFixed(2)})` : undefined,
              }}>{d}</button>
          );
        })}
      </div>
      {sel && (
        <div className="mt-3 pt-3 space-y-2" style={{ borderTop: '1px solid var(--hc-divider)' }}>
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-text-tertiary">{new Date(`${sel}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          {picked.length === 0 ? <p className="text-xs text-text-secondary">No training logged this day.</p> : picked.map((w) => {
            const exs = (Array.isArray(w.exercises) ? w.exercises : []) as { name?: string; sets?: { reps?: number; weight?: number; completed?: boolean }[] }[];
            const rows = exs.map((e) => {
              const sets = (Array.isArray(e.sets) ? e.sets : []).filter((x) => x && x.completed !== false);
              const vol = sets.reduce((a, x) => a + (Number(x.weight) || 0) * (Number(x.reps) || 0), 0);
              const best = sets.reduce((b, x) => ((Number(x.weight) || 0) > (Number(b?.weight) || 0) ? x : b), sets[0]);
              return { name: e.name || 'Exercise', n: sets.length, vol, best };
            }).filter((r) => r.n > 0);
            const maxVol = Math.max(1, ...rows.map((r) => r.vol));
            const t = toMillis(w.completedAt);
            return (
              <div key={w.id}>
                <button type="button" onClick={() => setOpen(open === w.id ? null : w.id)} aria-expanded={open === w.id} className="w-full flex items-center gap-2.5 text-left">
                  <span className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: 'rgb(var(--accent-rgb) / 0.12)', border: '1px solid rgb(var(--accent-rgb) / 0.35)' }}><Dumbbell className="w-4 h-4 text-accent" /></span>
                  <span className="flex-1 min-w-0 text-sm text-white font-semibold">{w.duration ? `${w.duration} min session` : 'Workout'}<span className="text-text-secondary font-normal">{` · ${exs.length} exercise${exs.length === 1 ? '' : 's'}`}{t ? ` · ${new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}` : ''}</span></span>
                  <ChevronRight className={`w-4 h-4 text-accent flex-shrink-0 transition-transform ${open === w.id ? 'rotate-90' : ''}`} />
                </button>
                {open === w.id && (
                  <div className="mt-2.5 ml-[42px] space-y-2.5">
                    {rows.length === 0 ? <p className="text-xs text-text-tertiary">No sets were recorded for this session.</p> : rows.map((r, i) => (
                      <div key={i}>
                        <div className="flex items-baseline justify-between gap-2">
                          <p className="text-xs font-semibold text-white truncate">{r.name}</p>
                          <p className="text-[11px] text-text-secondary tabular-nums flex-shrink-0">{r.n} set{r.n === 1 ? '' : 's'}{r.best && Number(r.best.weight) > 0 ? ` · best ${r.best.weight} × ${r.best.reps ?? 0}` : r.best?.reps ? ` · ${r.best.reps} reps` : ''}</p>
                        </div>
                        {r.vol > 0 && <div className="h-1.5 rounded-full mt-1 overflow-hidden" style={{ background: 'var(--progress-track)' }}><div className="h-full rounded-full" style={{ width: `${Math.max(4, (r.vol / maxVol) * 100)}%`, background: 'var(--accent)', boxShadow: '0 0 8px rgb(var(--accent-rgb) / 0.5)' }} /></div>}
                      </div>
                    ))}
                    {rows.some((r) => r.vol > 0) && <p className="text-[10px] text-text-tertiary">Bars compare the weight moved in each exercise (weight × reps). Weights are as you logged them.</p>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
