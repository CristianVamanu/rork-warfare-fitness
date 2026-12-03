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
import nextDynamic from 'next/dynamic';
import toast from 'react-hot-toast';
import { ArrowUp, ArrowDown, Minus, ChevronRight, BrainCircuit, Plus } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { getUserWorkouts, updateUserDoc } from '@/lib/firestore';
import { statSeries, toMillis, type StatWorkout } from '@/lib/combatStats';
import { kgToLbs } from '@/lib/utils';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';

const TrendChart = nextDynamic(() => import('@/components/progress/TrendChart'), { ssr: false, loading: () => <div className="h-[190px]" /> });

const GLOW: React.CSSProperties = { border: '1px solid transparent', background: 'var(--hc-card-bg)', boxShadow: 'var(--hc-card-shadow)' };
const RANGES = [{ k: '30D', days: 30, points: 11 }, { k: '90D', days: 90, points: 13 }, { k: '1Y', days: 365, points: 14 }] as const;
type Metric = 'strength' | 'cardio' | 'discipline';
const METRICS: { k: Metric; label: string }[] = [{ k: 'strength', label: 'Strength' }, { k: 'cardio', label: 'Cardio' }, { k: 'discipline', label: 'Consistency' }];

/**
 * The hologram artwork, stored as a brightness mask so it can be painted in
 * the theme's accent colour on a dark screen. A band of light sweeps down it
 * and the whole figure breathes.
 */
function HoloScan({ art }: { art: string }) {
  const mask = (f: string): React.CSSProperties => ({ WebkitMaskImage: `url(${f})`, maskImage: `url(${f})`, WebkitMaskSize: 'contain', maskSize: 'contain', WebkitMaskRepeat: 'no-repeat', maskRepeat: 'no-repeat', WebkitMaskPosition: 'center', maskPosition: 'center' });
  return (
    <div className="relative w-full h-full" role="img" aria-label="Body scan hologram">
      <div className="absolute inset-0 wf-holo-breathe" style={{ ...mask(`/progress/${art}.webp`), background: 'linear-gradient(180deg, var(--accent-light, var(--accent)), var(--accent))' }} />
      <div className="absolute inset-0" style={{ ...mask(`/progress/${art}-hot.webp`), background: '#fff', opacity: 0.85 }} />
      <div className="absolute inset-0 overflow-hidden" style={mask(`/progress/${art}.webp`)}>
        <div className="wf-holo-sweep absolute inset-x-0 h-[28%]" style={{ background: 'linear-gradient(180deg, transparent, rgb(255 255 255 / 0.75) 85%, #fff)' }} />
      </div>
    </div>
  );
}

