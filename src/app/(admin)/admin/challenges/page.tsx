'use client';
export const dynamic = 'force-dynamic';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronLeft, Plus, Edit2, Trash2, ShieldCheck, XCircle, RotateCcw, Users, CheckCircle2, ExternalLink, Clock, Home } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '@/contexts/AuthContext';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Avatar } from '@/components/ui/Avatar';
import { Skeleton } from '@/components/ui/Skeleton';
import { Modal } from '@/components/ui/Modal';
import { MediaPicker } from '@/components/community/MediaPicker';
import { FeedCarousel } from '@/components/community/FeedCarousel';
import { RESULT_TYPES, DIFFICULTY, bucket, toDate } from '@/components/community/challengeFormat';
import {
  getChallenges, createChallenge, updateChallenge, deleteChallenge,
  subscribeEntries, reviewChallengeEntry, reopenEntry, announceChallenge, ensurePosters, type ChallengeInput, countPendingReviews } from '@/lib/challenges';
import { DEFAULT_CHALLENGE_XP } from '@/types';
import { Timestamp, collection, getDocs, doc, updateDoc, arrayUnion, arrayRemove, serverTimestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { Challenge, ChallengeEntry, ChallengeDifficulty, ChallengeResultType, ChallengeStatus, PostMedia, ChallengeKind, ChallengeTask, PackColor, DailyTaskUnit, Channel } from '@/types';
import { PrintedPack } from '@/components/challenges/PrintedPack';
import { packPrint, PACK_COLOR_IDS, PACK_COLORS } from '@/lib/challengePack';
import { MAX_TASKS, MAX_DAYS } from '@/lib/challengeDaily';
import { getChannels } from '@/lib/firestore';
import { CHALLENGE_PRESETS } from '@/lib/challengePresets';
import { LiftChallenges } from '@/components/strength/LiftChallenges';

const CAROUSEL_MAX = 10;

type Form = {
  title: string; brief: string; rules: string; category: string;
  difficulty: ChallengeDifficulty; media: PostMedia[];
  loadoutMen: string; loadoutWomen: string;
  resultType: ChallengeResultType; resultLabel: string;
  status: ChallengeStatus; startsAt: string; endsAt: string;
  xpReward: string;
  kind: ChallengeKind;
  packColor: PackColor | ''; packBig: string; packMid: string; packSmall: string;
  requireReview: boolean; postChannelId: string;
  days: string; restPasses: string; taskMode: 'all' | 'pick' | 'rotate'; levels: boolean;
  tasks: TaskForm[];
};
type TaskForm = { id: string; title: string; color: PackColor; unit: DailyTaskUnit; startMin: string; startMax: string; endMin: string; endMax: string };
const newTask = (i: number): TaskForm => ({ id: Math.random().toString(36).slice(2, 9), title: '', color: PACK_COLOR_IDS[i % PACK_COLOR_IDS.length], unit: 'check', startMin: '', startMax: '', endMin: '', endMax: '' });
const numOrU = (v: string) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n > 0 ? n : undefined; };
const EMPTY: Form = {
  title: '', brief: '', rules: '', category: '', difficulty: 'hard', media: [],
  loadoutMen: '', loadoutWomen: '', resultType: 'time', resultLabel: '',
  status: 'draft', startsAt: '', endsAt: '', xpReward: String(DEFAULT_CHALLENGE_XP),
  kind: 'single', packColor: '', packBig: '', packMid: '', packSmall: '',
  requireReview: false, postChannelId: '', days: '30', restPasses: '0', taskMode: 'all', levels: true, tasks: [],
};

