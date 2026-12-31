'use client';
export const dynamic = 'force-dynamic';

import { LiftChallenges } from '@/components/strength/LiftChallenges';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Flame, Users, CheckCircle2, ChevronRight, Lock } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { Header } from '@/components/layout/Header';
import { Card } from '@/components/ui/Card';
import { Skeleton } from '@/components/ui/Skeleton';
import { PaywallGate } from '@/components/ui/PaywallGate';
import { CommunityTabs } from '@/components/community/CommunityTabs';
import { useRouter } from 'next/navigation';
import { getChallenges, getMyEntry, cachedChallenges } from '@/lib/challenges';
import { packPrint, PACK_COLOR_IDS } from '@/lib/challengePack';
import { dailyView } from '@/lib/challengeDaily';
import { useLocalDate } from '@/hooks/useLocalDate';
import { PrintedPack } from '@/components/challenges/PrintedPack';
import { ChallengeWheel } from '@/components/challenges/ChallengeWheel';
import { DEFAULT_CHALLENGE_XP, type ChallengeEntry } from '@/types';
import { bucket, timeline, DIFFICULTY } from '@/components/community/challengeFormat';
import type { Challenge } from '@/types';

/**
 * The Challenges tab: live first, then upcoming, then the archive. Each card
 * is the cover frame of the challenge's carousel with the numbers that make
 * people tap — how many are in, how many have finished.
 */
