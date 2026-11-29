'use client';
export const dynamic = 'force-dynamic';

import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import { Header } from '@/components/layout/Header';
import { Card } from '@/components/ui/Card';
import { getStrengthMe, type StrengthMe } from '@/lib/strength/client';
import { rankIndex, scoreSet, loadForScore, toKg, LBS_PER_KG } from '@/lib/strength/engine';
import { getExerciseVideos } from '@/lib/firestore';
import { exerciseKey } from '@/lib/exerciseName';
import { useAuth } from '@/contexts/AuthContext';
import Link from 'next/link';
import { RankBadge, RankProgress, Leaderboard } from '@/components/strength/StrengthBits';
import { StrengthShare } from '@/components/strength/StrengthShare';
import { LogLift } from '@/components/strength/LogLift';

const DEMO_NAMES: Record<string, string[]> = {
  row: ['Barbell Bent-over Row Overgrip', 'Barbell Bent-over Row', 'Bent Over Barbell Row'],
  chinup: ['Close Grip Chin-up', 'Chin-up', 'Chin-ups'],
  pullup: ['Pull-up (shoulder grip)', 'Pull-up', 'Pull-ups'],
  dip: ['Chest Dips', 'Triceps Dips'],
  pushup: ['Push-ups'],
  squat: ['Classic Barbell Squat', 'Squat'],
  ohp: ['Military Press'],
  bench: ['Barbell Bench Press'],
  deadlift: ['Barbell Deadlift', 'Deadlift'],
};