function toInput(d: unknown): string {
  const dt = toDate(d);
  return dt ? new Date(dt.getTime() - dt.getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '';
}
function fromInput(s: string): Timestamp | undefined {
  return s ? Timestamp.fromDate(new Date(s)) : undefined;
}

export default function AdminChallengesPage() {
  const router = useRouter();
  const { user } = useAuth();
  const [list, setList] = useState<Challenge[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Challenge | null | 'new'>(null);
  const [reviewing, setReviewing] = useState<Challenge | null>(null);
  const [pendingMap, setPendingMap] = useState<Record<string, number>>({});

  const load = () => getChallenges({ includeDrafts: true })
    .then(async (cs) => {
      setList(cs);
      const counts = await Promise.all(cs.map((c) => countPendingReviews(c.id).catch(() => 0)));
      setPendingMap(Object.fromEntries(cs.map((c, i) => [c.id, counts[i]])));
    })
    .catch(() => toast.error('Failed to load challenges')).finally(() => setLoading(false));
  useEffect(() => { load(); }, []);

  // The seven starter challenges, as drafts. Ones already here (by title) are skipped.
  const [seeding, setSeeding] = useState(false);
  const addStarters = async () => {
    if (!user) return;
    const have = new Set(list.map((c) => c.title.trim().toLowerCase()));
    const todo = CHALLENGE_PRESETS.filter((p) => !have.has(p.title.toLowerCase()));
    if (todo.length === 0) { toast('All seven are already here'); return; }
    if (!confirm(`Add ${todo.length} starter challenge${todo.length === 1 ? '' : 's'} as drafts? Members see nothing until you set each one live.`)) return;
    setSeeding(true);
    try {
      for (const p of todo) await createChallenge(p, user.uid);
      toast.success(`${todo.length} added as drafts`);
      load();
    } catch (err) { console.error(err); toast.error('Could not add them'); }
    finally { setSeeding(false); }
  };

  const remove = async (c: Challenge) => {
    if (!confirm(`Delete "${c.title}"? Entries and posts are lost. Closing it keeps the board.`)) return;
    try { await deleteChallenge(c.id); toast.success('Deleted'); load(); } catch { toast.error('Failed to delete'); }
  };
  // One home banner at a time: featuring a challenge clears the flag on
  // every other one.
  const setFeatured = async (c: Challenge, on: boolean) => {
    try {
      if (on) await Promise.all(list.filter((x) => x.id !== c.id && x.featuredOnHome).map((x) => updateChallenge(x.id, { featuredOnHome: false })));
      await updateChallenge(c.id, { featuredOnHome: on });
      toast.success(on ? (c.status === 'live' ? 'On the home screen now' : 'Will show on the home screen once it is live') : 'Removed from the home screen');
      load();
    } catch { toast.error('Failed to update'); }
  };
  const setStatus = async (c: Challenge, status: ChallengeStatus) => {
    try {
      await updateChallenge(c.id, { status });
      if (status === 'live') {
        // Everyone's phone, once. announcedAt on the server makes a second
        // Set live silent.
        const r = await announceChallenge(c.id).catch(() => null);
        toast.success(r?.alreadyAnnounced ? 'Live again — already announced, no second push' : `Live — pushed to ${r?.sent ?? 0} device${r?.sent === 1 ? '' : 's'}`);
      } else {
        toast.success(status === 'closed' ? 'Closed' : 'Back to draft');
      }
      load();
    } catch { toast.error('Failed to update'); }
  };

  return (
    <div className="min-h-screen bg-background pb-24">
      <div className="px-4 py-4 max-w-2xl mx-auto">
        <button onClick={() => router.back()} className="flex items-center gap-1.5 text-sm text-text-secondary mb-4"><ChevronLeft className="w-4 h-4" /> Back</button>
        <div className="flex items-start justify-between gap-3 mb-1">
          <h1 className="text-xl font-black text-white">Challenges</h1>
          <Button size="sm" onClick={() => setEditing('new')}><Plus className="w-4 h-4" /> New challenge</Button>
        </div>
        <p className="text-sm text-text-secondary mb-3">Draft it, set it live, and results come in. Switch review on for a challenge if you want to check each result yourself.</p>
        <Button size="sm" variant="secondary" onClick={addStarters} loading={seeding} className="mb-4"><Plus className="w-4 h-4" /> Add the 7 starter challenges</Button>

        {loading ? (
          <div className="space-y-3">{[1, 2].map((i) => <Skeleton key={i} className="h-24 rounded-2xl" />)}</div>
        ) : list.length === 0 ? (
          <Card className="p-10 text-center"><p className="text-white font-bold">No challenges yet</p><p className="text-text-secondary text-sm mt-1">Create the first one.</p></Card>
        ) : (
          <div className="space-y-3">
            {list.map((c) => {
              const state = bucket(c);
              const pending = pendingMap[c.id] ?? 0;
              return (
                <Card key={c.id} className="p-4 card-float">
                  <div className="flex items-start gap-3">
                    {c.media?.[0] ? (
                      c.media[0].type === 'video'
                        ? <video src={c.media[0].url} poster={c.media[0].posterURL} muted playsInline preload="metadata" className="w-16 h-20 rounded-xl object-cover bg-black flex-shrink-0" />
                        // eslint-disable-next-line @next/next/no-img-element
                        : <img src={c.media[0].url} alt="" className="w-16 h-20 rounded-xl object-cover flex-shrink-0" />
                    ) : <PrintedPack print={packPrint(c)} w={64} sheen={false} className="flex-shrink-0" />}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-bold text-white">{c.title}</p>
                        <span className={`text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded ${c.status === 'live' ? 'bg-accent text-black' : c.status === 'closed' ? 'bg-white/10 text-text-secondary' : 'bg-amber-400/20 text-amber-300'}`}>{c.status}</span>
                        {state !== c.status && state !== 'draft' && <span className="text-[10px] text-text-tertiary">({state})</span>}
                        {c.featuredOnHome && <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-accent-muted text-accent">On home</span>}
                      </div>
                      <p className="text-xs text-text-secondary mt-0.5 line-clamp-2">{c.brief}</p>
                      <div className="flex gap-3 text-xs text-text-tertiary mt-1.5 flex-wrap">
                        <span className="flex items-center gap-1"><Users className="w-3 h-3" /> {c.entryCount ?? 0}</span>
                        <span className="flex items-center gap-1"><CheckCircle2 className="w-3 h-3" /> {c.verifiedCount ?? 0} verified</span>
                        {pending > 0 && <span className="flex items-center gap-1 text-amber-300"><Clock className="w-3 h-3" /> {pending} to review</span>}
                        <span>{DIFFICULTY[c.difficulty]?.label}</span>
                        <span>{RESULT_TYPES.find((r) => r.id === c.resultType)?.label}</span>
                      </div>
                    </div>
                  </div>
                  <div className="flex gap-1.5 mt-3 flex-wrap">
                    <Button size="sm" variant="secondary" onClick={() => setReviewing(c)}><ShieldCheck className="w-3.5 h-3.5" /> Review{pending > 0 ? ` (${pending})` : ''}</Button>
                    <Button size="sm" variant="secondary" onClick={() => setEditing(c)}><Edit2 className="w-3.5 h-3.5" /> Edit</Button>
                    {c.status !== 'live' && <Button size="sm" onClick={() => setStatus(c, 'live')}>Set live</Button>}
                    {c.status === 'live' && <Button size="sm" variant="secondary" onClick={() => setStatus(c, 'closed')}>Close</Button>}
                    <Button size="sm" variant={c.featuredOnHome ? 'primary' : 'secondary'} onClick={() => setFeatured(c, !c.featuredOnHome)}>
                      <Home className="w-3.5 h-3.5" /> {c.featuredOnHome ? 'On home · remove' : 'Show on home'}
                    </Button>
                    <button onClick={() => router.push(`/community/challenges/${c.id}`)} className="p-2 rounded-lg text-text-tertiary hover:text-white hover:bg-white/5" title="Open as a member"><ExternalLink className="w-4 h-4" /></button>
                    <button onClick={() => remove(c)} className="p-2 rounded-lg text-text-tertiary hover:text-danger hover:bg-danger/10 ml-auto" title="Delete"><Trash2 className="w-4 h-4" /></button>
                  </div>
                </Card>
              );
            })}
          </div>
        )}

        {/* Lift challenges are scored from logged lifts. Created here, not on the members' page. */}
        <div className="mt-8 pt-6 border-t border-white/10">
          <h2 className="text-lg font-black text-white mb-1">Lift challenges</h2>
          <p className="text-sm text-text-secondary mb-3">Scored automatically from the lifts members log. Create and delete them here.</p>
          <LiftChallenges admin />
        </div>
      </div>

      {editing && user && (
        <Editor
          challenge={editing === 'new' ? null : editing}
          uid={user.uid}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); load(); }}
        />
      )}
      {reviewing && <Review challenge={reviewing} onClose={() => { setReviewing(null); load(); }} />}
    </div>
  );
}

