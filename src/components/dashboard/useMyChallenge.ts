'use client';

import { useEffect, useState } from 'react';
import { getChallenges, getMyEntry } from '@/lib/challenges';
import { bucket } from '@/components/community/challengeFormat';
import { pickMyChallenge, type MyChallengeCard } from '@/lib/myChallenge';

const KEY = (uid: string) => `wf-my-challenge-${uid}`;

/**
 * The challenge this member is in, for the Home card. Read when Home opens
 * (the live challenges, then the member's entry in each), with the last
 * answer kept on the device so the card does not change its words a moment
 * after the screen draws.
 */
export function useMyChallenge(uid: string | undefined, featuredId?: string | null): MyChallengeCard | null {
  const [card, setCard] = useState<MyChallengeCard | null>(null);
  useEffect(() => {
    if (!uid) { setCard(null); return; }
    try { const c = JSON.parse(localStorage.getItem(KEY(uid)) || 'null') as MyChallengeCard | null; if (c?.id) setCard(c); } catch { /* storage blocked */ }
    let alive = true;
    (async () => {
      try {
        const live = (await getChallenges()).filter((c) => bucket(c) === 'live').slice(0, 12);
        const rows = await Promise.all(live.map(async (challenge) => ({ challenge, entry: await getMyEntry(challenge.id, uid).catch(() => null) })));
        if (!alive) return;
        const mine = pickMyChallenge(rows, new Date().toLocaleDateString('sv-SE'), featuredId);
        setCard(mine);
        try { if (mine) localStorage.setItem(KEY(uid), JSON.stringify(mine)); else localStorage.removeItem(KEY(uid)); } catch { /* storage blocked */ }
      } catch { /* keep whatever is shown */ }
    })();
    return () => { alive = false; };
  }, [uid, featuredId]);
  return card;
}