/** Wireframe figure with scan rings, for members with no artwork yet. */
function BodyScan() {
  // Left half of the body outline; the right half is the same path mirrored.
  const half = 'M100 62 L91 62 C88 74 70 76 58 82 C44 88 40 104 41 120 C40 150 34 170 31 196 C28 215 26 232 25 246 C22 262 26 274 32 272 C37 270 38 258 39 248 C43 225 48 200 51 176 C53 160 56 140 58 124 C60 150 64 170 66 188 C62 205 60 222 61 240 C60 280 64 310 66 330 C64 350 64 380 70 402 C66 412 62 418 72 420 L88 420 C92 414 88 404 88 396 C90 370 90 350 89 332 C92 300 96 270 100 250';
  const a = 'rgb(var(--accent-rgb) / ';
  return (
    <svg viewBox="0 0 200 440" className="w-full h-full" role="img" aria-label="Body scan illustration">
      <defs>
        <clipPath id="wfBody">
          <ellipse cx="100" cy="36" rx="21" ry="26" />
          <path d={`${half} Z`} /><path d={`${half} Z`} transform="translate(200 0) scale(-1 1)" />
        </clipPath>
        <linearGradient id="wfScan" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--accent)" stopOpacity="0" /><stop offset="0.8" stopColor="var(--accent)" stopOpacity="0.55" /><stop offset="1" stopColor="var(--accent)" stopOpacity="0.9" />
        </linearGradient>
        <radialGradient id="wfAura" cx="50%" cy="45%" r="50%"><stop offset="0" stopColor="var(--accent)" stopOpacity="0.28" /><stop offset="1" stopColor="var(--accent)" stopOpacity="0" /></radialGradient>
      </defs>
      <ellipse cx="100" cy="210" rx="100" ry="210" fill="url(#wfAura)" />
      {/* platform */}
      {[0, 1, 2].map((i) => <ellipse key={i} cx="100" cy="422" rx={44 + i * 22} ry={6 + i * 3.4} fill="none" stroke={`${a}${0.75 - i * 0.22})`} strokeWidth={i === 0 ? 2 : 1.2} />)}
      <ellipse cx="100" cy="422" rx="40" ry="5" fill={`${a}0.25)`} />
      {/* back halves of the scan rings */}
      {[130, 250].map((y, i) => <path key={y} d={`M ${18 - i * 4} ${y} A ${82 + i * 4} 15 0 0 1 ${182 + i * 4} ${y}`} fill="none" stroke={`${a}0.3)`} strokeWidth="1.2" />)}
      {/* body: faint fill, wire mesh, bright outline */}
      <g clipPath="url(#wfBody)">
        <rect width="200" height="440" fill={`${a}0.12)`} />
        {Array.from({ length: 30 }, (_, i) => <path key={i} d={`M 10 ${12 + i * 14} Q 100 ${22 + i * 14} 190 ${12 + i * 14}`} fill="none" stroke={`${a}0.5)`} strokeWidth="0.9" />)}
        {[-56, -42, -28, -14, 0, 14, 28, 42, 56].map((x) => <path key={x} d={`M ${100 + x} 0 Q ${100 + x * 0.82} 220 ${100 + x * 0.6} 440`} fill="none" stroke={`${a}0.35)`} strokeWidth="0.8" />)}
        {/* chest, abs, knees */}
        <path d="M100 96 C88 92 70 96 66 112 C74 124 92 124 100 116 C108 124 126 124 134 112 C130 96 112 92 100 96" fill="none" stroke={`${a}0.9)`} strokeWidth="1.3" />
        <path d="M100 118 L100 236 M84 140 L116 140 M83 160 L117 160 M83 180 L117 180 M72 204 Q100 226 128 204" fill="none" stroke={`${a}0.8)`} strokeWidth="1.1" />
        <ellipse cx="77" cy="332" rx="9" ry="12" fill="none" stroke={`${a}0.8)`} strokeWidth="1.1" /><ellipse cx="123" cy="332" rx="9" ry="12" fill="none" stroke={`${a}0.8)`} strokeWidth="1.1" />
        <rect className="wf-scan-sweep" x="0" y="-90" width="200" height="90" fill="url(#wfScan)" />
      </g>
      <g fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinejoin="round" style={{ filter: 'drop-shadow(0 0 5px rgb(var(--accent-rgb) / 0.9))' }}>
        <ellipse cx="100" cy="36" rx="21" ry="26" />
        <path d={half} /><path d={half} transform="translate(200 0) scale(-1 1)" />
      </g>
      {/* front halves of the scan rings */}
      {[130, 250].map((y, i) => <path key={y} className="wf-scan-ring" d={`M ${18 - i * 4} ${y} A ${82 + i * 4} 15 0 0 0 ${182 + i * 4} ${y}`} fill="none" stroke="var(--accent)" strokeWidth="1.8" style={{ filter: 'drop-shadow(0 0 4px rgb(var(--accent-rgb) / 0.9))', animationDelay: `${i * 0.9}s` }} />)}
    </svg>
  );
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
      <path d={d} fill="none" stroke="var(--accent)" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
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

  useEffect(() => {
    if (!user) return;
    let on = true;
    // A year of sessions for the 1Y view.
    getUserWorkouts(user.uid, 400).then((w) => { if (on) setWorkouts(w as unknown as StatWorkout[]); }).catch(() => { if (on) setWorkouts([]); });
    return () => { on = false; };
  }, [user]);

  const lbs = profile?.weightUnit === 'lbs';
  const p = profile as (typeof profile & { bodyFatPercent?: number }) | null;
  const fat = p?.bodyFatPercent ?? p?.medicalHistory?.bodyFatPercent ?? null;
  const weightKg = profile?.currentWeightKg ?? null;
  const mass = (kg: number) => `${(lbs ? kgToLbs(kg) : kg).toFixed(1)}`;
  const leanKg = fat !== null && weightKg ? weightKg * (1 - fat / 100) : null;
  const fatKg = fat !== null && weightKg ? weightKg * (fat / 100) : null;

  const r = RANGES.find((x) => x.k === range)!;
  const series = useMemo(() => (workouts ? statSeries(workouts, r.days, r.points, Date.now(), 4) : []), [workouts, r.days, r.points]);
  const inRange = useMemo(() => (workouts ?? []).filter((w) => { const t = toMillis(w.completedAt); return t !== null && t >= Date.now() - r.days * 86_400_000; }).length, [workouts, r.days]);
  const now = series[series.length - 1], start = series[0];
  // Change in points across the period. "New" when the period began with no score.
  const change = (k: Metric): number | null => (!now || !start ? null : start[k] === 0 && now[k] > 0 ? null : now[k] - start[k]);

  const insight = useMemo(() => {
    if (!workouts) return null;
    if (workouts.length === 0) return { head: 'Log your first workout and your trends start here.', lines: [] as string[] };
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
  }, [workouts, series, inRange, r.days]);

  const saveFat = async () => {
    if (!user) return;
    const v = parseFloat(fatInput.replace(',', '.'));
    if (!Number.isFinite(v) || v < 3 || v > 60) { toast.error('Enter a body fat between 3 and 60%'); return; }
    setSaving(true);
    try {
      await updateUserDoc(user.uid, { bodyFatPercent: Math.round(v * 10) / 10 });
      await refreshProfile();
      setFatOpen(false); toast.success('Body fat saved');
    } catch { toast.error('Could not save'); } finally { setSaving(false); }
  };

  const unit = lbs ? 'lb' : 'kg';
  const metricLabel = METRICS.find((m) => m.k === metric)!.label;
  return (
    <div className="space-y-5">
      {/* Body scan + composition */}
      <div className="grid grid-cols-[1.15fr_1fr] gap-3 wf-rise">
        <div className="rounded-[20px] h-[330px] overflow-hidden" style={{ border: '1px solid rgb(var(--accent-rgb) / 0.45)', background: 'radial-gradient(circle at 50% 45%, rgb(var(--accent-rgb) / 0.16), #0A0A0A 72%)', boxShadow: 'var(--hc-card-shadow)' }}>
          {((profile as { sex?: string } | null)?.sex ?? profile?.onboarding?.sex) === 'female' ? <HoloScan art="scan-female" /> : <div className="p-2 h-full"><BodyScan /></div>}
        </div>
        <div className="rounded-[20px] p-3.5 flex flex-col" style={GLOW}>
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-text-secondary">Body composition</p>
          {fat !== null ? (
            <>
              <button type="button" onClick={() => { setFatInput(String(fat)); setFatOpen(true); }} className="relative mx-auto mt-3 w-[104px] h-[104px] flex-shrink-0" aria-label={`Body fat ${fat} percent. Tap to update.`}>
                <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
                  <circle cx="50" cy="50" r="43" fill="none" stroke="var(--progress-track)" strokeWidth="5" />
                  <circle cx="50" cy="50" r="43" fill="none" stroke="var(--accent)" strokeWidth="5" strokeLinecap="round" strokeDasharray={`${(Math.min(fat, 50) / 50) * 270} 270`} style={{ filter: 'drop-shadow(0 0 4px rgb(var(--accent-rgb) / 0.8))' }} />
                </svg>
                <span className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-2xl font-black italic text-white leading-none tabular-nums">{fat}<span className="text-xs">%</span></span>
                  <span className="text-[10px] text-text-tertiary mt-1">Body fat</span>
                </span>
              </button>
              <div className="mt-auto space-y-2.5 pt-3">
                <div><p className="text-[10px] uppercase tracking-wider text-text-tertiary">Lean mass</p><p className="text-xl font-black italic text-white leading-tight tabular-nums">{leanKg ? mass(leanKg) : '—'} <span className="text-xs font-semibold text-text-secondary not-italic">{unit}</span></p></div>
                <div><p className="text-[10px] uppercase tracking-wider text-text-tertiary">Fat mass</p><p className="text-xl font-black italic text-white leading-tight tabular-nums">{fatKg ? mass(fatKg) : '—'} <span className="text-xs font-semibold text-text-secondary not-italic">{unit}</span></p></div>
                {!weightKg && <p className="text-[10px] text-text-tertiary">Log your weight below to see these.</p>}
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col justify-center text-center">
              <p className="text-sm font-bold text-white">No body fat recorded</p>
              <p className="text-[11px] text-text-tertiary mt-1.5 leading-snug">Add a reading from a smart scale, calipers or a scan to see lean and fat mass.</p>
              <Button size="sm" className="mt-3 mx-auto" onClick={() => { setFatInput(''); setFatOpen(true); }}><Plus className="w-3.5 h-3.5" /> Add body fat</Button>
              {weightKg && <p className="text-[11px] text-text-secondary mt-3">Weight: <span className="font-bold text-white">{mass(weightKg)} {unit}</span></p>}
            </div>
          )}
        </div>
      </div>

      {/* Performance trends */}
      <div className="wf-rise" style={{ animationDelay: '0.04s' }}>
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-text-secondary mb-2.5">Performance trends</p>
        <div className="grid grid-cols-3 gap-1 p-1 rounded-full mb-3" role="tablist" aria-label="Time range" style={{ background: 'var(--hc-tile-bg)', border: '1px solid var(--hc-tile-border)' }}>
          {RANGES.map((x) => (
            <button key={x.k} type="button" role="tab" aria-selected={range === x.k} onClick={() => setRange(x.k)}
              className={`py-1.5 rounded-full text-xs font-bold transition-all ${range === x.k ? 'text-white' : 'text-text-secondary'}`}
              style={range === x.k ? { background: 'var(--accent)', color: '#fff', boxShadow: '0 0 14px rgb(var(--accent-rgb) / 0.55)' } : undefined}>{x.k}</button>
          ))}
        </div>
        {workouts === null ? (
          <div className="h-[310px] rounded-[20px] animate-pulse" style={GLOW} />
        ) : workouts.length === 0 ? (
          <div className="rounded-[20px] px-4 py-8 text-center" style={GLOW}>
            <p className="text-sm font-bold text-white">No training data yet</p>
            <p className="text-xs text-text-tertiary mt-1">Finish a workout and your strength, cardio and consistency scores appear here.</p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-2">
              {METRICS.map(({ k, label }) => (
                <button key={k} type="button" onClick={() => setMetric(k)} aria-pressed={metric === k}
                  className="rounded-2xl px-2.5 pt-2.5 pb-1.5 text-left transition-all"
                  style={metric === k ? GLOW : { background: 'var(--hc-tile-bg)', border: '1px solid var(--hc-tile-border)' }}>
                  <p className="text-[11px] font-semibold text-text-secondary truncate">{label}</p>
                  <Delta v={change(k)} />
                  <p className="text-2xl font-black italic text-white leading-none mt-1 tabular-nums">{now?.[k] ?? 0}</p>
                  <Spark pts={series.map((s) => s[k])} />
                </button>
              ))}
            </div>
            <div className="rounded-[20px] mt-3 pt-3 pr-1 pb-1" style={GLOW}>
              <p className="px-4 text-[10px] font-bold uppercase tracking-[0.14em] text-text-tertiary">{metricLabel} score · last {r.days} days</p>
              <TrendChart data={series.map((s) => ({ t: s.t, v: s[metric] }))} label={metricLabel} />
            </div>
            <p className="text-[10px] text-text-tertiary mt-2 px-1">Scores run 0 to 100 and come from your own logged workouts over the four weeks before each point. Changes are in points.</p>
          </>
        )}
      </div>

      {/* Insight */}
      {insight && (
        <button type="button" onClick={() => insight.lines.length > 0 && setInsightOpen(true)} className="w-full rounded-[20px] p-4 flex items-center gap-3.5 text-left wf-rise" style={{ ...GLOW, animationDelay: '0.08s' }}>
          <span className="w-12 h-12 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ background: 'rgb(var(--accent-rgb) / 0.12)', border: '1px solid rgb(var(--accent-rgb) / 0.4)', boxShadow: '0 0 16px rgb(var(--accent-rgb) / 0.35)' }}>
            <BrainCircuit className="w-6 h-6 text-accent" strokeWidth={1.6} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[11px] font-bold uppercase tracking-[0.14em] text-accent">Training insight</span>
            <span className="block text-sm text-white mt-0.5 leading-snug">{insight.head}</span>
          </span>
          {insight.lines.length > 0 && <ChevronRight className="w-5 h-5 text-accent flex-shrink-0" />}
        </button>
      )}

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