function Editor({ challenge, uid, onClose, onSaved }: { challenge: Challenge | null; uid: string; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState<Form>(() => challenge ? {
    title: challenge.title, brief: challenge.brief, rules: challenge.rules ?? '', category: challenge.category ?? '',
    difficulty: challenge.difficulty, media: challenge.media ?? [],
    loadoutMen: challenge.loadoutMen ?? '', loadoutWomen: challenge.loadoutWomen ?? '',
    resultType: challenge.resultType, resultLabel: challenge.resultLabel ?? '',
    status: challenge.status, startsAt: toInput(challenge.startsAt), endsAt: toInput(challenge.endsAt),
    xpReward: String(challenge.xpReward ?? DEFAULT_CHALLENGE_XP),
    kind: challenge.kind ?? 'single',
    packColor: challenge.pack?.color ?? '', packBig: challenge.pack?.big ?? '', packMid: challenge.pack?.mid ?? '', packSmall: challenge.pack?.small ?? '',
    requireReview: challenge.requireReview === true, postChannelId: challenge.postChannelId ?? '',
    days: String(challenge.days ?? 30), restPasses: String(challenge.restPasses ?? 0), taskMode: challenge.taskMode ?? 'all', levels: challenge.levels === true,
    tasks: (challenge.tasks ?? []).map((t) => ({ id: t.id, title: t.title, color: t.color, unit: t.unit, startMin: String(t.startMin ?? ''), startMax: String(t.startMax ?? ''), endMin: String(t.endMin ?? ''), endMax: String(t.endMax ?? '') })),
  } : EMPTY);
  const [channels, setChannels] = useState<Channel[]>([]);
  useEffect(() => { getChannels().then(setChannels).catch(() => {}); }, []);
  const setTask = (i: number, patch: Partial<TaskForm>) => setF((p) => ({ ...p, tasks: p.tasks.map((t, k) => (k === i ? { ...t, ...patch } : t)) }));
  const daily = f.kind === 'daily';
  const tasksOk = !daily || (f.tasks.length > 0 && f.tasks.every((t) => t.title.trim() && (t.unit === 'check' || numOrU(t.startMin))));
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((p) => ({ ...p, [k]: v }));
  const ok = f.title.trim().length > 0 && f.brief.trim().length > 0 && tasksOk;

  const save = async () => {
    if (!ok) return;
    setSaving(true);
    try {
      // Clips saved without a still open on a black frame on iPhone. The
      // picker grabs one in the background, but an admin who uploads six
      // slides and taps Create straight away beats it — so wait here.
      const media = await ensurePosters(f.media);
      const xp = Math.max(0, Math.min(5000, Math.round(Number(f.xpReward)) || 0));
      const input: ChallengeInput = {
        title: f.title.trim(), brief: f.brief.trim(),
        rules: f.rules.trim() || undefined, category: f.category.trim() || undefined,
        difficulty: f.difficulty, media, xpReward: xp,
        loadoutMen: f.loadoutMen.trim() || undefined, loadoutWomen: f.loadoutWomen.trim() || undefined,
        resultType: f.resultType, resultLabel: f.resultLabel.trim() || undefined,
        status: f.status, startsAt: fromInput(f.startsAt), endsAt: fromInput(f.endsAt),
        kind: f.kind,
        pack: {
          ...(f.packColor ? { color: f.packColor } : {}),
          ...(f.packBig.trim() ? { big: f.packBig.trim() } : {}),
          ...(f.packMid.trim() ? { mid: f.packMid.trim() } : {}),
          ...(f.packSmall.trim() ? { small: f.packSmall.trim() } : {}),
        },
        requireReview: f.requireReview,
        postChannelId: f.postChannelId || undefined,
        ...(daily ? {
          days: Math.min(MAX_DAYS, Math.max(1, Math.round(Number(f.days)) || 30)),
          restPasses: Math.max(0, Math.round(Number(f.restPasses)) || 0),
          taskMode: f.taskMode,
          levels: f.levels,
          tasks: f.tasks.slice(0, MAX_TASKS).map((t): ChallengeTask => {
            const sMin = numOrU(t.startMin), sMax = numOrU(t.startMax), eMin = numOrU(t.endMin), eMax = numOrU(t.endMax);
            return {
              id: t.id, title: t.title.trim().slice(0, 40), color: t.color, unit: t.unit,
              ...(t.unit !== 'check' && sMin ? { startMin: sMin, ...(sMax ? { startMax: Math.max(sMin, sMax) } : {}), ...(eMin ? { endMin: eMin } : {}), ...(eMax ? { endMax: Math.max(eMin ?? 0, eMax) } : {}) } : {}),
            };
          }),
        } : {}),
      };
      let id = challenge?.id;
      if (challenge) await updateChallenge(challenge.id, input);
      else id = await createChallenge(input, uid);
      // Created straight into live: the push goes out now, same as Set live.
      if (!challenge && f.status === 'live' && id) await announceChallenge(id).catch(() => null);
      toast.success(challenge ? 'Saved' : f.status === 'live' ? 'Created and live — everyone pushed' : 'Created as a draft');
      onSaved();
    } catch (err) {
      console.error('[admin/challenges] save failed', err);
      toast.error('Failed to save');
    } finally {
      setSaving(false);
    }
  };

  const inputCls = 'w-full bg-surface border border-white/10 rounded-xl px-3 py-2.5 text-sm text-white placeholder:text-text-tertiary focus:outline-none focus:border-accent/50';
  const label = 'text-xs text-text-secondary mb-1.5 block';

  return (
    <Modal open onClose={onClose} title={challenge ? 'Edit challenge' : 'New challenge'}
      footer={<div className="flex gap-2"><Button variant="secondary" fullWidth onClick={onClose}>Cancel</Button><Button fullWidth onClick={save} loading={saving} disabled={!ok}>{challenge ? 'Save' : 'Create'}</Button></div>}>
      <div className="space-y-4">
        <div>
          <label className={label}>Carousel (up to {CAROUSEL_MAX}) — first frame is the cover</label>
          <MediaPicker value={f.media} onChange={(m) => set('media', m)} max={CAROUSEL_MAX} label="Add the slides" />
          {f.media.length > 1 && <div className="mt-2"><FeedCarousel items={f.media} compact className="!mt-0" /></div>}
        </div>
        <div className="grid grid-cols-3 gap-2">
          <div className="col-span-2"><label className={label}>Title</label><input value={f.title} onChange={(e) => set('title', e.target.value)} placeholder="The 20 Ladder" className={inputCls} /></div>
          <div><label className={label}>Category</label><input value={f.category} onChange={(e) => set('category', e.target.value)} placeholder="Legs" className={inputCls} /></div>
        </div>
        <div><label className={label}>Brief — the hook, one or two lines</label><textarea value={f.brief} onChange={(e) => set('brief', e.target.value)} rows={2} placeholder="Climb from 1 rep to 20. Squats and lunges, back to back." className={`${inputCls} resize-none`} /></div>
        <div><label className={label}>Rules — the full thing</label><textarea value={f.rules} onChange={(e) => set('rules', e.target.value)} rows={5} placeholder={'1 squat + 1 lunge each leg, then 2 + 2… to 20.\nStuck? Rack it, breathe, finish the rung.'} className={`${inputCls} resize-none`} /></div>
        <div className="grid grid-cols-2 gap-2">
          <div><label className={label}>Loadout · Men</label><textarea value={f.loadoutMen} onChange={(e) => set('loadoutMen', e.target.value)} rows={2} placeholder={'60 kg bar\n15–20 kg dumbbells'} className={`${inputCls} resize-none`} /></div>
          <div><label className={label}>Loadout · Women</label><textarea value={f.loadoutWomen} onChange={(e) => set('loadoutWomen', e.target.value)} rows={2} placeholder={'35 kg bar\n8–10 kg dumbbells'} className={`${inputCls} resize-none`} /></div>
        </div>
        <div>
          <label className={label}>Type</label>
          <div className="flex gap-2">
            {([['single', 'One-off test'], ['daily', 'Daily (30, 75, 90 days ...)']] as const).map(([k, t]) => (
              <button key={k} type="button" onClick={() => setF((p) => ({ ...p, kind: k, tasks: k === 'daily' && p.tasks.length === 0 ? [newTask(0)] : p.tasks }))} className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${f.kind === k ? 'bg-accent text-black' : 'bg-surface-elevated text-text-secondary'}`}>{t}</button>
            ))}
          </div>
          <p className="text-[11px] text-text-tertiary mt-1.5">{daily ? 'Runs for a number of days from the day each member starts. They open packs every day.' : 'Done once. The member sends a result.'}</p>
        </div>

        <div className="rounded-2xl border border-white/10 p-3">
          <label className={label}>The pack</label>
          <div className="flex gap-4">
            <PrintedPack print={packPrint({ id: challenge?.id ?? f.title, title: f.title || 'Challenge', brief: f.brief, category: f.category, kind: f.kind, days: Number(f.days) || 30, pack: { color: f.packColor || undefined, big: f.packBig, mid: f.packMid, small: f.packSmall } })} w={104} sheen={false} className="flex-shrink-0" />
            <div className="flex-1 min-w-0 space-y-2">
              <div className="flex gap-1.5 flex-wrap">
                <button type="button" onClick={() => set('packColor', '')} className={`h-7 px-2 rounded-lg text-[11px] font-bold ${f.packColor === '' ? 'bg-accent text-black' : 'bg-surface-elevated text-text-secondary'}`}>Auto</button>
                {PACK_COLOR_IDS.map((c) => (
                  <button key={c} type="button" onClick={() => set('packColor', c)} aria-label={c} title={c} className={`w-7 h-7 rounded-lg border-2 ${f.packColor === c ? 'border-white' : 'border-transparent'}`} style={{ background: PACK_COLORS[c][1] }} />
                ))}
              </div>
              <input value={f.packBig} onChange={(e) => set('packBig', e.target.value)} maxLength={18} placeholder="Label starts, e.g. 100 (empty = auto)" className={inputCls} />
              <input value={f.packMid} onChange={(e) => set('packMid', e.target.value)} maxLength={24} placeholder="…and continues, e.g. push-ups a day" className={inputCls} />
              <input value={f.packSmall} onChange={(e) => set('packSmall', e.target.value)} maxLength={32} placeholder="Second line (empty = Challenge pack)" className={inputCls} />
            </div>
          </div>
        </div>

        {daily && (
          <div className="rounded-2xl border border-white/10 p-3 space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <div><label className={label}>Length in days</label><input type="number" min={1} max={MAX_DAYS} value={f.days} onChange={(e) => set('days', e.target.value)} className={inputCls} /></div>
              <div><label className={label}>Rest passes (missed days forgiven)</label><input type="number" min={0} max={60} value={f.restPasses} onChange={(e) => set('restPasses', e.target.value)} className={inputCls} /></div>
            </div>
            <p className="text-[11px] text-text-tertiary -mt-1">With 0 passes, one missed day sends the member back to day 1 (75 Hard rules).</p>
            <div>
              <label className={label}>Each day the member does</label>
              <div className="flex gap-2 flex-wrap">
                {([['rotate', 'One pack, a different one each day'], ['pick', 'Any one pack'], ['all', 'Every pack']] as const).map(([k, t]) => (
                  <button key={k} type="button" onClick={() => set('taskMode', k)} className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${f.taskMode === k ? 'bg-accent text-black' : 'bg-surface-elevated text-text-secondary'}`}>{t}</button>
                ))}
              </div>
            </div>
            <button type="button" role="switch" aria-checked={f.levels} onClick={() => set('levels', !f.levels)} className="w-full flex items-center gap-3 text-left">
              <span className="flex-1">
                <span className="block text-sm font-bold text-white">Offer levels</span>
                <span className="block text-[11px] text-text-tertiary">Members choose beginner, intermediate or advanced when they start. The numbers you set are advanced; intermediate is about half, beginner about a quarter. Tick-box packs are not affected.</span>
              </span>
              <span className={`relative w-11 h-6 rounded-full transition-colors flex-shrink-0 ${f.levels ? 'bg-accent' : 'bg-white/15'}`}><span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white transition-all ${f.levels ? 'left-[22px]' : 'left-0.5'}`} /></span>
            </button>
            <div className="space-y-2.5">
              <label className={label}>Packs (up to {MAX_TASKS})</label>
              {f.tasks.map((t, i) => (
                <div key={t.id} className="rounded-xl bg-surface-elevated p-2.5 space-y-2">
                  <div className="flex gap-2 items-center">
                    <input value={t.title} onChange={(e) => setTask(i, { title: e.target.value })} maxLength={40} placeholder={i === 0 ? 'Push-ups' : 'Read 10 pages'} className={inputCls} />
                    <button type="button" onClick={() => setF((p) => ({ ...p, tasks: p.tasks.filter((_, k) => k !== i) }))} className="p-2 text-text-tertiary hover:text-danger" aria-label="Remove pack"><Trash2 className="w-4 h-4" /></button>
                  </div>
                  <div className="flex gap-1.5 flex-wrap items-center">
                    {PACK_COLOR_IDS.map((c) => (
                      <button key={c} type="button" onClick={() => setTask(i, { color: c })} aria-label={c} title={c} className={`w-6 h-6 rounded-md border-2 ${t.color === c ? 'border-white' : 'border-transparent'}`} style={{ background: PACK_COLORS[c][1] }} />
                    ))}
                    <span className="w-2" />
                    {([['check', 'Just tick'], ['reps', 'Reps'], ['seconds', 'Seconds'], ['minutes', 'Minutes']] as const).map(([u, t2]) => (
                      <button key={u} type="button" onClick={() => setTask(i, { unit: u })} className={`px-2 py-1 rounded-md text-[11px] font-medium ${t.unit === u ? 'bg-accent text-black' : 'bg-surface text-text-secondary'}`}>{t2}</button>
                    ))}
                  </div>
                  {t.unit !== 'check' && (
                    <div className="grid grid-cols-4 gap-1.5">
                      {([['startMin', 'Day 1 from'], ['startMax', 'Day 1 to'], ['endMin', 'Last day from'], ['endMax', 'Last day to']] as const).map(([k, ph]) => (
                        <div key={k}><label className="text-[10px] text-text-tertiary block mb-0.5">{ph}</label><input type="number" min={1} value={t[k]} onChange={(e) => setTask(i, { [k]: e.target.value })} className={`${inputCls} !px-2 !py-1.5`} /></div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
              {f.tasks.length < MAX_TASKS && <Button size="sm" variant="secondary" onClick={() => setF((p) => ({ ...p, tasks: [...p.tasks, newTask(p.tasks.length)] }))}><Plus className="w-4 h-4" /> Add a pack</Button>}
              <p className="text-[11px] text-text-tertiary">A pack with numbers deals a target inside the day&apos;s range, climbing from the day 1 range to the last-day range. Leave &quot;to&quot; empty for a fixed number.</p>
            </div>
          </div>
        )}

        <div className="rounded-2xl border border-white/10 p-3 space-y-3">
          {!daily && (
            <button type="button" role="switch" aria-checked={f.requireReview} onClick={() => set('requireReview', !f.requireReview)} className="w-full flex items-center gap-3 text-left">
              <span className="flex-1">
                <span className="block text-sm font-bold text-white">Check results before they count</span>
                <span className="block text-[11px] text-text-tertiary">Off: a result counts, pays XP and joins the board at once. On: proof is required and you verify each one.</span>
              </span>
              <span className={`relative w-11 h-6 rounded-full transition-colors flex-shrink-0 ${f.requireReview ? 'bg-accent' : 'bg-white/15'}`}><span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white transition-all ${f.requireReview ? 'left-[22px]' : 'left-0.5'}`} /></span>
            </button>
          )}
          <div>
            <label className={label}>Results are posted to this channel</label>
            <select value={f.postChannelId} onChange={(e) => set('postChannelId', e.target.value)} className={inputCls}>
              <option value="">Auto: the channel with &quot;challenge&quot; in its name</option>
              {channels.map((c) => <option key={c.id} value={c.id}>{c.emoji ? `${c.emoji} ` : ''}{c.name}</option>)}
            </select>
          </div>
        </div>
        <div>
          <label className={label}>Difficulty</label>
          <div className="flex gap-2">
            {(Object.keys(DIFFICULTY) as ChallengeDifficulty[]).map((d) => (
              <button key={d} type="button" onClick={() => set('difficulty', d)} className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${f.difficulty === d ? 'bg-accent text-black' : 'bg-surface-elevated text-text-secondary'}`}>{DIFFICULTY[d].label}</button>
            ))}
          </div>
        </div>
        <div className={daily ? 'hidden' : ''}>
          <label className={label}>Result type</label>
          <div className="flex gap-2 flex-wrap">
            {RESULT_TYPES.map((r) => (
              <button key={r.id} type="button" onClick={() => set('resultType', r.id)} className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${f.resultType === r.id ? 'bg-accent text-black' : 'bg-surface-elevated text-text-secondary'}`}>{r.label}</button>
            ))}
          </div>
          <input value={f.resultLabel} onChange={(e) => set('resultLabel', e.target.value)} placeholder="Label over the input, e.g. Time to rung 20 (optional)" className={`${inputCls} mt-2`} />
        </div>
        <div>
          <label className={label}>XP for a finish</label>
          <div className="flex items-center gap-2">
            <input type="number" min={0} max={5000} step={10} value={f.xpReward} onChange={(e) => set('xpReward', e.target.value)} className={`${inputCls} w-32`} />
            <span className="text-xs text-text-tertiary">A workout is roughly 200–800 XP. {DEFAULT_CHALLENGE_XP} is the default; a brutal one can pay more.</span>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div><label className={label}>Starts (optional)</label><input type="datetime-local" value={f.startsAt} onChange={(e) => set('startsAt', e.target.value)} className={inputCls} /></div>
          <div><label className={label}>Ends (optional)</label><input type="datetime-local" value={f.endsAt} onChange={(e) => set('endsAt', e.target.value)} className={inputCls} /></div>
        </div>
        <div>
          <label className={label}>Status</label>
          <div className="flex gap-2">
            {(['draft', 'live', 'closed'] as ChallengeStatus[]).map((s) => (
              <button key={s} type="button" onClick={() => set('status', s)} className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize transition-colors ${f.status === s ? 'bg-accent text-black' : 'bg-surface-elevated text-text-secondary'}`}>{s}</button>
            ))}
          </div>
          <p className="text-[11px] text-text-tertiary mt-1.5">Draft: only admins see it. Live: members can enter and submit. Closed: board stays, no new entries.</p>
        </div>
      </div>
    </Modal>
  );
}

function Review({ challenge, onClose }: { challenge: Challenge; onClose: () => void }) {
  const [entries, setEntries] = useState<ChallengeEntry[]>([]);
  const [filter, setFilter] = useState<'submitted' | 'all'>('submitted');
  const [busy, setBusy] = useState<string | null>(null);
  const [noteFor, setNoteFor] = useState<string | null>(null);
  const [note, setNote] = useState('');

  useEffect(() => subscribeEntries(challenge.id, setEntries), [challenge.id]);
  const shown = useMemo(() => {
    const list = filter === 'submitted' ? entries.filter((e) => e.status === 'submitted') : entries;
    return [...list].sort((a, b) => (toDate(b.submittedAt ?? b.enteredAt)?.getTime() ?? 0) - (toDate(a.submittedAt ?? a.enteredAt)?.getTime() ?? 0));
  }, [entries, filter]);

  const act = async (e: ChallengeEntry, fn: () => Promise<void>, msg: string) => {
    setBusy(e.id);
    try { await fn(); toast.success(msg); } catch (err) { console.error(err); toast.error('Action failed'); } finally { setBusy(null); }
  };
  const verify = (e: ChallengeEntry) => act(e, async () => {
    const r = await reviewChallengeEntry(challenge, e, 'verified');
    if (r.xpDelta > 0) toast.success(`+${r.xpDelta} XP${r.newAchievements.length ? ` · ${r.newAchievements.length} achievement${r.newAchievements.length > 1 ? 's' : ''}` : ''}`);
  }, `${e.displayName} verified`);
  const reject = (e: ChallengeEntry) => { setNoteFor(null); act(e, async () => { await reviewChallengeEntry(challenge, e, 'rejected', note); }, `${e.displayName} rejected`); setNote(''); };
  const reopen = (e: ChallengeEntry) => act(e, () => reopenEntry(challenge.id, e.userId), `${e.displayName} can submit again`);

  return (
    <Modal open onClose={onClose} title={`Review · ${challenge.title}`} className="max-w-2xl">
      <div className="flex gap-1.5 mb-3">
        {(['submitted', 'all'] as const).map((f) => (
          <button key={f} onClick={() => setFilter(f)} className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize ${filter === f ? 'bg-accent text-black' : 'bg-surface-elevated text-text-secondary'}`}>
            {f === 'submitted' ? `To review (${entries.filter((e) => e.status === 'submitted').length})` : `All entries (${entries.length})`}
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <p className="text-sm text-text-secondary text-center py-8">{filter === 'submitted' ? 'Nothing waiting.' : 'Nobody has entered yet.'}</p>
      ) : (
        <div className="space-y-3">
          {shown.map((e) => (
            <Card key={e.id} className="p-3">
              <div className="flex items-center gap-2.5">
                <Avatar name={e.displayName} src={e.photoURL} size="sm" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold text-white truncate">{e.displayName}</p>
                  <p className="text-[11px] text-text-tertiary capitalize">{e.status}{e.submittedAt ? ` · ${toDate(e.submittedAt)?.toLocaleString()}` : ''}</p>
                </div>
                {e.result && <p className="text-base font-black text-white tabular-nums">{e.result}</p>}
              </div>
              {e.note && <p className="text-xs text-text-secondary mt-2 whitespace-pre-wrap">{e.note}</p>}
              {e.proof && e.proof.length > 0 && <FeedCarousel items={e.proof} />}
              {e.reviewNote && <p className="text-xs text-danger mt-2">Note sent: {e.reviewNote}</p>}
              <div className="flex gap-1.5 mt-3 flex-wrap">
                {e.status !== 'verified' && e.status !== 'entered' && <Button size="sm" onClick={() => verify(e)} loading={busy === e.id}><ShieldCheck className="w-3.5 h-3.5" /> Verify</Button>}
                {e.status !== 'rejected' && e.status !== 'entered' && (
                  noteFor === e.id ? (
                    <div className="flex gap-1.5 w-full">
                      <input autoFocus value={note} onChange={(ev) => setNote(ev.target.value)} placeholder="Why (sent to them, optional)" className="flex-1 bg-surface border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white" />
                      <Button size="sm" variant="danger" onClick={() => reject(e)} loading={busy === e.id}>Reject</Button>
                      <Button size="sm" variant="ghost" onClick={() => { setNoteFor(null); setNote(''); }}>Cancel</Button>
                    </div>
                  ) : <Button size="sm" variant="secondary" onClick={() => setNoteFor(e.id)}><XCircle className="w-3.5 h-3.5" /> Reject</Button>
                )}
                {e.status === 'rejected' && <Button size="sm" variant="secondary" onClick={() => reopen(e)} loading={busy === e.id}><RotateCcw className="w-3.5 h-3.5" /> Let them retry</Button>}
              </div>
            </Card>
          ))}
        </div>
      )}
    </Modal>
  );
}

