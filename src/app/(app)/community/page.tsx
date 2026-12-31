'use client';
export const dynamic = 'force-dynamic';

import { useState, useEffect } from 'react';
import { Hash, ChevronRight, Users, Clock, Lightbulb } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { getChannels, lastChannels, keepChannels, channelScopeFor } from '@/lib/firestore';
import { Header } from '@/components/layout/Header';
import { Card } from '@/components/ui/Card';
import { Skeleton } from '@/components/ui/Skeleton';
import { PaywallGate } from '@/components/ui/PaywallGate';
import { CommunityTabs } from '@/components/community/CommunityTabs';
import Link from 'next/link';
import type { Channel } from '@/types';

// Channels and the PR Wall are two routes presented as one section — see
// CommunityTabs. The Suspense boundary that used to wrap this page existed
// only for useSearchParams(), which read ?tab=leaderboard; both are gone.
export default function CommunityPage() {
  const { trainerId, user, profile } = useAuth();
  // Shared with the channel detail page — the two used to compute this
  // differently (this one fell back to user.uid for admins, the other
  // didn't), so an admin could see a channel open fine by URL while the
  // list that links to it came back empty. See channelScopeFor.
  const effectiveTrainerId = channelScopeFor(profile?.role, trainerId, user?.uid);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const kept = lastChannels(user?.uid, effectiveTrainerId);
    if (kept.length) { setChannels(kept); setLoading(false); }
    getChannels(effectiveTrainerId)
      .then((list) => { setChannels(list); keepChannels(user?.uid, list); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [effectiveTrainerId, user?.uid]);

  return (
    <div>
      <Header title="Community" plain />
      <div className="px-4 py-4 space-y-4 max-w-2xl mx-auto w-full">
        <CommunityTabs active="channels" />

        <PaywallGate feature="community" noTaste>
            {loading ? (
              <div className="space-y-3">{[1,2,3].map(i => <Skeleton key={i} className="h-20 rounded-2xl" />)}</div>
            ) : channels.length === 0 ? (
              <Card className="p-10 text-center">
                <Hash className="w-10 h-10 text-text-tertiary mx-auto mb-3" />
                <p className="text-white font-bold">No channels yet</p>
                <p className="text-text-secondary text-sm mt-1">Channels will appear here soon.</p>
              </Card>
            ) : (
              <div className="space-y-2">
                {channels.map((ch, i) => (
                  <div key={ch.id} className="wf-rise" style={{ animationDelay: `${i * 0.05}s` }}>
                    <Link href={`/community/${ch.id}`} className="cm-card">
                      <span className="cm-mark">{ch.emoji || <Hash strokeWidth={2.4} />}</span>
                      <span className="cm-text">
                        <b>{ch.name}</b>
                        {ch.description && <span className="cm-desc">{ch.description}</span>}
                        <span className="cm-meta">
                          {(ch.postCount > 0 || ch.kind === 'ideas') && <span className="tabular-nums"><Users /> {Math.max(0, ch.postCount)} {ch.kind === 'ideas' ? (ch.postCount === 1 ? 'idea' : 'ideas') : (ch.postCount === 1 ? 'post' : 'posts')}</span>}
                          {ch.slowModeDays > 0 && <span><Clock /> 1 post / {ch.slowModeDays}d</span>}
                          {ch.allowUserPosts === false && <em>Announcements</em>}
                          {ch.kind === 'ideas' && <em><Lightbulb /> Vote on ideas</em>}
                        </span>
                      </span>
                      <ChevronRight className="cm-go" strokeWidth={2} />
                    </Link>
                  </div>
                ))}
              </div>
            )}
        </PaywallGate>
      </div>
    </div>
  );
}
