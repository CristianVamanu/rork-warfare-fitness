'use client';

/**
 * Progress dashboard: a large workout-volume chart over 30 days, 90 days or a
 * year, and four cards under it (strength on one lift, cardio minutes, body
 * weight, consistency). Tap a card to put its numbers in the large chart.
 * Every value comes from the member's own logged workouts and weigh-ins.
 */
import { useEffect, useMemo, useState } from 'react';
import { BarChart3, Dumbbell, Timer, Target, Scale, CalendarDays, ChevronDown, ChevronRight, ArrowUp, ArrowDown, Minus } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { getUserWorkouts, getWeightHistory } from '@/lib/firestore';
import { toMillis, type StatWorkout } from '@/lib/combatStats';
import { isCardioName } from '@/lib/timedHold';
import { kgToLbs } from '@/lib/utils';
import TrendChart from '@/components/progress/TrendChart';
import { Hud } from '@/components/progress/Hud';
import { Modal } from '@/components/ui/Modal';

const DAY = 86_400_000;
const RANGES = [
  { k: '30D', days: 30, step: 2, load: 80 },
  { k: '90D', days: 90, step: 7, load: 170 },
  { k: '1Y', days: 365, step: 30, load: 400 },
] as const;
type Range = typeof RANGES[number]['k'];
type View = 'volume' | 'strength' | 'time' | 'weight';
type Set = { weight?: number; reps?: number; completed?: boolean };
type Ex = { name?: string; sets?: Set[]; muscleGroup?: string };
type W = StatWorkout & { totalWeightLifted?: number };

const sets = (e: Ex) => (Array.isArray(e.sets) ? e.sets : []).filter((s) => s && s.completed !== false);
const volumeOf = (w: W) => {
  if (w.totalWeightLifted && w.totalWeightLifted > 0) return w.totalWeightLifted;
  return ((w.exercises ?? []) as Ex[]).reduce((a, e) => a + sets(e).reduce((b, s) => b + (Number(s.weight) || 0) * (Number(s.reps) || 0), 0), 0);
};
// The muscle group an exercise works: its own tag when it has one, else read from its name.
const GROUPS = ['Chest', 'Back', 'Legs', 'Shoulders', 'Arms', 'Core'] as const;
function groupOf(e: Ex): typeof GROUPS[number] | null {
  const tag = (e.muscleGroup || '').toLowerCase(), n = (e.name || '').toLowerCase();
  const has = (s: string, ...k: string[]) => k.some((x) => s.includes(x));
  const t = `${tag} ${n}`;
  if (has(tag, 'chest', 'pec')) return 'Chest';
  if (has(tag, 'back', 'lat')) return 'Back';
  if (has(tag, 'leg', 'quad', 'hamstring', 'glute', 'calf', 'calves')) return 'Legs';
  if (has(tag, 'shoulder', 'delt')) return 'Shoulders';
  if (has(tag, 'arm', 'bicep', 'tricep', 'forearm')) return 'Arms';
  if (has(tag, 'core', 'ab')) return 'Core';
  if (has(t, 'squat', 'lunge', 'leg ', 'leg-', 'calf', 'deadlift', 'hip thrust', 'glute', 'step-up', 'step up')) return 'Legs';
  if (has(t, 'bench', 'chest', 'fly', 'flye', 'push-up', 'push up', 'pushup', 'dip')) return 'Chest';
  if (has(t, 'row', 'pull', 'lat ', 'chin', 'pulldown')) return 'Back';
  if (has(t, 'shoulder', 'overhead', 'military', 'lateral raise', 'front raise', 'delt', 'face pull', 'arnold')) return 'Shoulders';
  if (has(t, 'curl', 'tricep', 'skull', 'extension', 'kickback')) return 'Arms';
  if (has(t, 'plank', 'crunch', 'sit-up', 'sit up', 'ab ', 'abs', 'hollow', 'leg raise', 'russian twist', 'mountain climber')) return 'Core';
  return null;
}
const fmtK = (v: number) => (v >= 10_000 ? `${Math.round(v / 100) / 10}k` : v >= 1000 ? `${Math.round(v / 100) / 10}k` : String(Math.round(v)));

