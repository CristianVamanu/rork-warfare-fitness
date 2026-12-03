'use client';

/**
 * Progress → Analytics: the body scan with body composition, the three
 * training scores over 30 days, 90 days or a year, and a plain-words insight.
 *
 * Every number is the member's own. Body fat is what they (or their trainer's
 * questionnaire) entered; lean mass is their weight minus that share. The
 * scores are the same four-week scores as lib/combatStats, replayed over
 * time from their logged workouts. Nothing is compared with other members.
 */
import { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { ArrowUp, ArrowDown, Minus, ChevronRight, BrainCircuit, Plus, Dumbbell, HeartPulse, CalendarCheck, BicepsFlexed, Droplets, TrendingUp } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { getUserWorkouts, getRecentEvents } from '@/lib/firestore';
import { recordBodyFat } from '@/lib/actions';
import { statSeries, toMillis, type StatWorkout } from '@/lib/combatStats';
import { kgToLbs } from '@/lib/utils';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';

import TrendChart from '@/components/progress/TrendChart';

const GLOW: React.CSSProperties = { border: '1px solid transparent', background: 'var(--hc-card-bg)', boxShadow: 'var(--hc-card-shadow)' };
// `load`: how many recent workouts each view needs. Only the month is loaded until a longer view is opened.
const RANGES = [{ k: '30D', days: 30, points: 11, load: 80 }, { k: '90D', days: 90, points: 13, load: 170 }, { k: '1Y', days: 365, points: 14, load: 400 }] as const;
type Metric = 'strength' | 'cardio' | 'discipline';
const METRICS: { k: Metric; label: string; Icon: typeof Dumbbell }[] = [{ k: 'strength', label: 'Strength', Icon: Dumbbell }, { k: 'cardio', label: 'Cardio', Icon: HeartPulse }, { k: 'discipline', label: 'Consistency', Icon: CalendarCheck }];

/**
 * The hologram artwork, stored as a brightness mask so it can be painted in
 * the theme's accent colour on a dark screen. A band of light sweeps down it
 * and the whole figure breathes.
 */
function HoloScan({ art }: { art: string }) {
  const mask = (f: string): React.CSSProperties => ({ WebkitMaskImage: `url(${f})`, maskImage: `url(${f})`, WebkitMaskSize: 'contain', maskSize: 'contain', WebkitMaskRepeat: 'no-repeat', maskRepeat: 'no-repeat', WebkitMaskPosition: 'center', maskPosition: 'center' });
  return (
    <div className="absolute inset-0" role="img" aria-label="Body scan hologram">
      <div className="absolute inset-0 wf-holo-breathe" style={{ ...mask(`/progress/${art}.webp`), background: 'linear-gradient(180deg, var(--accent-light, var(--accent)), var(--accent))' }} />
      <div className="absolute inset-0" style={{ ...mask(`/progress/${art}-hot.webp`), background: '#fff', opacity: 0.6 }} />
      <div className="absolute inset-0 overflow-hidden" style={mask(`/progress/${art}.webp`)}>
        <div className="wf-holo-sweep absolute inset-x-0 h-[28%]" style={{ background: 'linear-gradient(180deg, transparent, rgb(255 255 255 / 0.55) 85%, rgb(255 255 255 / 0.9))' }} />
      </div>
    </div>
  );
}

/**
 * A scanner-style frame: cut corners, a thin accent edge and a soft glow, all
 * from the theme's accent. `dark` keeps a black screen behind the hologram.
 */
function Hud({ children, className = '', dark, dim, as, onClick, ariaPressed, ariaBusy }: { children: React.ReactNode; className?: string; dark?: boolean; dim?: boolean; as?: 'button'; onClick?: () => void; ariaPressed?: boolean; ariaBusy?: boolean }) {
  const inner = <span className={`wf-hud-in block relative ${dark ? 'wf-hud-dark wf-dark' : ''} ${className}`}>{children}</span>;
  const cls = `wf-hud-glow block ${dim ? 'wf-hud-dim' : ''}`;
  return as === 'button'
    ? <button type="button" onClick={onClick} aria-pressed={ariaPressed} className={`${cls} text-left active:scale-[0.98] transition-transform`}><span className="wf-hud block h-full">{inner}</span></button>
    : <div className={cls} aria-busy={ariaBusy}><div className="wf-hud h-full">{inner}</div></div>;
}

function Delta({ v, suffix = '' }: { v: number | null; suffix?: string }) {
  if (v === null) return <span className="text-[10px] text-text-tertiary">New</span>;
  const Icon = v > 0 ? ArrowUp : v < 0 ? ArrowDown : Minus;
  return (
    <span className={`inline-flex items-center gap-0.5 text-[11px] font-semibold tabular-nums ${v > 0 ? 'text-success' : v < 0 ? 'text-orange-400' : 'text-text-tertiary'}`}>
      <Icon className="w-3 h-3" />{v !== 0 && `${Math.abs(v)}${suffix}`}
    </span>
  );
}

function Spark({ pts }: { pts: number[] }) {
  const max = Math.max(1, ...pts);
  const d = pts.map((p, i) => `${i ? 'L' : 'M'} ${(i / (pts.length - 1)) * 100} ${30 - (p / max) * 26}`).join(' ');
  return (
    <svg viewBox="0 0 100 32" preserveAspectRatio="none" className="w-full h-8 mt-1" aria-hidden>
      <path d={`${d} L 100 32 L 0 32 Z`} fill="rgb(var(--accent-rgb) / 0.16)" />
      <path d={d} fill="none" stroke="var(--accent)" strokeWidth="1.6" vectorEffect="non-scaling-stroke" style={{ filter: 'drop-shadow(0 0 3px rgb(var(--accent-rgb) / 0.8))' }} />
    </svg>
  );
}

export function AnalyticsLab() {
  const { user, profile, refreshProfile } = useAuth();
  const [workouts, setWorkouts] = useState<StatWorkout[] | null>(null);
  const [range, setRange] = useState<typeof RANGES[number]['k']>('30D');
  const [metric, setMetric] = useState<Metric>('strength');
  const [fatOpen, setFatOpen] = useState(false);
  const [fatInput, setFatInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [insightOpen, setInsightOpen] = useState(false);

  const [loaded, setLoaded] = useState(0);
  const [fatLog, setFatLog] = useState<{ t: number; v: number }[]>([]);
  const need = RANGES.find((x) => x.k === range)!.load;
  useEffect(() => {
    if (!user || loaded >= need) return;
    let on = true;
    getUserWorkouts(user.uid, need).then((w) => { if (on) { setWorkouts(w as unknown as StatWorkout[]); setLoaded(need); } }).catch(() => { if (on) { setWorkouts((x) => x ?? []); setLoaded(need); } });
    return () => { on = false; };
  }, [user, need, loaded]);
  const loadFat = useMemo(() => async (uid: string) => {
    const rows = await getRecentEvents(uid, 'MEASUREMENTS_RECORDED', 365, 200).catch(() => []);
    setFatLog(rows.filter((r) => typeof r.payload.bodyFat === 'number').map((r) => ({ t: r.at, v: r.payload.bodyFat as number })).sort((a, b) => a.t - b.t));
  }, []);
  useEffect(() => { if (user) loadFat(user.uid); }, [user, loadFat]);

  const lbs = profile?.weightUnit === 'lbs';
  const p = profile as (typeof profile & { bodyFatPercent?: number }) | null;
  const fat = p?.bodyFatPercent ?? p?.medicalHistory?.bodyFatPercent ?? null;
  const weightKg = profile?.currentWeightKg ?? null;
  const mass = (kg: number) => `${(lbs ? kgToLbs(kg) : kg).toFixed(1)}`;
  const leanKg = fat !== null && weightKg ? weightKg * (1 - fat / 100) : null;
  const fatKg = fat !== null && weightKg ? weightKg * (fat / 100) : null;

  const r = RANGES.find((x) => x.k === range)!;
  // The last result for each view is kept on the phone and shown at once;
  // the fresh one replaces it when the workouts have loaded.
  const fresh = workouts !== null && loaded >= need;
  const cacheKey = user ? `wf.trend.${user.uid}.${range}` : null;
  const live = useMemo(() => {
    if (!fresh || !workouts) return null;
    return {
      series: statSeries(workouts, r.days, r.points, Date.now(), 4),
      inRange: workouts.filter((w) => { const t = toMillis(w.completedAt); return t !== null && t >= Date.now() - r.days * 86_400_000; }).length,
      any: workouts.length > 0,
    };
  }, [fresh, workouts, r.days, r.points]);
  const [saved, setSaved] = useState<typeof live>(null);
  useEffect(() => {
    if (!cacheKey) return;
    try { setSaved(JSON.parse(localStorage.getItem(cacheKey) || 'null')); } catch { setSaved(null); }
  }, [cacheKey]);
  useEffect(() => { if (cacheKey && live) { try { localStorage.setItem(cacheKey, JSON.stringify(live)); } catch { /* storage full or off */ } } }, [cacheKey, live]);
  const view = live ?? saved;
  const series = useMemo(() => view?.series ?? [], [view]);
  const inRange = view?.inRange ?? 0;
  const now = series[series.length - 1], start = series[0];
  // Change in points across the period. "New" when the period began with no score.
  const change = (k: Metric): number | null => (!now || !start ? null : start[k] === 0 && now[k] > 0 ? null : now[k] - start[k]);

  const insight = useMemo(() => {
    if (!view) return null;
    if (!view.any) return { head: 'Log your first workout and your trends start here.', lines: [] as string[] };
    if (!now || inRange === 0) return { head: `No workouts logged in the last ${r.days} days. Your scores fade until you train again.`, lines: [] };
    const lines = METRICS.map(({ k, label }) => {
      const c = change(k);
      return c === null ? `${label} is new this period: now ${now[k]} out of 100.` : c > 0 ? `${label} is up ${c} points, to ${now[k]} out of 100.` : c < 0 ? `${label} is down ${Math.abs(c)} points, to ${now[k]} out of 100.` : `${label} is holding at ${now[k]} out of 100.`;
    });
    const best = [...METRICS].sort((a, b) => (change(b.k) ?? 0) - (change(a.k) ?? 0))[0];
    const worst = [...METRICS].sort((a, b) => (change(a.k) ?? 0) - (change(b.k) ?? 0))[0];
    const bc = change(best.k) ?? 0, wc = change(worst.k) ?? 0;
    const head = bc > 0 && wc < 0 ? `${best.label} is up ${bc} points over ${r.days} days, but ${worst.label.toLowerCase()} has dropped ${Math.abs(wc)}.`
      : bc > 0 ? `${best.label} is your biggest gain: up ${bc} points over ${r.days} days.`
      : wc < 0 ? `${worst.label} has dropped ${Math.abs(wc)} points over ${r.days} days. A session this week turns it around.`
      : `Your scores are steady over the last ${r.days} days.`;
    return { head, lines: [...lines, `${inRange} workout${inRange === 1 ? '' : 's'} logged in the last ${r.days} days.`] };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, series, inRange, r.days]);

  const saveFat = async () => {
    if (!user) return;
    const v = parseFloat(fatInput.replace(',', '.'));
    if (!Number.isFinite(v) || v < 3 || v > 60) { toast.error('Enter a body fat between 3 and 60%'); return; }
    setSaving(true);
    try {
      await recordBodyFat(user.uid, v);
      await Promise.all([refreshProfile(), loadFat(user.uid)]);
      setFatOpen(false); toast.success('Body fat saved');
    } catch { toast.error('Could not save'); } finally { setSaving(false); }
  };

  const unit = lbs ? 'lb' : 'kg';
  const metricLabel = METRICS.find((m) => m.k === metric)!.label;
  const female = ((profile as { sex?: string } | null)?.sex ?? profile?.onboarding?.sex) === 'female';
  const fatDelta = fatLog.length >= 2 ? Math.round((fatLog[fatLog.length - 1].v - fatLog[0].v) * 10) / 10 : null;
  return (
    <div className="space-y-4">
      {/* Body scanner + composition */}
      <div className="grid grid-cols-[1.12fr_1fr] gap-3 wf-rise">
        <Hud dark className="h-[372px]">
          <div aria-hidden className="absolute inset-0 wf-hud-grid" />
          <div aria-hidden className="absolute left-1/2 top-[46%] w-[76%] aspect-square -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ backgroundColor: 'var(--accent)', opacity: 0.14, filter: 'blur(40px)' }} />
          <HoloScan art={female ? 'scan-female' : 'scan-male'} />
        </Hud>
        <Hud className="h-[372px] p-3 flex flex-col">
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-text-secondary leading-snug">Body<br />composition</p>
          {fat !== null ? (
            <>
              <button type="button" onClick={() => { setFatInput(String(fat)); setFatOpen(true); }} className="relative mx-auto mt-2 w-[128px] h-[128px] flex-shrink-0 active:scale-95 transition-transform" aria-label={`Body fat ${fat} percent. Tap to add a new reading.`}>
                <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
                  <circle cx="50" cy="50" r="44" fill="none" stroke="var(--progress-track)" strokeWidth="7" />
                  <circle cx="50" cy="50" r="34" fill="none" style={{ stroke: 'rgb(var(--accent-rgb) / 0.28)' }} strokeWidth="1" />
                  <circle className="wf-ring-fill" cx="50" cy="50" r="44" fill="none" stroke="var(--accent)" strokeWidth="7" strokeLinecap="round" strokeDasharray={`${(Math.min(fat, 50) / 50) * 276.5} 276.5`} style={{ filter: 'drop-shadow(0 0 5px rgb(var(--accent-rgb) / 0.85))' }} />
                </svg>
                <span className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-[34px] font-black italic text-white leading-none tabular-nums">{fat}<span className="text-base">%</span></span>
                  <span className="text-[11px] text-text-secondary mt-1">Body Fat</span>
                </span>
              </button>
              <div className="mt-auto rounded-xl px-2.5" style={{ background: 'var(--hc-tile-bg)', border: '1px solid var(--hc-tile-border)' }}>
                {[{ Icon: BicepsFlexed, label: 'Lean mass', v: leanKg }, { Icon: Droplets, label: 'Fat mass', v: fatKg }].map(({ Icon, label, v }, i) => (
                  <div key={label} className="flex items-center gap-2.5 py-2.5" style={i ? { borderTop: '1px solid var(--hc-divider)' } : undefined}>
                    <span className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: 'rgb(var(--accent-rgb) / 0.12)', border: '1px solid rgb(var(--accent-rgb) / 0.4)', boxShadow: '0 0 10px rgb(var(--accent-rgb) / 0.3)' }}><Icon className="w-[18px] h-[18px] text-accent" strokeWidth={1.7} /></span>
                    <span className="min-w-0">
                      <span className="block text-[10px] uppercase tracking-wider text-text-secondary">{label}</span>
                      <span className="block text-xl font-black text-white leading-tight tabular-nums">{v ? mass(v) : '—'} <span className="text-xs font-semibold text-text-secondary">{unit}</span></span>
                    </span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col justify-center text-center">
              <p className="text-sm font-bold text-white">No reading yet</p>
              <p className="text-[11px] text-text-tertiary mt-1.5 leading-snug">Add a body fat reading from a smart scale, calipers or a scan to see lean and fat mass.</p>
              <Button size="sm" className="mt-3 mx-auto !text-white" onClick={() => { setFatInput(''); setFatOpen(true); }}><Plus className="w-3.5 h-3.5" /> Add reading</Button>
              {weightKg && <p className="text-[11px] text-text-secondary mt-3">Weight: <span className="font-bold text-white">{mass(weightKg)} {unit}</span></p>}
            </div>
          )}
        </Hud>
      </div>

      {/* Insight */}
      {insight && (
        <Hud as="button" onClick={() => insight.lines.length > 0 && setInsightOpen(true)} className="w-full px-3.5 py-3 flex items-center gap-3 text-left wf-rise">
          <BrainCircuit className="w-9 h-9 text-accent flex-shrink-0" strokeWidth={1.3} style={{ filter: 'drop-shadow(0 0 6px rgb(var(--accent-rgb) / 0.7))' }} />
          <span className="w-px self-stretch" style={{ background: 'var(--hc-divider)' }} />
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-bold uppercase tracking-[0.16em] text-accent">Training insight</span>
            <span className="block text-sm text-white mt-0.5 leading-snug">{insight.head}</span>
          </span>
          {insight.lines.length > 0 && <ChevronRight className="w-5 h-5 text-accent flex-shrink-0" />}
        </Hud>
      )}

      <p className="text-[11px] text-text-tertiary px-1">
        {fat === null ? 'Add a body fat reading to unlock lean mass, fat mass and your fat loss trend.'
          : !weightKg ? 'Log your weight below to work out lean and fat mass.'
          : fatDelta !== null ? `Body fat ${fatDelta > 0 ? 'up' : fatDelta < 0 ? 'down' : 'unchanged'}${fatDelta ? ` ${Math.abs(fatDelta)} points` : ''} since ${new Date(fatLog[0].t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}. Tap the ring to add a reading.`
          : 'Tap the body fat ring to add a new reading. Two readings start your fat loss trend.'}
      </p>

      {fatLog.length >= 2 && (
        <Hud className="pt-3 px-2 pb-1 wf-rise">
          <p className="px-2 text-[10px] font-bold uppercase tracking-[0.16em] text-text-tertiary">Body fat · last 12 months</p>
          <TrendChart data={fatLog} label="Body fat" domain={[Math.max(0, Math.floor(Math.min(...fatLog.map((f) => f.v)) - 2)), Math.ceil(Math.max(...fatLog.map((f) => f.v)) + 2)]} show={(v) => `${v}%`} />
        </Hud>
      )}

      {/* Performance trends */}
      <div className="wf-rise pt-1" style={{ animationDelay: '0.04s' }}>
        <div className="flex items-center gap-2.5 mb-3">
          <TrendingUp className="w-5 h-5 text-accent" style={{ filter: 'drop-shadow(0 0 5px rgb(var(--accent-rgb) / 0.7))' }} />
          <p className="text-sm font-semibold uppercase tracking-[0.22em] text-text-secondary">Performance trends</p>
          <span className="flex-1 h-px" style={{ background: 'linear-gradient(90deg, rgb(var(--accent-rgb) / 0.35), transparent)' }} />
        </div>
        <div className="grid grid-cols-3 gap-0.5 p-[3px] rounded-full mb-3 mx-auto max-w-[260px]" role="tablist" aria-label="Time range" style={{ background: 'var(--hc-tile-bg)', border: '1px solid rgb(var(--accent-rgb) / 0.3)' }}>
          {RANGES.map((x) => (
            <button key={x.k} type="button" role="tab" aria-selected={range === x.k} onClick={() => setRange(x.k)}
              className={`py-1.5 rounded-full text-sm font-bold transition-all ${range === x.k ? '' : 'text-text-secondary'}`}
              style={range === x.k ? { background: 'linear-gradient(180deg, var(--accent-light, var(--accent)), var(--accent))', color: '#fff', boxShadow: '0 0 14px rgb(var(--accent-rgb) / 0.6)' } : undefined}>{x.k}</button>
          ))}
        </div>
        {!view ? (
          <div className="h-[170px] rounded-[20px] animate-pulse" style={GLOW} />
        ) : !view.any ? (
          <Hud className="px-4 py-8 text-center">
            <p className="text-sm font-bold text-white">No training data yet</p>
            <p className="text-xs text-text-tertiary mt-1">Finish a workout and your strength, cardio and consistency scores appear here.</p>
          </Hud>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-2">
              {METRICS.map(({ k, label, Icon }) => (
                <Hud as="button" key={k} onClick={() => setMetric(k)} ariaPressed={metric === k} dim={metric !== k} className="px-2.5 pt-2.5 pb-2 text-left w-full h-full">
                  <Icon className="w-6 h-6 text-accent" strokeWidth={1.7} style={{ filter: 'drop-shadow(0 0 4px rgb(var(--accent-rgb) / 0.6))' }} />
                  <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-text-secondary mt-1.5 truncate">{label}</p>
                  <Delta v={change(k)} />
                  <p className="text-[28px] font-black italic text-white leading-none mt-0.5 tabular-nums">{now?.[k] ?? 0}</p>
                  {series.length >= 2 ? <Spark pts={series.map((s) => s[k])} /> : <p className="text-[10px] text-text-tertiary mt-2">Not enough history</p>}
                </Hud>
              ))}
            </div>
            <Hud className="mt-3 pt-3 px-2 pb-1" ariaBusy={!live}>
              <p className="px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-text-tertiary">{metricLabel} score · last {r.days} days</p>
              <TrendChart data={series.map((s) => ({ t: s.t, v: s[metric] }))} label={metricLabel} />
            </Hud>
            <p className="text-[10px] text-text-tertiary mt-2 px-1">Scores run 0 to 100 and come from your own logged workouts over the four weeks before each point. Changes are in points.</p>
          </>
        )}
      </div>

      <Modal open={insightOpen} onClose={() => setInsightOpen(false)} title={`Last ${r.days} days`}>
        <ul className="space-y-2.5">
          {insight?.lines.map((l) => <li key={l} className="text-sm text-text-secondary flex gap-2"><span className="text-accent">•</span><span>{l}</span></li>)}
        </ul>
        <p className="text-xs text-text-tertiary mt-4">Based only on your own logged workouts. Strength counts sets, cardio counts minutes, consistency counts the days you trained.</p>
      </Modal>

      <Modal open={fatOpen} onClose={() => setFatOpen(false)} title="Body fat">
        <p className="text-xs text-text-tertiary mb-3">Enter a reading from a smart scale, calipers or a body scan. Lean and fat mass are worked out from this and your logged weight.</p>
        <div className="flex items-center gap-2">
          <input type="number" inputMode="decimal" min={3} max={60} step="0.1" value={fatInput} onChange={(e) => setFatInput(e.target.value)} placeholder="e.g. 18" autoFocus
            className="flex-1 rounded-xl px-4 py-3 text-lg font-bold bg-surface-elevated text-white border border-border outline-none focus:border-accent" aria-label="Body fat percent" />
          <span className="text-lg font-bold text-text-secondary">%</span>
        </div>
        <Button className="w-full mt-4 !text-white" onClick={saveFat} disabled={saving}>{saving ? 'Saving…' : 'Save'}</Button>
      </Modal>
    </div>
  );
}
