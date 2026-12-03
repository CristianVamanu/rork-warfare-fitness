'use client';
export const dynamic = 'force-dynamic';

import { useEffect, useMemo, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { ChevronLeft, ChevronDown, Users, CheckCircle2, Trophy, Heart, Trash2, Send, ShieldCheck, Clock, Flame, Loader2, Flag } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '@/contexts/AuthContext';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { Skeleton } from '@/components/ui/Skeleton';
import { Modal } from '@/components/ui/Modal';
import { PaywallGate } from '@/components/ui/PaywallGate';
import { FeedCarousel } from '@/components/community/FeedCarousel';
import { MediaPicker } from '@/components/community/MediaPicker';
import { ReportModal, type ReportSubject } from '@/components/community/ReportModal';
import { ShareChallengeButton } from '@/components/community/ShareChallengeButton';
import { DEFAULT_CHALLENGE_XP } from '@/types';
import { RESULT_TYPES, DIFFICULTY, timeline, bucket, betterFirst, toDate } from '@/components/community/challengeFormat';
import {
  subscribeChallenge, subscribeMyEntry, subscribeEntries, subscribeChallengePosts,
  enterChallenge, sendChallengeResult, createChallengePost, likeChallengePost, deleteChallengePost,
} from '@/lib/challenges';
import { packPrint } from '@/lib/challengePack';
import { resultLine } from '@/lib/challengeResult';
import { PrintedPack } from '@/components/challenges/PrintedPack';
import { RipPack } from '@/components/challenges/RipPack';
import { DailyChallenge } from '@/components/challenges/DailyChallenge';
import { TierBadge } from '@/components/challenges/TierBadge';
import { isDailyLevel, isTier } from '@/lib/challengeDaily';
import type { Challenge, ChallengeEntry, ChallengePost, PostMedia } from '@/types';

const PROOF_MAX = 6;

function timeAgo(ts: unknown): string {
  const d = toDate(ts);
  if (!d) return 'just now';
  const m = Math.floor((Date.now() - d.getTime()) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const days = Math.floor(h / 24);
  return days < 7 ? `${days}d ago` : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

export default function ChallengePage() {
  const params = useParams();
  const router = useRouter();
  const { user, profile } = useAuth();
  const [reportSubject, setReportSubject] = useState<ReportSubject | null>(null);
  const blockedIds = profile?.blockedUserIds;
  const id = typeof params.challengeId === 'string' ? params.challengeId : '';
  const isAdmin = profile?.role === 'admin' || profile?.role === 'trainer';

  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [entry, setEntry] = useState<ChallengeEntry | null>(null);
  const [entries, setEntries] = useState<ChallengeEntry[]>([]);
  const [posts, setPosts] = useState<ChallengePost[]>([]);
  const [entering, setEntering] = useState(false);
  const [showSubmit, setShowSubmit] = useState(false);
  const [tab, setTab] = useState<'feed' | 'board'>('feed');

  useEffect(() => {
    if (!id) return;
    const u1 = subscribeChallenge(id, (c) => { setChallenge(c); setLoaded(true); }, () => setLoaded(true));
    const u2 = subscribeEntries(id, setEntries);
    const u3 = subscribeChallengePosts(id, setPosts);
    return () => { u1(); u2(); u3(); };
  }, [id]);
  useEffect(() => {
    if (!id || !user) return;
    return subscribeMyEntry(id, user.uid, setEntry);
  }, [id, user]);

  const state = challenge ? bucket(challenge) : 'draft';
  const live = state === 'live' && challenge?.status === 'live';

  // The board: verified first, sorted by result; then submitted, unsorted
  // pending review. Rejected and merely-entered stay off it.
  const board = useMemo(() => {
    if (!challenge) return [];
    // A daily challenge ranks by days done: finishers first, then whoever is furthest in.
    if (challenge.kind === 'daily') {
      return entries.filter((e) => (e.dayReached ?? 0) > 0 || e.status === 'verified')
        .sort((a, b) => Number(b.status === 'verified') - Number(a.status === 'verified') || (b.dayReached ?? 0) - (a.dayReached ?? 0));
    }
    const cmp = betterFirst(challenge.resultType);
    const verified = entries.filter((e) => e.status === 'verified' && typeof e.resultValue === 'number').sort((a, b) => cmp(a.resultValue!, b.resultValue!));
    const verifiedNoValue = entries.filter((e) => e.status === 'verified' && typeof e.resultValue !== 'number');
    const pending = entries.filter((e) => e.status === 'submitted');
    return [...verified, ...verifiedNoValue, ...pending];
  }, [entries, challenge]);

  async function onEnter() {
    if (!user || !challenge) return;
    setEntering(true);
    try {
      await enterChallenge(challenge.id, { uid: user.uid, displayName: profile?.displayName || 'Athlete', photoURL: profile?.photoURL });
      toast.success("You're in. Now go do it.");
    } catch {
      toast.error('Could not enter — try again');
    } finally {
      setEntering(false);
    }
  }

  if (!loaded) {
    return <div className="px-4 py-4 max-w-2xl mx-auto space-y-3"><Skeleton className="h-10 rounded-xl" /><Skeleton className="aspect-[4/5] rounded-2xl" /><Skeleton className="h-24 rounded-2xl" /></div>;
  }
  if (!challenge) {
    return (
      <div className="px-4 py-10 max-w-2xl mx-auto text-center">
        <p className="text-white font-bold">Challenge not found</p>
        <Button size="sm" className="mt-4" onClick={() => router.push('/community/challenges')}>Back to challenges</Button>
      </div>
    );
  }

  const diff = DIFFICULTY[challenge.difficulty] ?? DIFFICULTY.standard;
  const when = timeline(challenge);
  const rt = RESULT_TYPES.find((r) => r.id === challenge.resultType) ?? RESULT_TYPES[0];

  return (
    <PaywallGate feature="community" noTaste>
      <div className="min-h-screen pb-32">
        <div className="sticky top-0 z-30 backdrop-blur-xl border-b border-white/8">
          <div className="flex items-center gap-3 px-4 py-3 max-w-2xl mx-auto w-full">
            <button onClick={() => router.push('/community/challenges')} className="p-2 rounded-xl text-text-secondary hover:text-white hover:bg-white/5 transition-colors flex-shrink-0" aria-label="Back">
              <ChevronLeft className="w-5 h-5" />
            </button>
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-accent">{challenge.category || 'Challenge'}</p>
              <p className="text-sm font-bold text-white truncate">{challenge.title}</p>
            </div>
            <div className="flex items-center gap-0.5" title={diff.label} aria-label={diff.label}>
              {[1, 2, 3].map((n) => <span key={n} className={`w-1.5 h-3 rounded-sm ${n <= diff.bars ? 'bg-accent' : 'bg-white/20'}`} />)}
            </div>
            <ShareChallengeButton challengeId={challenge.id} title={challenge.title} entered={!!entry} variant="icon" />
          </div>
        </div>

        <div className="px-4 py-4 max-w-2xl mx-auto space-y-4">
          {/* Title and numbers */}
          <div>
            <p className="wf-readout text-[10px] font-bold text-accent">{challenge.kind === 'daily'
              ? `${challenge.days ?? 30} days · ${challenge.taskMode === 'pick' || challenge.taskMode === 'rotate' || (challenge.tasks?.length ?? 1) === 1 ? 'one pack a day' : `${challenge.tasks?.length} packs a day`}`
              : `Challenge${challenge.category ? ` · ${challenge.category}` : ''}`}</p>
            <h1 className="text-3xl font-black italic text-white uppercase leading-[0.95] mt-1">{challenge.title}</h1>
            {!(challenge.kind === 'daily' && entry?.daily) && <p className="text-sm text-text-secondary mt-2 leading-relaxed">{challenge.brief}</p>}
            <div className="flex items-center gap-4 text-xs text-text-secondary mt-2.5 flex-wrap">
              <span className="flex items-center gap-1.5"><Users className="w-3.5 h-3.5" /> {challenge.entryCount ?? 0} entered</span>
              <span className="flex items-center gap-1.5"><CheckCircle2 className="w-3.5 h-3.5" /> {challenge.verifiedCount ?? 0} finished</span>
              <span className="px-2.5 py-0.5 rounded-full border border-accent/40 text-accent font-black tabular-nums">+{challenge.xpReward ?? DEFAULT_CHALLENGE_XP} XP</span>
              {when && <span className="ml-auto flex items-center gap-1.5 text-text-tertiary"><Clock className="w-3.5 h-3.5" /> {when}</span>}
            </div>
          </div>

          {challenge.kind === 'daily' ? (
            user && <DailyChallenge challenge={challenge} entry={entry} uid={user.uid} live={live} />
          ) : (
            <>
              {/* The pack. Sealed until you enter; slashing it open is entering. */}
              {!entry ? (
                live ? (
                  <div className="flex justify-center py-2">
                    <RipPack print={packPrint(challenge)} w={200} label="Start the challenge" hint="Slash the pack to start" busy={entering} opened={false} onOpen={onEnter} />
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-3 py-2">
                    <PrintedPack print={packPrint(challenge)} w={170} sheen={false} />
                    <p className="text-sm text-text-secondary text-center">{state === 'upcoming' ? 'Not open yet. Come back when it goes live.' : 'This challenge is closed. The board stays up.'}</p>
                  </div>
                )
              ) : (
                <div className="flex items-center gap-4 rounded-2xl border border-accent/30 bg-accent/[0.07] p-4 ripz-card-in">
                  <PrintedPack print={packPrint(challenge)} w={84} sheen={false} />
                  <div className="flex-1 min-w-0">
                    <EntryAction live={live} state={state} entry={entry} entering={entering} onEnter={onEnter} onSubmit={() => setShowSubmit(true)} review={challenge.requireReview === true} />
                  </div>
                </div>
              )}
            </>
          )}

          {(challenge.loadoutMen || challenge.loadoutWomen) && (
            <div className="grid grid-cols-2 gap-2">
              {challenge.loadoutMen && <Loadout who="Men" text={challenge.loadoutMen} />}
              {challenge.loadoutWomen && <Loadout who="Women" text={challenge.loadoutWomen} />}
            </div>
          )}

          {/* Rules and the demo: one tap away before you start, open once you are in. */}
          {(challenge.rules || challenge.media?.length > 0) && (
            <details className="group rounded-2xl border border-white/10" style={{ backgroundColor: 'var(--card-glass-bg)' }} open={!!entry && challenge.kind !== 'daily'}>
              <summary className="list-none cursor-pointer flex items-center justify-between px-4 py-3.5 text-sm font-bold text-white">
                <span>Rules{challenge.media?.length > 0 ? ' · watch the demo' : ''}</span>
                <ChevronDown className="w-4 h-4 text-text-tertiary transition-transform group-open:rotate-180" />
              </summary>
              <div className="px-4 pb-4 space-y-3">
                {challenge.media?.length > 0 && <FeedCarousel items={challenge.media} className="!mt-0" />}
                {challenge.rules && <p className="text-sm text-white whitespace-pre-wrap leading-relaxed">{challenge.rules}</p>}
                {challenge.kind !== 'daily' && (
                  <p className="text-[11px] text-text-tertiary">Result: {rt.label.toLowerCase()} · {rt.hint}. {challenge.requireReview ? 'Checked by an admin before it counts.' : 'It counts as soon as you send it.'}</p>
                )}
              </div>
            </details>
          )}

          {/* Bringing someone in is the retention move: a challenge done
              with a partner is one you actually finish. Shown once entered,
              so it reads as "your turn to recruit", not as an ad. */}
          {entry && (
            <Card className="p-4 flex items-center gap-3">
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold text-white">Don&apos;t suffer alone.</p>
                <p className="text-xs text-text-secondary mt-0.5">Send this to the one who says it&apos;s easy. They join through your link.</p>
              </div>
              <ShareChallengeButton challengeId={challenge.id} title={challenge.title} entered className="flex-shrink-0" />
            </Card>
          )}

          {/* Feed / board */}
          <div className="flex gap-2" role="tablist">
            {(['feed', 'board'] as const).map((t) => (
              <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
                className={`h-9 px-4 rounded-full text-xs font-semibold transition-all flex items-center gap-1.5 ${tab === t ? 'bg-accent text-black shadow-glow-sm' : 'text-text-secondary hover:text-white'}`}
                style={tab === t ? undefined : { backgroundColor: 'var(--card-glass-bg)', border: '1px solid var(--card-glass-border)' }}>
                {t === 'feed' ? <><Flame className="w-3.5 h-3.5" /> Feed · {posts.length}</> : <><Trophy className="w-3.5 h-3.5" /> Board · {board.length}</>}
              </button>
            ))}
          </div>

          {tab === 'board' ? (
            <Board board={board} challenge={challenge} meUid={user?.uid} />
          ) : (
            <>
              {posts.length === 0 ? (
                <Card className="p-8 text-center">
                  <p className="text-white font-bold">Nothing posted yet</p>
                  <p className="text-text-secondary text-sm mt-1">{entry ? 'You entered. Say something, or post your result.' : 'Enter the challenge to post here.'}</p>
                </Card>
              ) : (
                posts.filter((p) => !blockedIds?.includes(p.userId)).map((p) => (
                  <PostCard key={p.id} post={p} challenge={challenge} meUid={user?.uid} canDelete={isAdmin || p.userId === user?.uid}
                    entryStatus={entries.find((e) => e.userId === p.userId)?.status} onReport={setReportSubject} />
                ))
              )}
              <ReportModal subject={reportSubject} onClose={() => setReportSubject(null)} />
            </>
          )}
        </div>

        {/* Message bar docked where the nav sits (the nav is hidden on this
            screen), so it is always in reach however long the feed gets.
            Only for entrants (or admins), only on the feed. */}
        {tab === 'feed' && user && (entry || isAdmin) && (
          <Composer challengeId={challenge.id} user={{ uid: user.uid, displayName: profile?.displayName || 'Athlete', photoURL: profile?.photoURL, isAdmin: profile?.role === 'admin' }} />
        )}


        {user && (
          <SubmitModal
            open={showSubmit}
            onClose={() => setShowSubmit(false)}
            challenge={challenge}
            user={{ uid: user.uid, displayName: profile?.displayName || 'Athlete', photoURL: profile?.photoURL, isAdmin: profile?.role === 'admin' }}
          />
        )}
      </div>
    </PaywallGate>
  );
}

function Loadout({ who, text }: { who: string; text: string }) {
  return (
    <div className="rounded-xl border border-accent/25 px-3 py-2" style={{ background: 'linear-gradient(135deg, rgba(var(--accent-rgb) / 0.16), rgba(var(--accent-rgb) / 0.03))' }}>
      <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-accent">{who}</p>
      <p className="text-sm font-semibold text-white mt-0.5 whitespace-pre-wrap">{text}</p>
    </div>
  );
}

function EntryAction({ live, state, entry, entering, onEnter, onSubmit, review }: {
  live: boolean; state: ReturnType<typeof bucket>; entry: ChallengeEntry | null; entering: boolean; onEnter: () => void; onSubmit: () => void; review?: boolean;
}) {
  if (!entry) {
    if (state === 'upcoming') return <Card className="p-4 text-center text-sm text-text-secondary">Not open yet. Come back when it goes live.</Card>;
    if (!live) return <Card className="p-4 text-center text-sm text-text-secondary">This challenge is closed. The board stays up.</Card>;
    return (
      <Button fullWidth size="lg" onClick={onEnter} loading={entering}>
        <Flame className="w-4 h-4" /> Enter challenge
      </Button>
    );
  }
  if (entry.status === 'entered') {
    return (
      <div className="space-y-2">
        <Button fullWidth size="lg" onClick={onSubmit} disabled={!live}>
          <Send className="w-4 h-4" /> Submit my result
        </Button>
        <p className="text-center text-[11px] text-text-tertiary">{live ? (review ? "You're in. Do it, film the end, submit." : "You're in. Do it, then send your result.") : 'Submissions closed.'}</p>
      </div>
    );
  }
  const map = {
    submitted: { icon: Clock, text: 'Submitted — waiting for review', cls: 'text-amber-300 border-amber-400/30 bg-amber-400/10' },
    verified: { icon: ShieldCheck, text: `Verified · ${entry.result}`, cls: 'text-accent border-accent/40 bg-accent/10' },
    rejected: { icon: Trash2, text: entry.reviewNote ? `Not verified: ${entry.reviewNote}` : 'Not verified — ask an admin to reopen it', cls: 'text-danger border-danger/30 bg-danger/10' },
  } as const;
  const m = map[entry.status];
  const Icon = m.icon;
  return (
    <div className={`rounded-2xl border px-4 py-3 flex items-center gap-2.5 text-sm font-semibold ${m.cls}`}>
      <Icon className="w-4 h-4 flex-shrink-0" /> {m.text}
    </div>
  );
}

function Board({ board, challenge, meUid }: { board: ChallengeEntry[]; challenge: Challenge; meUid?: string }) {
  const daily = challenge.kind === 'daily';
  if (board.length === 0) {
    return <Card className="p-8 text-center"><p className="text-white font-bold">Board is empty</p><p className="text-text-secondary text-sm mt-1">{daily ? 'Finish a day to get on it.' : 'First result takes the top.'}</p></Card>;
  }
  let rank = 0;
  const top = board.filter((e) => e.status === 'verified').slice(0, 3);
  return (
    <div className="space-y-3">
    {top.length > 0 && <Podium top={top} meUid={meUid} />}
    <Card className="divide-y divide-white/6">
      {board.map((e) => {
        const verified = e.status === 'verified';
        if (verified) rank += 1;
        const me = e.userId === meUid;
        return (
          <div key={e.id} className={`flex items-center gap-3 px-4 py-3 ${me ? 'bg-accent/5' : ''}`}>
            <span className={`w-7 text-center font-black tabular-nums ${verified && rank <= 3 ? 'text-accent' : 'text-text-tertiary'}`}>{verified ? rank : '·'}</span>
            <Avatar name={e.displayName} src={e.photoURL} size="sm" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-white truncate flex items-center gap-1.5"><span className="truncate">{e.displayName}{me && <span className="text-text-tertiary font-normal"> (you)</span>}</span>{daily && <TierBadge tier={verified && isTier(e.tier) ? e.tier : null} level={isDailyLevel(e.daily?.level) ? e.daily!.level! : null} className="flex-shrink-0" />}</p>
              <p className="text-[11px] text-text-tertiary">{daily ? (verified ? 'Finished' : 'In progress') : verified ? 'Verified' : 'Pending review'}</p>
            </div>
            <div className="text-right">
              <p className="text-base font-black text-white tabular-nums">{daily ? `${verified ? Math.max(e.dayReached ?? 0, Number(e.resultValue) || 0) : e.dayReached ?? 0} days` : e.result}</p>
              {!daily && challenge.resultType !== 'time' && challenge.resultType !== 'done' && <p className="text-[10px] text-text-tertiary">{RESULT_TYPES.find((r) => r.id === challenge.resultType)?.unit}</p>}
            </div>
          </div>
        );
      })}
    </Card>
    </div>
  );
}

/**
 * The top three verified results on a podium: 2nd left, 1st centre and
 * tallest, 3rd right. Only people who entered the challenge and had a
 * result verified appear here, the same people the list below shows.
 */
function Podium({ top, meUid }: { top: ChallengeEntry[]; meUid?: string }) {
  const order = [1, 0, 2].map((i) => ({ e: top[i], place: i + 1 })).filter((x) => x.e);
  const h: Record<number, string> = { 1: 'h-28', 2: 'h-20', 3: 'h-14' };
  return (
    <div
      className="relative overflow-hidden rounded-2xl px-3 pt-6"
      style={{ background: 'radial-gradient(90% 80% at 50% 0%, rgba(var(--accent-rgb) / 0.22), transparent 70%), var(--card-glass-bg)', border: '1px solid var(--card-glass-border)' }}
      aria-label="Top three"
    >
      <div className="flex items-end justify-center gap-2">
        {order.map(({ e, place }) => (
          <div key={e.id} className="flex-1 max-w-[120px] flex flex-col items-center gap-1.5 min-w-0">
            <div className={`rounded-full p-[3px] ${place === 1 ? 'bg-accent' : 'bg-white/15'}`}>
              <Avatar name={e.displayName} src={e.photoURL} size={place === 1 ? 'lg' : 'md'} />
            </div>
            <p className="text-xs font-bold text-white truncate max-w-full text-center">{e.displayName}{e.userId === meUid ? ' (you)' : ''}</p>
            <p className="text-[11px] font-semibold text-text-secondary tabular-nums">{e.result}</p>
            <div className={`w-full ${h[place]} rounded-t-xl flex items-start justify-center pt-2 ${place === 1 ? 'bg-accent text-black' : 'bg-accent/70 text-black'}`}>
              <span className="text-2xl font-black tabular-nums">{place}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function PostCard({ post, challenge, meUid, canDelete, entryStatus, onReport }: {
  post: ChallengePost; challenge: Challenge; meUid?: string; canDelete: boolean; entryStatus?: ChallengeEntry['status'];
  onReport?: (s: ReportSubject) => void;
}) {
  const liked = !!meUid && post.likes.includes(meUid);
  const [busy, setBusy] = useState(false);
  const like = async () => {
    if (!meUid || busy) return;
    setBusy(true);
    await likeChallengePost(challenge.id, post.id, meUid, !liked).catch(() => toast.error('Could not update like'));
    setBusy(false);
  };
  const del = async () => {
    if (!confirm('Delete this post?')) return;
    await deleteChallengePost(challenge.id, post.id).catch(() => toast.error('Could not delete'));
  };
  return (
    <Card className="p-4">
      <div className="flex items-center gap-2.5">
        <Avatar name={post.userDisplayName} src={post.userPhotoURL} size="md" />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <p className="text-sm font-bold text-white truncate">{post.userDisplayName}</p>
            {post.userIsAdmin && <Badge variant="danger">Admin</Badge>}
          </div>
          <p className="text-[11px] text-text-tertiary">{timeAgo(post.createdAt)}</p>
        </div>
        {post.submission && (
          <div className="text-right flex-shrink-0 px-2.5 py-1.5 rounded-xl border border-accent/25" style={{ background: 'linear-gradient(135deg, rgba(var(--accent-rgb) / 0.28), rgba(var(--accent-rgb) / 0.06))' }}>
            <p className="text-[15px] font-black text-white leading-none tabular-nums">{post.submission.result}</p>
            <p className={`text-[10px] mt-0.5 font-semibold ${entryStatus === 'verified' ? 'text-accent' : entryStatus === 'rejected' ? 'text-danger' : 'text-text-tertiary'}`}>
              {entryStatus === 'verified' ? 'Verified' : entryStatus === 'rejected' ? 'Not verified' : 'Result · pending'}
            </p>
          </div>
        )}
        {onReport && meUid && post.userId !== meUid && (
          <button onClick={() => onReport({ target: { kind: 'challengePost', challengeId: challenge.id, postId: post.id }, authorId: post.userId, authorName: post.userDisplayName, excerpt: post.content ?? '' })}
            className="p-1.5 rounded-lg text-text-tertiary hover:text-danger hover:bg-danger/10 transition-colors" aria-label="Report or block"><Flag className="w-4 h-4" /></button>
        )}
        {canDelete && (
          <button onClick={del} className="p-1.5 rounded-lg text-text-tertiary hover:text-danger hover:bg-danger/10 transition-colors" aria-label="Delete post"><Trash2 className="w-4 h-4" /></button>
        )}
      </div>
      {post.content && <p className="text-sm text-white leading-relaxed whitespace-pre-wrap mt-3">{post.content}</p>}
      {post.media && post.media.length > 0 && <FeedCarousel items={post.media} />}
      <button onClick={like} className={`flex items-center gap-1.5 text-xs mt-3 transition-colors ${liked ? 'text-danger' : 'text-text-secondary hover:text-danger'}`}>
        <Heart className={`w-4 h-4 ${liked ? 'fill-current' : ''}`} /> {post.likes.length}
      </button>
    </Card>
  );
}

function Composer({ challengeId, user }: { challengeId: string; user: { uid: string; displayName: string; photoURL?: string | null; isAdmin?: boolean } }) {
  const [text, setText] = useState('');
  const [media, setMedia] = useState<PostMedia[]>([]);
  const [posting, setPosting] = useState(false);
  const canSend = (text.trim().length > 0 || media.length > 0) && !posting;
  const send = async () => {
    if (!canSend) return;
    // Instant: clear the box now, the post shows from the local cache; on a
    // real failure put the message back so nothing typed is lost.
    const sentText = text, sentMedia = media;
    setText(''); setMedia([]);
    createChallengePost(challengeId, user, { content: sentText, media: sentMedia }).catch(() => {
      toast.error('Message not sent. Check your connection.');
      setText((t) => t || sentText); setMedia((m) => (m.length ? m : sentMedia));
    });
  };
  return (
    // Docked in the nav's place, in the nav's own shape: one bar, always in reach.
    <div className="fixed bottom-0 inset-x-0 z-40 px-3 chat-dock pointer-events-none">
    <div className="pointer-events-auto mx-auto max-w-lg rounded-[28px] p-1.5 flex items-end gap-1 backdrop-blur-xl transition-colors focus-within:border-accent/50"
      style={{ backgroundColor: 'var(--nav-bg)', border: '1px solid var(--border-subtle)', boxShadow: '0 12px 40px rgba(0,0,0,.55)' }}>
        <div className="flex items-end gap-1 flex-shrink-0 [&_button]:!rounded-full [&_button]:!border-0 [&_button]:!bg-transparent [&_button]:!p-2.5">
          <MediaPicker value={media} onChange={setMedia} max={PROOF_MAX} compact />
        </div>
        <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="Message everyone in this challenge…" rows={1} aria-label="Message the others in this challenge"
          className="flex-1 min-w-0 bg-transparent px-1 py-2.5 text-sm text-white placeholder:text-text-tertiary resize-none focus:outline-none"
          style={{ maxHeight: 96, overflowY: 'auto' }}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} />
        <button type="button" onClick={send} disabled={!canSend} aria-label="Send"
          className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 transition-all disabled:opacity-35 bg-accent text-black active:scale-95"
          style={canSend ? { boxShadow: '0 0 16px rgba(var(--accent-rgb) / 0.55)' } : undefined}>
          {posting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
        </button>
    </div>
    </div>
  );
}

function SubmitModal({ open, onClose, challenge }: {
  open: boolean; onClose: () => void; challenge: Challenge; user: { uid: string; displayName: string; photoURL?: string | null; isAdmin?: boolean };
}) {
  const rt = RESULT_TYPES.find((r) => r.id === challenge.resultType) ?? RESULT_TYPES[0];
  const review = challenge.requireReview === true;
  const [result, setResult] = useState(challenge.resultType === 'done' ? 'Done' : '');
  const [note, setNote] = useState('');
  const [proof, setProof] = useState<PostMedia[]>([]);
  const [share, setShare] = useState(true);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState<{ status: 'submitted' | 'verified'; xp: number; posted: boolean; result: string } | null>(null);
  const ok = result.trim().length > 0 && (!review || proof.length > 0);
  const print = packPrint(challenge);
  const submit = async () => {
    if (!ok) return;
    setSaving(true);
    try {
      const out = await sendChallengeResult(challenge.id, { result, note, proof, share });
      setDone({ ...out, result: result.trim() });
    } catch (err) {
      toast.error((err as Error).message || 'Could not submit. Try again.');
    } finally {
      setSaving(false);
    }
  };
  const close = () => { setDone(null); onClose(); };

  if (done) {
    return (
      <Modal open={open} onClose={close} title="Result in" footer={<Button fullWidth onClick={close}>Done</Button>}>
        <div className="text-center py-2 ripz-card-in">
          <p className="wf-readout text-[10px] font-bold text-accent">{challenge.title}</p>
          <p className="text-6xl font-black italic text-white tabular-nums leading-none mt-3">{challenge.resultType === 'done' ? 'Done' : done.result}</p>
          {challenge.resultType !== 'done' && challenge.resultType !== 'time' && <p className="text-lg font-black italic text-white uppercase mt-1">{resultLine(challenge.resultType, done.result).replace(done.result, '').trim()}</p>}
          <div className="flex items-center justify-center gap-2 mt-4 flex-wrap">
            {done.status === 'verified' && done.xp > 0 && <span className="px-3 py-1 rounded-full border border-accent/40 text-accent text-xs font-black">+{done.xp} XP</span>}
            <span className="px-3 py-1 rounded-full bg-white/10 text-white text-xs font-bold">{done.status === 'verified' ? 'On the board' : 'Waiting for an admin to check it'}</span>
            {done.posted && <span className="px-3 py-1 rounded-full bg-white/10 text-white text-xs font-bold">Posted to the community</span>}
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal open={open} onClose={onClose} title="Send your result"
      footer={<div className="flex gap-2"><Button variant="secondary" fullWidth onClick={onClose}>Cancel</Button><Button fullWidth onClick={submit} loading={saving} disabled={!ok}>{share ? 'Send and post' : 'Send'}</Button></div>}>
      <div className="space-y-4">
        <div>
          <label className="text-xs text-text-secondary mb-1.5 block">{challenge.resultLabel || rt.label}{rt.unit ? ` (${rt.unit})` : ''}</label>
          {challenge.resultType === 'done' ? (
            <p className="text-sm text-white">Finishing is the result.</p>
          ) : (
            <input value={result} onChange={(e) => setResult(e.target.value)} placeholder={rt.placeholder} inputMode={challenge.resultType === 'time' ? 'numeric' : 'decimal'}
              className="w-full bg-surface-elevated border border-white/8 rounded-xl px-3 py-2.5 text-lg font-black text-white tabular-nums placeholder:text-text-tertiary placeholder:font-normal" />
          )}
          <p className="text-[11px] text-text-tertiary mt-1">{rt.hint}</p>
        </div>
        <div>
          <label className="text-xs text-text-secondary mb-1.5 block">Photo or clip {review ? <span className="text-danger">*</span> : '(optional)'}</label>
          <MediaPicker value={proof} onChange={setProof} max={PROOF_MAX} label={review ? 'Add your proof: a clip of the last round is best' : 'Add a photo or clip of it'} />
          {review && <p className="text-[11px] text-text-tertiary mt-1">No proof, no verification. Show the load and the last reps.</p>}
        </div>
        <div>
          <label className="text-xs text-text-secondary mb-1.5 block">Note (optional)</label>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="Where it hurt, what you'd do differently…"
            className="w-full bg-surface-elevated border border-white/8 rounded-xl px-3 py-2.5 text-sm text-white placeholder:text-text-tertiary resize-none" />
        </div>
        <button type="button" role="switch" aria-checked={share} onClick={() => setShare((v) => !v)}
          className="w-full flex items-center gap-3 rounded-2xl border border-accent/40 bg-accent/[0.08] p-3 text-left">
          <PrintedPack print={print} w={40} sheen={false} />
          <span className="flex-1 min-w-0">
            <span className="block text-sm font-bold text-white">Post to the challenges channel</span>
            <span className="block text-xs text-text-secondary">Your result and clip, with this challenge&apos;s card</span>
          </span>
          <span className={`relative w-11 h-6 rounded-full transition-colors flex-shrink-0 ${share ? 'bg-accent' : 'bg-white/15'}`}><span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white transition-all ${share ? 'left-[22px]' : 'left-0.5'}`} /></span>
        </button>
      </div>
    </Modal>
  );
}