export default function ChallengesPage() {
  const { user, profile } = useAuth();
  const router = useRouter();
  const today = useLocalDate();
  const [frontId, setFrontId] = useState<string | null>(null);
  // The member's own entries in the live challenges, for "Day 12 of 75" and "Entered".
  const [mine, setMine] = useState<Record<string, ChallengeEntry | null>>({});
  // Moderation is the admin's alone; the database refuses it from anyone else, so a trainer is not shown buttons that would fail.
  const isAdmin = profile?.role === 'admin';
  const [all, setAll] = useState<Challenge[]>([]);
  const [loading, setLoading] = useState(true);

  const [failed, setFailed] = useState(false);
  // The list can stall on a weak connection, and used to sit on empty boxes
  // for as long as it did. It now gives up after a few seconds, tries once
  // more by itself, and after that says so with a button.
  const load = (attempt = 0) => {
    // Last visit's list first: the wheel is on screen at once and the fresh list replaces it when it lands.
    const cached = attempt === 0 ? cachedChallenges() : null;
    if (cached) { setAll(cached); setLoading(false); } else if (attempt === 0) setLoading(true);
    setFailed(false);
    let settled = false;
    const timer = window.setTimeout(() => { if (settled) return; settled = true; if (attempt < 1) load(attempt + 1); else { setLoading(false); setFailed(true); } }, 7000);
    void cached;
    getChallenges()
      .then((cs) => { if (settled) { setAll(cs); setFailed(false); setLoading(false); return; } settled = true; window.clearTimeout(timer); setAll(cs); setLoading(false); })
      .catch(() => { if (settled) return; settled = true; window.clearTimeout(timer); if (attempt < 1) load(attempt + 1); else { setLoading(false); setFailed(true); } });
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, []);

  useEffect(() => {
    if (!user) return;
    const live = all.filter((c) => bucket(c) === 'live').slice(0, 12);
    Promise.all(live.map((c) => getMyEntry(c.id, user.uid).then((e) => [c.id, e] as const).catch(() => [c.id, null] as const)))
      .then((rows) => setMine(Object.fromEntries(rows)));
  }, [all, user]);

  const groups = {
    live: all.filter((c) => bucket(c) === 'live'),
    upcoming: all.filter((c) => bucket(c) === 'upcoming'),
    completed: all.filter((c) => bucket(c) === 'completed'),
    draft: isAdmin ? all.filter((c) => bucket(c) === 'draft') : [],
  };

  return (
    <div className="min-h-screen pb-24">
      {/* The packs are fetched with the page, not after the list arrives. */}
      {PACK_COLOR_IDS.map((c) => <link key={c} rel="preload" as="image" href={`/ripz/${c}_blank_sm.webp`} />)}
      <Header title="Community" plain />
      <div className="px-4 pt-4 max-w-2xl mx-auto w-full">
        <CommunityTabs active="challenges" />
      </div>
      <PaywallGate feature="community" noTaste>
        <div className="px-4 py-4 max-w-2xl mx-auto space-y-6">
          {/* The 30-day Ripz challenge runs by itself, with no proof to post, so it has its own screen. */}
          <Link href="/ripz/challenge" className="flex items-center gap-3 p-4 rounded-2xl border border-accent/30 bg-accent/[0.07]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/ripz/gold_sm.webp" alt="" className="w-10 h-auto -rotate-6 drop-shadow-[0_4px_10px_rgb(var(--accent-rgb)/0.45)]" />
            <span className="flex-1">
              <span className="block text-xs font-bold uppercase tracking-[0.18em] text-accent">30-day challenge</span>
              <span className="block text-base font-black text-white">One pack a day for 30 days</span>
              <span className="block text-xs text-text-secondary">It ramps up every week. Start any day.</span>
            </span>
          </Link>
          {loading ? (
            <div className="space-y-3">{[1, 2].map((i) => <Skeleton key={i} className="h-56 rounded-2xl" />)}</div>
          ) : failed && all.length === 0 ? (
            <Card className="p-8 text-center">
              <p className="text-white font-bold">Challenges did not load</p>
              <p className="text-text-secondary text-sm mt-1">Check your connection and try again.</p>
              <button type="button" onClick={() => load()} className="mt-4 h-10 px-5 rounded-xl bg-accent text-black text-sm font-black">Try again</button>
            </Card>
          ) : all.length === 0 ? (
            <Card className="p-10 text-center">
              <Flame className="w-10 h-10 text-text-tertiary mx-auto mb-3" />
              <p className="text-white font-bold">No challenges yet</p>
              <p className="text-text-secondary text-sm mt-1">The first one drops soon. Be ready.</p>
            </Card>
          ) : (
            <>
              {groups.live.length > 0 && (() => {
                const front = groups.live.find((c) => c.id === frontId) ?? groups.live[0];
                const e = mine[front.id];
                const diff = DIFFICULTY[front.difficulty] ?? DIFFICULTY.standard;
                const v = front.kind === 'daily' && e?.daily ? dailyView(front, e.daily, today) : null;
                return (
                  <section>
                    <h2 className="text-xs font-bold uppercase tracking-[0.18em] mb-1 text-accent">Live now · pick your challenge</h2>
                    <ChallengeWheel
                      items={groups.live.slice(0, 12).map((c) => ({ key: c.id, label: c.title, print: packPrint(c) }))}
                      onPick={(it) => router.push(`/community/challenges/${it.key}`)}
                      onFront={(it) => setFrontId(it.key)}
                      pickLabel={(it) => `Open ${it.label}`}
                      spinLabel="Spin for a random challenge"
                    />
                    <Link href={`/community/challenges/${front.id}`} className="block mt-4 rounded-2xl border border-accent/30 bg-accent/[0.07] p-4">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2 py-0.5 rounded-full bg-accent text-black text-[10px] font-black tracking-wider uppercase">Live</span>
                        <span className="px-2 py-0.5 rounded-full border border-accent/40 text-accent text-[10px] font-black">+{front.xpReward ?? DEFAULT_CHALLENGE_XP} XP</span>
                        {front.kind === 'daily' && <span className="px-2 py-0.5 rounded-full bg-white/10 text-white text-[10px] font-bold uppercase">{v && v.state === 'active' ? `Day ${v.day} of ${v.total}` : `${front.days ?? 30} days`}</span>}
                        {e && front.kind !== 'daily' && <span className="px-2 py-0.5 rounded-full bg-white/10 text-white text-[10px] font-bold uppercase">{e.status === 'verified' ? 'Done' : e.status === 'submitted' ? 'Sent' : 'Entered'}</span>}
                        <span className="ml-auto flex items-center gap-0.5" aria-label={diff.label} title={diff.label}>
                          {[1, 2, 3].map((n) => <span key={n} className={`w-1.5 h-3 rounded-sm ${n <= diff.bars ? 'bg-accent' : 'bg-white/20'}`} />)}
                        </span>
                      </div>
                      <p className="text-xl font-black text-white leading-tight mt-2">{front.title}</p>
                      <p className="text-sm text-text-secondary mt-1 line-clamp-2">{front.brief}</p>
                      <div className="flex items-center gap-4 text-xs text-text-secondary mt-2.5">
                        <span className="flex items-center gap-1.5"><Users className="w-3.5 h-3.5" /> {front.entryCount ?? 0} entered</span>
                        <span className="flex items-center gap-1.5"><CheckCircle2 className="w-3.5 h-3.5" /> {front.verifiedCount ?? 0} finished</span>
                        {timeline(front) && <span className="ml-auto text-text-tertiary">{timeline(front)}</span>}
                        <ChevronRight className="w-4 h-4 text-text-tertiary" />
                      </div>
                      {v && v.state === 'active' && (
                        <div className="h-1.5 rounded-full bg-white/10 overflow-hidden mt-3"><div className="h-full rounded-full bg-accent" style={{ width: `${Math.round((v.doneCount / v.total) * 100)}%` }} /></div>
                      )}
                    </Link>
                  </section>
                );
              })()}
              <Section title="Coming up" items={groups.upcoming} />
              <Section title="Completed" items={groups.completed} />
              {isAdmin && <Section title="Drafts (only you see these)" items={groups.draft} />}
            </>
          )}
          {/* Under the packs, and only when there is one to join. */}
          <LiftChallenges />
        </div>
      </PaywallGate>
    </div>
  );
}

