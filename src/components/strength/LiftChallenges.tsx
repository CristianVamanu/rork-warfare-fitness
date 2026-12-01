'use client';

import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { getChallenges, challengeAction, challengeBadgeSrc, type ChallengeView } from '@/lib/strength/client';
import { LogLift } from '@/components/strength/LogLift';
import { StrengthShare } from '@/components/strength/StrengthShare';

const TYPES = { improvement: ['Biggest improvement', 'points gained'], highest: ['Highest rating', 'rating'], rankups: ['Most rank-ups', 'rank-ups'], three_lift: ['Three-lift total (bench, squat, deadlift)', 'combined rating'] } as const;
/** Shares a link to the challenges page. Any member who opens it can join a public challenge. */
async function invite(title: string) {
  const url = `${window.location.origin}/community/challenges`, text = `Join me in the "${title}" challenge on Warfare Fitness.`;
  if (navigator.share) { try { await navigator.share({ text, url }); return; } catch (e) { if (e instanceof Error && e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(`${text} ${url}`); toast.success('Invite copied'); } catch { toast.error('Could not copy the invite'); }
}

const field = 'mt-1 w-full rounded-xl bg-surface-elevated border border-white/10 px-3 py-2.5 text-sm text-white';
const day = (t: number) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const iso = (t: number) => new Date(t - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

/**
 * Lift challenges: scored automatically from the lifts members log. Shown
 * inside Community → Challenges. The form that creates one is staff work,
 * so it only appears with `admin` (Admin → Challenges), not in the middle
 * of the members' page.
 */
export function LiftChallenges({ admin = false }: { admin?: boolean }) {
  const [data, setData] = useState<Awaited<ReturnType<typeof getChallenges>> | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [form, setForm] = useState({ title: '', type: 'improvement' as keyof typeof TYPES, exerciseId: 'bench', start: iso(Date.now()), end: iso(Date.now() + 30 * 86400000), team: false });

  const load = useCallback(() => getChallenges().then(setData).catch((e) => setError((e as Error).message)), []);
  useEffect(() => { void load(); }, [load]);

  const act = async (key: string, body: Record<string, unknown>, done: string) => {
    setBusy(key);
    try { await challengeAction(body); toast.success(done); await load(); return true; }
    catch (e) { toast.error((e as Error).message); return false; }
    finally { setBusy(''); }
  };
  const liftName = (c: ChallengeView) => data?.lifts.find((l) => l.id === c.exerciseId)?.name;

  // Members see this only once there is a lift challenge to show. While it is
  // still loading, or when there is none, it takes no room: it used to hold a
  // heading, an empty box and the rules above everything else on the page and
  // then vanish, shoving the challenge packs down and back up.
  if (!admin && (!data || data.challenges.length === 0)) return null;
  return (
    <section aria-labelledby="lift-ch-h" className="space-y-3">
      <div>
        <h2 id="lift-ch-h" className="sr-h">Lift challenges</h2>
        <p className="text-xs text-text-secondary mt-1">Scored automatically from the lifts you log. No video needed.</p>
      </div>
        {error && <p className="text-sm text-danger">{error}</p>}
        {!data && !error && <div className="h-40 rounded-2xl bg-surface-elevated animate-pulse" />}
        {data && data.challenges.length === 0 && <Card className="p-5 text-sm text-text-secondary">No lift challenges running right now.</Card>}
        {data?.challenges.map((c) => (
          <Card key={c.id} className="p-4">
            <div className="flex items-start gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={challengeBadgeSrc(1, true)} alt="" className="w-14 h-14" />
              <div className="flex-1 min-w-0">
                <p className="text-[10px] font-black uppercase tracking-[0.18em] text-accent">{c.state === 'live' ? 'Live' : c.state === 'upcoming' ? 'Starts soon' : 'Finished'}{c.teamOf ? ' · Team only' : ''}</p>
                <p className="text-base font-black text-white">{c.title}</p>
                <p className="text-xs text-text-secondary">{TYPES[c.type][0]}{liftName(c) ? `: ${liftName(c)}` : ''} · {day(c.startAt)} to {day(c.endAt)} · {c.entrants} joined</p>
              </div>
            </div>
            {c.me && (() => {
              const lift = liftName(c)?.toLowerCase();
              const best = c.exerciseId ? c.me.best[c.exerciseId] : undefined;
              const three = ['bench', 'squat', 'deadlift'];
              const missing = three.filter((k) => !c.me!.best[k]).map((k) => data.lifts.find((l) => l.id === k)?.name.toLowerCase());
              const how = c.type === 'improvement'
                ? (best === undefined ? `Log a ${lift} set to set your starting rating. Every point you add after that is your score.` : `You started at ${c.me.baseline ?? best}. Your best in this challenge is ${best}. Log a stronger ${lift} set to score.`)
                : c.type === 'highest' ? (best === undefined ? `Log a ${lift} set. Your best rating in the challenge is your score.` : `Your best ${lift} rating so far is your score. Log a stronger set to raise it.`)
                : c.type === 'rankups' ? 'Every new rank you reach in any ranked lift during the challenge scores one.'
                : (missing.length ? `Log all three lifts to get a total. Still needed: ${missing.join(', ')}.` : 'Your total is your best bench, squat and deadlift ratings added together. Log a stronger set to raise it.');
              const lifts = c.type === 'rankups' ? data.models : c.type === 'three_lift' ? data.models.filter((m) => three.includes(m.id)) : data.models.filter((m) => m.id === c.exerciseId);
              return (
                <div className="mt-3 rounded-xl border border-accent/30 bg-accent/5 p-3">
                  <p className="text-sm text-white">Your score: <b className="text-lg tabular-nums">{c.me.value}</b> {TYPES[c.type][1]}</p>
                  <p className="text-xs text-text-secondary mt-1">{c.state === 'upcoming' ? `Starts ${day(c.startAt)}. Lifts you log from then on count.` : c.state === 'ended' ? 'This challenge has finished.' : how}</p>
                  {c.me.review && <p className="text-xs text-accent mt-1">One of your lifts is being checked, so you are hidden from the standings for now.</p>}
                  {c.state === 'live' && lifts.length > 0 && (
                    <div className="mt-3 sr-actions grid grid-cols-1">
                      <LogLift lifts={lifts} fixed={lifts.length === 1 ? lifts[0].id : undefined} label={lifts.length === 1 ? `Log ${lifts[0].name.toLowerCase()} now` : 'Log a lift now'} onLogged={() => { void load(); }} />
                    </div>
                  )}
                  {best !== undefined && c.exerciseId && (() => {
                    let rank = 0; data.ranks.forEach((r, k) => { if (best >= r.min) rank = k; });
                    return (
                      <div className="mt-2 sr-actions grid grid-cols-1">
                        <StrengthShare label="Share my challenge result" data={{ lift: liftName(c) ?? '', score: best, rank, rankName: data.ranks[rank].name, rankColor: data.ranks[rank].color, est: null, bodyweight: null, date: new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }), name: data.me.name, photo: data.me.photo, challenge: { title: c.title, score: `${c.me!.value} ${TYPES[c.type][1]} in this challenge` }, set: (() => { const st = c.me!.set; const m = data.models.find((x) => x.id === c.exerciseId); if (!st || !m || !(st.reps > 0)) return null; return m.metric === 'reps' ? `${st.reps} reps in one set` : m.metric === 'system' ? `${st.weightKg > 0 ? `Bodyweight + ${Math.round(st.weightKg)} kg` : 'Bodyweight'} x ${st.reps}` : `${Math.round(st.weightKg)} kg x ${st.reps}`; })() }} />
                      </div>
                    );
                  })()}
                  {c.state === 'live' && <p className="text-[11px] text-text-tertiary mt-2">There is nothing to submit. Any working set you log counts automatically, here or in a workout.</p>}
                </div>
              );
            })()}
            {c.top.length > 0 && (
              <ol className="mt-3 divide-y divide-white/5">
                {c.top.map((e) => (
                  <li key={e.uid} className={`flex items-center gap-3 py-2 ${e.me ? 'bg-accent/10 -mx-2 px-2 rounded-xl' : ''}`}>
                    {e.place <= 3
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <img src={challengeBadgeSrc(e.place, true)} alt={`Place ${e.place}`} className="w-7 h-7" />
                      : <span className="w-7 text-center text-sm font-black text-text-secondary">{e.place}</span>}
                    <span className="flex-1 min-w-0 text-sm font-semibold text-white truncate">{e.me ? 'You' : e.name}</span>
                    <span className="text-sm font-black text-white tabular-nums">{e.value}</span>
                  </li>
                ))}
              </ol>
            )}
            {c.top.length === 0 && c.state !== 'upcoming' && <p className="text-xs text-text-secondary mt-3">Nobody is on the board yet.</p>}
            <div className="flex flex-wrap gap-2 mt-3">
              {c.state !== 'ended' && !c.me && <Button loading={busy === c.id + 'j'} onClick={() => act(c.id + 'j', { action: 'join', id: c.id }, 'You are in')}>Join</Button>}
              {c.state !== 'ended' && c.me && <Button size="sm" variant="ghost" loading={busy === c.id + 'l'} onClick={() => act(c.id + 'l', { action: 'leave', id: c.id }, 'You left the challenge')}>Leave</Button>}
              {c.state !== 'ended' && !c.teamOf && <Button size="sm" variant="ghost" onClick={() => { void invite(c.title); }}>Invite</Button>}
              {c.canDelete && <Button size="sm" variant="ghost" loading={busy === c.id + 'd'} onClick={() => { if (window.confirm(`Delete "${c.title}" and its standings?`)) void act(c.id + 'd', { action: 'delete', id: c.id }, 'Deleted'); }}>Delete</Button>}
            </div>
          </Card>
        ))}

        <Card className="p-4 text-xs text-text-secondary leading-relaxed">
          <p className="text-sm font-bold text-white mb-1">Rules</p>
          Only workouts you log after joining, and before the end date, count. Scores are strength ratings, already adjusted for sex and bodyweight. Improvement is measured from your rating when you joined. A lift far above the top standard, or a very large jump, is checked by an admin before it counts. The top three earn a challenge medal.
        </Card>

        {admin && data?.canCreate && (
          <Card className="p-4">
            <p className="text-sm font-bold text-white">Create a lift challenge</p>
            <label className="block text-xs text-text-secondary mt-3">Title<input className={field} value={form.title} maxLength={60} placeholder="December bench press challenge" onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
            <label className="block text-xs text-text-secondary mt-3">Type
              <select className={field} value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as keyof typeof TYPES })}>{Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}</select>
            </label>
            {(form.type === 'improvement' || form.type === 'highest') && (
              <label className="block text-xs text-text-secondary mt-3">Lift
                <select className={field} value={form.exerciseId} onChange={(e) => setForm({ ...form, exerciseId: e.target.value })}>{data.lifts.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
              </label>
            )}
            <div className="grid grid-cols-2 gap-3 mt-3">
              <label className="min-w-0 text-xs text-text-secondary">Starts<input type="date" className={`${field} block min-w-0 appearance-none`} value={form.start} onChange={(e) => setForm({ ...form, start: e.target.value })} /></label>
              <label className="min-w-0 text-xs text-text-secondary">Ends<input type="date" className={`${field} block min-w-0 appearance-none`} value={form.end} onChange={(e) => setForm({ ...form, end: e.target.value })} /></label>
            </div>
            {data.canCreate === 'any'
              ? <label className="flex items-center gap-2 text-sm text-white mt-3"><input type="checkbox" checked={form.team} onChange={(e) => setForm({ ...form, team: e.target.checked })} className="w-4 h-4 accent-accent" /> Private: only my own clients</label>
              : <p className="text-xs text-text-secondary mt-3">Only your own clients can see and join this challenge.</p>}
            <Button className="mt-3" loading={busy === 'create'} disabled={form.title.trim().length < 3} onClick={async () => {
              const ok = await act('create', { action: 'create', title: form.title, type: form.type, exerciseId: form.exerciseId, startAt: new Date(`${form.start}T00:00:00`).getTime(), endAt: new Date(`${form.end}T23:59:59`).getTime(), team: form.team }, 'Challenge created');
              if (ok) setForm({ ...form, title: '' });
            }}>Create challenge</Button>
          </Card>
        )}
    </section>
  );
}