export default function LiftStrengthPage() {
  const { id } = useParams<{ id: string }>();
  const { profile: user } = useAuth();
  const unit: 'kg' | 'lbs' = user?.weightUnit === 'lbs' ? 'lbs' : 'kg';
  const [me, setMe] = useState<StrengthMe | null>(null);
  const [error, setError] = useState('');
  const [video, setVideo] = useState('');
  const [w, setW] = useState(''); const [reps, setReps] = useState('5');

  useEffect(() => { getStrengthMe().then(setMe).catch((e) => setError((e as Error).message)); }, []);
  const model = me?.config.exercises[id];
  // Only a clip that is this exact lift. A near match (a different grip or
  // variation) is worse than no demo at all.
  useEffect(() => {
    if (!model) return;
    // Library clips are named by variation ("Barbell Bent-over Row Overgrip"),
    // so each lift lists the clip names that show it, best first.
    const wanted = [...(DEMO_NAMES[model.id] ?? []).map((n) => exerciseKey(n)), ...model.keys, exerciseKey(model.name)];
    getExerciseVideos().then((lib) => {
      const keyed = lib.map((v) => ({ v, keys: [v.name, ...(v.aliases ?? [])].map((n) => exerciseKey(n)) }));
      const hit = wanted.map((k) => keyed.find((x) => x.keys.includes(k))).find(Boolean)?.v;
      setVideo(hit?.videoUrl ?? '');
    }).catch(() => {});
  }, [model]);

  const show = (kg: number) => `${Math.round(unit === 'lbs' ? kg * LBS_PER_KG : kg)} ${unit}`;
  const calc = useMemo(() => {
    if (!me || !model) return null;
    const weight = Number(w), r = Number(reps);
    if (!(r >= 1) || (model.metric === 'load' && !(weight > 0))) return null;
    return scoreSet(model, me.profile.sex ?? undefined, me.bodyweightKg ?? undefined, { weightKg: toKg(weight || 0, unit), reps: r }, me.config);
  }, [me, model, w, reps, unit]);

  if (error) return <div className="min-h-screen"><Header title="Strength" showBack /><p className="px-4 py-10 text-center text-sm text-text-secondary">{error}</p></div>;
  if (!me) return <div className="min-h-screen"><Header title="Strength" showBack /><div className="px-4 py-6"><div className="h-40 rounded-2xl bg-surface-elevated animate-pulse" /></div></div>;
  if (!model || !model.enabled) return <div className="min-h-screen"><Header title="Strength" showBack /><p className="px-4 py-10 text-center text-sm text-text-secondary">This lift is not ranked.</p></div>;

  const cfg = me.config, sex = me.profile.sex, bw = me.bodyweightKg;
  const rating = me.ratings.find((r) => r.exerciseId === id);
  const rank = rating ? rankIndex(rating.best.score, cfg.ranks) : null;
  const next = rank !== null ? cfg.ranks[rank + 1] : cfg.ranks[1];
  const hist = rating?.history ?? [];
  const samples = me.samples[id] ?? 0;
  const status = samples < cfg.sample.experimental ? 'Starting standard' : samples < cfg.sample.provisional ? 'Experimental' : samples < cfg.sample.reliable ? 'Provisional' : 'Established';
  const need = (score: number) => {
    if (!sex || (model.metric !== 'reps' && !bw)) return null;
    const v = loadForScore(model, sex, bw ?? 80, score, cfg);
    if (v === null) return null;
    if (model.metric === 'reps') return `${v} reps`;
    if (model.metric === 'system') return v <= 0 ? 'bodyweight' : `+${show(v)}`;
    return show(v);
  };
  const H = 90, Wd = 300;
  const pts = hist.map((p, i) => `${hist.length === 1 ? Wd / 2 : (i / (hist.length - 1)) * Wd},${H - (p.score / 1000) * H}`).join(' ');

  return (
    <div className="min-h-screen pb-28">
      <Header title={model.name} showBack />
      <div className="px-4 py-5 space-y-5 max-w-3xl mx-auto">
        <Card className="p-5 sr-main sr-flat">
          <div className="flex items-center gap-4">
            <RankBadge rank={rank ?? 0} size={96} name={rank !== null ? cfg.ranks[rank].name : undefined} className={`shrink-0 ${rank === null ? 'opacity-30 grayscale' : ''}`} />
            <div className="flex-1 min-w-0">
              {rating && rank !== null ? (
                <>
                  <p className="sr-h">{cfg.ranks[rank].name} rank</p>
                  <p className="text-5xl font-black text-white leading-none tabular-nums mt-2">{rating.best.score}<span className="text-sm font-bold text-text-tertiary"> / 1000</span></p>
                  {rating.best.e1rmKg !== null && <p className="text-xs text-text-secondary mt-1.5">Estimated max: {model.metric === 'system' ? (rating.best.e1rmKg <= 0 ? 'bodyweight' : `bodyweight + ${show(rating.best.e1rmKg)}`) : show(rating.best.e1rmKg)}</p>}
                </>
              ) : (
                <>
                  <p className="text-lg font-black text-white">Not rated yet</p>
                  <p className="text-sm text-text-secondary mt-1">Log a working set of {model.name.toLowerCase()} and it is rated straight away.</p>
                </>
              )}
            </div>
          </div>
          {rating && rank !== null && (
            <>
              <div className="mt-4"><RankProgress score={rating.best.score} cfg={cfg} /></div>
              {next
                ? <p className="text-sm text-text-secondary mt-2"><b className="text-white">{next.min - rating.best.score} points</b> to {next.name}{need(next.min) ? (model.metric === 'reps' ? `: ${need(next.min)} in one set` : model.metric === 'system' ? `: one rep at ${need(next.min)}` : `: about ${need(next.min)} for one rep`) : ''}</p>
                : <p className="text-sm text-text-secondary mt-2">Top rank reached.</p>}
              {rating.review && <p className="text-xs text-accent mt-1.5">Your latest result is being checked before it appears on leaderboards.</p>}
            </>
          )}
          {sex && (bw || model.metric === 'reps') ? (
            <div className={`sr-actions mt-4 grid gap-2 ${rating && rank !== null ? 'grid-cols-3' : 'grid-cols-1'}`}>
              <LogLift lifts={[model]} fixed={id} label={rating ? 'Log' : `Log ${model.name.toLowerCase()}`} onLogged={() => { getStrengthMe().then(setMe).catch(() => {}); }} />
              {rating && rank !== null && (
                <>
                  <StrengthShare data={{ lift: model.name, score: rating.best.score, rank, rankName: cfg.ranks[rank].name, rankColor: cfg.ranks[rank].color, est: rating.best.e1rmKg === null ? null : model.metric === 'system' ? (rating.best.e1rmKg <= 0 ? 'Bodyweight' : `BW + ${show(rating.best.e1rmKg)}`) : show(rating.best.e1rmKg), bodyweight: rating.best.bodyweightKg ? show(rating.best.bodyweightKg) : null, date: new Date(rating.best.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }), name: me.profile.name, photo: me.profile.photo, set: model.metric === 'reps' ? `${rating.best.reps} reps in one set` : model.metric === 'system' ? `${rating.best.weightKg > 0 ? `Bodyweight + ${show(rating.best.weightKg)}` : 'Bodyweight'} x ${rating.best.reps}` : `${show(rating.best.weightKg)} x ${rating.best.reps}`, need: rank > 0 && need(cfg.ranks[rank].min) ? `${cfg.ranks[rank].name} starts at ${need(cfg.ranks[rank].min)}${model.metric === 'load' ? ' for one rep' : ''}` : null }} />
                  <Link href={`/strength/${id}/history`} className="inline-flex items-center px-3 py-2 rounded-xl border border-white/10 text-xs font-bold text-white">History</Link>
                </>
              )}
            </div>
          ) : null}
          {rating && rank !== null && model.metric === 'load' && (
            <Link href={`/community/prs?lift=${encodeURIComponent(model.name)}&kg=${rating.best.weightKg}&reps=${rating.best.reps}`} className="block mt-3 text-center text-xs font-bold text-accent">Post this lift to the PR wall, with a video to get it verified</Link>
          )}
          {sex && (bw || model.metric === 'reps') ? null : <p className="text-sm text-text-secondary mt-3">Add your sex and bodyweight to your <Link href="/profile" className="font-bold text-accent">profile</Link> to get rated.</p>}
        </Card>

        {video && (
          <details className="sr-demo">
            <summary>Watch the {model.name.toLowerCase()} demo</summary>
            <video src={video} muted loop playsInline autoPlay controls={false} aria-label={`${model.name} demonstration`} />
          </details>
        )}

        <section aria-labelledby="ladder-h">
          <h2 id="ladder-h" className="sr-h mb-1">Rank ladder</h2>
          {sex && bw && model.metric !== 'reps' && <p className="text-xs text-text-secondary mb-2">What each rank takes at your bodyweight ({show(bw)}).</p>}
          <Card className="p-2">
            <ol>
              {[...cfg.ranks].map((r, i) => ({ r, i })).reverse().map(({ r, i }) => (
                <li key={r.key} className={`flex items-center gap-3 px-2 py-2 rounded-xl ${rank === i ? 'sr-you' : ''}`}>
                  <RankBadge rank={i} size={52} />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-white">{r.name}{rank === i && <span className="ml-2 text-[10px] font-black text-accent uppercase">You</span>}</p>
                    <p className="text-xs text-text-secondary leading-snug">{r.desc}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-black text-white tabular-nums">{r.min}+</p>
                    {i > 0 && need(r.min) && <p className="text-xs text-text-secondary whitespace-nowrap">{need(r.min)}</p>}
                  </div>
                </li>
              ))}
            </ol>
          </Card>
          {!(sex && (bw || model.metric === 'reps')) && <p className="text-[11px] text-text-tertiary mt-2">Add your sex and bodyweight to your profile to see what each rank takes for you.</p>}
        </section>

        {hist.length > 0 && (
          <section aria-labelledby="hist-h">
            <h2 id="hist-h" className="sr-h mb-2">Your ratings over time</h2>
            <Card className="p-4">
              <svg viewBox={`-6 -6 ${Wd + 12} ${H + 12}`} className="w-full h-28" role="img" aria-label={`Rating history: ${hist.map((p) => p.score).join(', ')}`}>
                {hist.length > 1 && <polyline points={pts} fill="none" stroke="#F5A623" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />}
                {hist.map((p, i) => <circle key={i} cx={hist.length === 1 ? Wd / 2 : (i / (hist.length - 1)) * Wd} cy={H - (p.score / 1000) * H} r="3.5" fill="#F5A623" />)}
              </svg>
              <p className="text-xs text-text-secondary">Best {rating!.best.score} on {new Date(rating!.best.at).toLocaleDateString()} · {rating!.count} rated {rating!.count === 1 ? 'workout' : 'workouts'}</p>
            </Card>
          </section>
        )}

        <section aria-labelledby="calc-h">
          <h2 id="calc-h" className="sr-h mb-2">Rating calculator</h2>
          <Card className="p-4">
            <div className="flex gap-2">
              {model.metric !== 'reps' && (
                <label className="flex-1 text-xs text-text-secondary">{model.metric === 'system' ? `Added weight (${unit})` : `Weight (${unit})`}
                  <input inputMode="decimal" value={w} onChange={(e) => setW(e.target.value.replace(/[^0-9.]/g, ''))} placeholder={model.metric === 'system' ? '0' : '100'} className="mt-1 w-full rounded-xl bg-surface-elevated border border-white/10 px-3 py-2.5 text-base text-white" />
                </label>
              )}
              <label className="flex-1 text-xs text-text-secondary">Reps
                <input inputMode="numeric" value={reps} onChange={(e) => setReps(e.target.value.replace(/\D/g, ''))} className="mt-1 w-full rounded-xl bg-surface-elevated border border-white/10 px-3 py-2.5 text-base text-white" />
              </label>
            </div>
            <div className="mt-3 min-h-[3.5rem]" aria-live="polite">
              {calc?.ok ? (
                <div className="flex items-center gap-3">
                  <RankBadge rank={calc.rank} size={48} />
                  <p className="text-sm text-white"><b className="text-xl tabular-nums">{calc.score}</b> · {cfg.ranks[calc.rank].name}{calc.e1rmKg !== null && model.metric === 'load' ? ` · est. max ${show(calc.e1rmKg)}` : ''}</p>
                </div>
              ) : calc && (calc.reason === 'missing_sex' || calc.reason === 'missing_bodyweight') ? <p className="text-sm text-text-secondary">Add your sex and bodyweight to your profile to use the calculator.</p>
                : <p className="text-sm text-text-secondary">Enter a set to see what it would rate.</p>}
            </div>
            <p className="text-[11px] text-text-tertiary mt-1">An estimate. Only sets you log in a workout count toward your rank.</p>
          </Card>
        </section>

        <section aria-labelledby="lb-h">
          <h2 id="lb-h" className="sr-h mb-2">{model.name} leaderboard</h2>
          <Card className="p-4"><Leaderboard me={me} exercise={id} /></Card>
        </section>

        <section aria-labelledby="how-h">
          <h2 id="how-h" className="sr-h mb-2">How this is scored</h2>
          <Card className="p-4 text-sm text-text-secondary space-y-2 leading-relaxed">
            {model.metric === 'load' && <p>Your best working set is turned into an estimated one-rep max (weight × (1 + reps ÷ 30)). That is scaled for bodyweight, because strength does not rise in step with body size, and compared with the standard for your sex.</p>}
            {model.metric === 'system' && <p>The load is your bodyweight plus any added weight. The best working set is turned into an estimated one-rep max and compared with your own bodyweight, then with the standard for your sex.</p>}
            {model.metric === 'reps' && <p>Rated on the most reps in one set, against the standard for your sex.</p>}
            <p>Standard: <b className="text-white">{status}</b> (version {cfg.version}, {cfg.calibratedAt}). {samples < cfg.sample.experimental ? 'It was set by Warfare Fitness as a starting point and has not yet been calibrated from member data.' : `Based on ${samples.toLocaleString()} qualifying sets so far.`} Your past results keep the version they were rated with.</p>
          </Card>
        </section>
      </div>
    </div>
  );
}