function Section({ title, items, emphasis = false }: { title: string; items: Challenge[]; emphasis?: boolean }) {
  if (items.length === 0) return null;
  return (
    <section>
      <h2 className={`text-xs font-bold uppercase tracking-[0.18em] mb-2.5 ${emphasis ? 'text-accent' : 'text-text-tertiary'}`}>{title}</h2>
      <div className="space-y-3">
        {items.map((c, i) => <ChallengeCard key={c.id} c={c} index={i} />)}
      </div>
    </section>
  );
}

function ChallengeCard({ c, index }: { c: Challenge; index: number }) {
  const when = timeline(c);
  const state = bucket(c);
  return (
    <div className="wf-rise" style={{ animationDelay: `${index * 0.05}s` }}>
      <Link href={`/community/challenges/${c.id}`}>
        <Card className="p-3 flex items-center gap-3.5 hover:border-accent/30 transition-colors">
          <PrintedPack print={packPrint(c)} w={62} sheen={false} className="flex-shrink-0" />
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              {state === 'upcoming' && <span className="px-2 py-0.5 rounded-full bg-white/15 text-white text-[10px] font-bold tracking-wider uppercase">Soon</span>}
              {state === 'completed' && <span className="px-2 py-0.5 rounded-full bg-white/10 text-text-secondary text-[10px] font-bold tracking-wider uppercase">Closed</span>}
              {state === 'draft' && <span className="px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-300 text-[10px] font-bold tracking-wider uppercase flex items-center gap-1"><Lock className="w-2.5 h-2.5" /> Draft</span>}
              {c.category && <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-accent truncate">{c.category}</span>}
            </div>
            <p className="text-base font-black text-white leading-tight mt-1 truncate">{c.title}</p>
            <p className="text-xs text-text-secondary mt-1 flex items-center gap-3">
              <span className="flex items-center gap-1"><Users className="w-3 h-3" /> {c.entryCount ?? 0}</span>
              <span className="flex items-center gap-1"><CheckCircle2 className="w-3 h-3" /> {c.verifiedCount ?? 0}</span>
              {when && <span className="text-text-tertiary">{when}</span>}
            </p>
          </div>
          <ChevronRight className="w-4 h-4 text-text-tertiary flex-shrink-0" />
        </Card>
      </Link>
    </div>
  );
}