function Change({ v, unit = '', good = 'up' }: { v: number | null; unit?: string; good?: 'up' | 'down' }) {
  if (v === null) return null;
  const Icon = v > 0 ? ArrowUp : v < 0 ? ArrowDown : Minus;
  const ok = v === 0 ? null : good === 'up' ? v > 0 : v < 0;
  return (
    <span className={`inline-flex items-center gap-0.5 text-sm font-semibold tabular-nums ${ok === null ? 'text-text-tertiary' : ok ? 'text-success' : 'text-orange-400'}`}>
      <Icon className="w-3.5 h-3.5" />{v > 0 ? '+' : v < 0 ? '−' : ''}{v !== 0 && `${Math.abs(v)}${unit}`}
    </span>
  );
}

/** A small line with dots and a glowing last point. */
function Mini({ pts, smooth }: { pts: number[]; smooth?: boolean }) {
  if (pts.length < 2) return <p className="text-[11px] text-text-tertiary mt-3 h-[54px] flex items-end">Not enough data yet</p>;
  const lo = Math.min(...pts), hi = Math.max(...pts), span = hi - lo || 1;
  const P = pts.map((v, i) => [4 + (i / (pts.length - 1)) * 192, 46 - ((v - lo) / span) * 38] as const);
  const d = smooth
    ? P.map(([x, y], i) => (i ? `S ${(x + P[i - 1][0]) / 2} ${y} ${x} ${y}` : `M ${x} ${y}`)).join(' ')
    : P.map(([x, y], i) => `${i ? 'L' : 'M'} ${x} ${y}`).join(' ');
  return (
    <svg viewBox="0 0 200 54" className="w-full h-[54px] mt-2 overflow-visible" aria-hidden>
      <defs><linearGradient id={`mini${smooth ? 's' : ''}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--accent)" stopOpacity="0.35" /><stop offset="1" stopColor="var(--accent)" stopOpacity="0" /></linearGradient></defs>
      <path d={`${d} L 196 54 L 4 54 Z`} fill={`url(#mini${smooth ? 's' : ''})`} />
      <path d={d} fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinejoin="round" style={{ filter: 'drop-shadow(0 0 4px rgb(var(--accent-rgb) / 0.8))' }} />
      {!smooth && P.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={i === P.length - 1 ? 4 : 2.6} fill={i === P.length - 1 ? 'var(--accent)' : 'var(--surface)'} stroke="var(--accent)" strokeWidth="1.5" />)}
      {smooth && <circle cx={P[P.length - 1][0]} cy={P[P.length - 1][1]} r="4" fill="var(--accent)" style={{ filter: 'drop-shadow(0 0 4px rgb(var(--accent-rgb) / 0.9))' }} />}
    </svg>
  );
}

function CardHead({ Icon, title, action }: { Icon: typeof Dumbbell; title: string; action?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      <Icon className="w-5 h-5 text-accent flex-shrink-0" strokeWidth={1.8} />
      <p className="flex-1 min-w-0 text-[12px] font-bold uppercase tracking-[0.06em] text-text-secondary truncate">{title}</p>
      {action ?? <ChevronRight className="w-4 h-4 text-text-secondary flex-shrink-0" />}
    </div>
  );
}

export function ChartsBoard({ consistency, onWeight }: { consistency: { value: number; change: number }; onWeight: () => void }) {
  const { user, profile } = useAuth();
  const lbs = profile?.weightUnit === 'lbs';
  const unit = lbs ? 'lb' : 'kg';
  const conv = (kg: number) => (lbs ? kgToLbs(kg) : kg);
  const [range, setRange] = useState<Range>('30D');
  const [view, setView] = useState<View>('volume');
  const [rows, setRows] = useState<W[] | null>(null);
  const [loaded, setLoaded] = useState(0);
  const [weights, setWeights] = useState<{ t: number; kg: number }[]>([]);
  const [lift, setLift] = useState<string | null>(null);
  const [pickOpen, setPickOpen] = useState(false);
  const [q, setQ] = useState('');
  const R = RANGES.find((x) => x.k === range)!;

  useEffect(() => {
    if (!user || loaded >= R.load) return;
    let on = true;
    getUserWorkouts(user.uid, R.load).then((w) => { if (on) { setRows(w as unknown as W[]); setLoaded(R.load); } }).catch(() => { if (on) { setRows((x) => x ?? []); setLoaded(R.load); } });
    return () => { on = false; };
  }, [user, R.load, loaded]);
  useEffect(() => {
    if (!user) return;
    getWeightHistory(user.uid, 120).then((h) => setWeights(h.map((x) => ({ t: Date.parse(`${x.date}T12:00:00`), kg: x.weightKg })))).catch(() => {});
  }, [user, profile?.currentWeightKg]);

  const now = Date.now();
  const from = now - R.days * DAY;
  const inRange = useMemo(() => (rows ?? []).map((w) => ({ w, t: toMillis(w.completedAt) })).filter((x): x is { w: W; t: number } => x.t !== null && x.t >= from && x.t <= now), [rows, from, now]);
  const prev = useMemo(() => (rows ?? []).map((w) => ({ w, t: toMillis(w.completedAt) })).filter((x): x is { w: W; t: number } => x.t !== null && x.t >= from - R.days * DAY && x.t < from), [rows, from, R.days]);

  // Buckets across the range (2 days, a week or a month each), oldest first.
  const buckets = useMemo(() => {
    const n = Math.ceil(R.days / R.step);
    return Array.from({ length: n }, (_, i) => { const a = from + i * R.step * DAY; return { a, b: a + R.step * DAY, t: Math.min(now, a + R.step * DAY - DAY / 2) }; });
  }, [R.days, R.step, from, now]);

  const volume = buckets.map((b) => ({ t: b.t, v: Math.round(conv(inRange.filter((x) => x.t >= b.a && x.t < b.b).reduce((a, x) => a + volumeOf(x.w), 0))) }));
  const mins = (w: W) => Math.max(0, Number(w.duration) || 0);
  const timeBuckets = buckets.map((b) => ({ t: b.t, v: Math.round(inRange.filter((x) => x.t >= b.a && x.t < b.b).reduce((a, x) => a + mins(x.w), 0)) }));
  const timeTotal = Math.round(inRange.reduce((a, x) => a + mins(x.w), 0));
  const timePrev = Math.round(prev.reduce((a, x) => a + mins(x.w), 0));
  const groupSets = useMemo(() => {
    const m = new Map<string, number>(GROUPS.map((g) => [g, 0]));
    for (const { w } of inRange) for (const e of (w.exercises ?? []) as Ex[]) { const g = groupOf(e); if (g) m.set(g, (m.get(g) ?? 0) + sets(e).length); }
    return GROUPS.map((g) => ({ g, n: m.get(g) ?? 0 }));
  }, [inRange]);
  const groupMax = Math.max(1, ...groupSets.map((x) => x.n));
  const sessions = inRange.length;

  // Lifts with a weight in this range, most logged first.
  const lifts = useMemo(() => {
    const m = new Map<string, { n: number; pts: { t: number; v: number }[] }>();
    for (const { w, t } of [...inRange].sort((a, b) => a.t - b.t)) for (const e of (w.exercises ?? []) as Ex[]) {
      if (!e.name || isCardioName(e.name)) continue;
      const best = Math.max(0, ...sets(e).map((s) => Number(s.weight) || 0));
      if (best <= 0) continue;
      const cur = m.get(e.name) ?? { n: 0, pts: [] };
      cur.n++; cur.pts.push({ t, v: best }); m.set(e.name, cur);
    }
    return [...m.entries()].sort((a, b) => b[1].n - a[1].n);
  }, [inRange]);
  const liftName = lift && lifts.some(([n]) => n === lift) ? lift : lifts[0]?.[0] ?? null;
  const liftPts = (lifts.find(([n]) => n === liftName)?.[1].pts ?? []).map((p) => ({ t: p.t, v: Math.round(conv(p.v) * 10) / 10 }));

  const wPts = weights.filter((x) => x.t >= from).map((x) => ({ t: x.t, v: Math.round(conv(x.kg) * 10) / 10 }));
  const wNow = profile?.currentWeightKg ? Math.round(conv(profile.currentWeightKg) * 10) / 10 : null;
  const wChange = wPts.length >= 2 ? Math.round((wPts[wPts.length - 1].v - wPts[0].v) * 10) / 10 : null;

  // Consistency grid: one cell per day (30D), per 3 days (90D) or per week (1Y).
  const cellDays = range === '30D' ? 1 : range === '90D' ? 3 : 7;
  const cells = Array.from({ length: 30 }, (_, i) => { const a = now - (30 - i) * cellDays * DAY; const n = (rows ?? []).filter((w) => { const t = toMillis(w.completedAt); return t !== null && t >= a && t < a + cellDays * DAY; }).length; return n; });
  const cellMax = Math.max(1, ...cells);

  const big = view === 'volume' ? { title: 'Volume', Icon: BarChart3, data: volume, show: (v: number) => `${fmtK(v)} ${unit}`, unitAxis: unit }
    : view === 'strength' ? { title: 'Strength', Icon: Dumbbell, data: liftPts, show: (v: number) => `${v} ${unit}`, unitAxis: unit }
    : view === 'time' ? { title: 'Time', Icon: Timer, data: timeBuckets, show: (v: number) => `${v} min`, unitAxis: 'min' }
    : { title: 'Weight', Icon: Scale, data: wPts, show: (v: number) => `${v} ${unit}`, unitAxis: unit };
  const vals = big.data.map((d) => d.v);
  const domain: [number, number] = view === 'weight' || view === 'strength'
    ? [Math.floor((Math.min(...vals, Infinity) || 0) - 2), Math.ceil((Math.max(...vals, -Infinity) || 10) + 2)]
    : [0, Math.max(10, Math.ceil((Math.max(0, ...vals) * 1.15) / 10) * 10)];
  const pick = (v: View) => { setView(v); };
  const loading = rows === null;

  return (
    <div className="space-y-3">
      <Hud className="pt-3.5 px-2 pb-1.5">
        <div className="flex items-center gap-2 px-2">
          <big.Icon className="w-6 h-6 text-accent flex-shrink-0" strokeWidth={1.8} />
          <p className="flex-1 min-w-0 text-sm font-bold uppercase tracking-[0.06em] text-text-secondary truncate">{big.title}</p>
          <div className="grid grid-cols-3 gap-0.5 p-[3px] rounded-full flex-shrink-0" role="tablist" aria-label="Time range" style={{ background: 'var(--hc-tile-bg)', border: '1px solid var(--hc-tile-border)' }}>
            {RANGES.map((x) => (
              <button key={x.k} type="button" role="tab" aria-selected={range === x.k} onClick={() => setRange(x.k)}
                className={`px-3 py-1 rounded-full text-xs font-bold transition-all ${range === x.k ? 'text-white' : 'text-text-secondary'}`}
                style={range === x.k ? { background: 'rgb(var(--accent-rgb) / 0.22)', border: '1px solid var(--accent)', boxShadow: '0 0 12px rgb(var(--accent-rgb) / 0.5)' } : { border: '1px solid transparent' }}>{x.k}</button>
            ))}
          </div>
        </div>
        {loading ? <div className="h-[190px] mt-2 rounded-xl animate-pulse" style={{ background: 'var(--hc-tile-bg)' }} />
          : big.data.length >= 2 && vals.some((v) => v > 0) ? <div className="mt-1"><TrendChart data={big.data} label={big.title} domain={domain} show={big.show} /></div>
          : <p className="h-[190px] flex items-center justify-center text-xs text-text-tertiary text-center px-6">Nothing logged for this in the last {R.days} days.</p>}
      </Hud>

      <div className="grid grid-cols-2 gap-3">
        <Hud onClick={() => pick('strength')} pressed={view === 'strength'} label="Strength progression" className="p-3.5 h-full" outerClassName="h-full">
          <CardHead Icon={Dumbbell} title="Strength" action={
            lifts.length > 0 ? <span role="button" tabIndex={0} aria-label="Choose a lift" onClick={(e) => { e.stopPropagation(); setPickOpen((o) => !o); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.stopPropagation(); setPickOpen((o) => !o); } }} className="p-1 -m-1"><ChevronDown className="w-4 h-4 text-text-secondary" /></span> : undefined} />
          <p className="text-sm text-text-secondary mt-2 truncate">{liftName ?? 'No weighted lifts yet'}</p>
          <div className="flex items-baseline gap-2 flex-wrap">
            <p className="text-[32px] font-black italic text-white leading-none tabular-nums">{liftPts.length ? liftPts[liftPts.length - 1].v : '—'}<span className="text-sm font-semibold not-italic text-text-secondary ml-1">{unit}</span></p>
            <Change v={liftPts.length >= 2 ? Math.round((liftPts[liftPts.length - 1].v - liftPts[0].v) * 10) / 10 : null} unit={unit} />
          </div>
          <Mini pts={liftPts.map((p) => p.v)} />
        </Hud>

        <Hud onClick={() => pick('time')} pressed={view === 'time'} label="Training time" className="p-3.5 h-full" outerClassName="h-full">
          <CardHead Icon={Timer} title="Time" />
          <p className="text-sm text-text-secondary mt-2">{sessions} session{sessions === 1 ? '' : 's'}</p>
          <div className="flex items-baseline gap-2 flex-wrap">
            <p className="text-[32px] font-black italic text-white leading-none tabular-nums">{timeTotal >= 60 ? Math.round(timeTotal / 6) / 10 : timeTotal}<span className="text-sm font-semibold not-italic text-text-secondary ml-1">{timeTotal >= 60 ? 'h' : 'min'}</span></p>
            <Change v={timePrev > 0 ? Math.round(((timeTotal - timePrev) / timePrev) * 100) : null} unit="%" />
          </div>
          <Mini pts={timeBuckets.map((b) => b.v)} />
        </Hud>

        <Hud onClick={() => pick('weight')} pressed={view === 'weight'} label="Body weight" className="p-3.5 h-full" outerClassName="h-full">
          <CardHead Icon={Scale} title="Weight" action={<span role="button" tabIndex={0} aria-label="Log weight" onClick={(e) => { e.stopPropagation(); onWeight(); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.stopPropagation(); onWeight(); } }} className="text-[11px] font-bold text-accent px-1">+ Log</span>} />
          <div className="flex items-baseline gap-2 flex-wrap mt-2">
            <p className="text-[32px] font-black italic text-white leading-none tabular-nums">{wNow ?? '—'}<span className="text-sm font-semibold not-italic text-text-secondary ml-1">{unit}</span></p>
            <Change v={wChange} unit={unit} good="down" />
          </div>
          <Mini pts={wPts.map((p) => p.v)} smooth />
        </Hud>

        <Hud className="p-3.5 h-full" outerClassName="h-full">
          <CardHead Icon={CalendarDays} title="Consistency" action={<span />} />
          <div className="flex items-baseline gap-2 flex-wrap mt-2">
            <p className="text-[32px] font-black italic text-white leading-none tabular-nums">{consistency.value}<span className="text-sm font-semibold not-italic text-text-secondary">%</span></p>
            <Change v={consistency.change} unit="%" />
          </div>
          <div className="grid grid-cols-10 gap-[5px] mt-3" role="img" aria-label={`Training over the last ${30 * cellDays} days, ${cellDays === 1 ? 'one square per day' : `one square per ${cellDays} days`}`}>
            {cells.map((n, i) => (
              <span key={i} className="aspect-square rounded-[3px]" style={n ? { background: `rgb(var(--accent-rgb) / ${(0.45 + 0.55 * (n / cellMax)).toFixed(2)})`, boxShadow: '0 0 6px rgb(var(--accent-rgb) / 0.5)' } : { background: 'var(--hc-tile-border)' }} />
            ))}
          </div>
        </Hud>
      </div>
      <Hud className="p-4">
        <CardHead Icon={Target} title="Muscle groups" action={<span className="text-[11px] text-text-tertiary">sets · {R.days} days</span>} />
        {groupSets.some((x) => x.n > 0) ? (
          <div className="mt-3 space-y-2.5">
            {groupSets.map(({ g, n }) => (
              <div key={g} className="flex items-center gap-3">
                <span className="w-[74px] text-xs font-semibold text-text-secondary flex-shrink-0">{g}</span>
                <span className="flex-1 h-2.5 rounded-full overflow-hidden" style={{ background: 'var(--progress-track)' }}>
                  <span className="block h-full rounded-full transition-[width] duration-700" style={{ width: `${(n / groupMax) * 100}%`, background: 'linear-gradient(90deg, rgb(var(--accent-rgb) / 0.55), var(--accent))', boxShadow: n ? '0 0 8px rgb(var(--accent-rgb) / 0.6)' : undefined }} />
                </span>
                <span className="w-7 text-right text-sm font-black text-white tabular-nums">{n}</span>
              </div>
            ))}
          </div>
        ) : <p className="text-xs text-text-tertiary mt-3">Log a strength workout to see which muscles you train most.</p>}
      </Hud>
      <Modal open={pickOpen} onClose={() => setPickOpen(false)} title="Choose a lift">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your lifts" aria-label="Search your lifts"
          className="w-full rounded-xl px-4 py-2.5 text-sm bg-surface-elevated text-white border border-border outline-none focus:border-accent mb-3" />
        <div className="space-y-1.5 max-h-[55vh] overflow-y-auto -mx-1 px-1">
          {lifts.filter(([n]) => n.toLowerCase().includes(q.trim().toLowerCase())).map(([n, d]) => {
            const best = Math.max(...d.pts.map((p) => p.v)), on = n === liftName;
            return (
              <button key={n} type="button" onClick={() => { setLift(n); setView('strength'); setPickOpen(false); setQ(''); }}
                className="w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors"
                style={on ? { background: 'rgb(var(--accent-rgb) / 0.14)', border: '1px solid var(--accent)' } : { background: 'var(--hc-tile-bg)', border: '1px solid var(--hc-tile-border)' }}>
                <Dumbbell className="w-4 h-4 text-accent flex-shrink-0" />
                <span className="flex-1 min-w-0">
                  <span className={`block text-sm font-semibold truncate ${on ? 'text-accent' : 'text-white'}`}>{n}</span>
                  <span className="block text-[11px] text-text-tertiary">{d.n} session{d.n === 1 ? '' : 's'} in {R.days} days</span>
                </span>
                <span className="text-sm font-black text-white tabular-nums flex-shrink-0">{Math.round(conv(best) * 10) / 10} <span className="text-[11px] font-semibold text-text-secondary">{unit}</span></span>
              </button>
            );
          })}
        </div>
      </Modal>
      <p className="text-[10px] text-text-tertiary px-1">From your logged workouts and weigh-ins. Volume is weight × reps. Consistency is your training-days score for the last four weeks. Muscle groups count completed sets, grouped by each exercise&apos;s main muscle. Tap a card to chart it above.</p>
    </div>
  );
}
