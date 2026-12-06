'use client';

import { useEffect, useMemo, useState } from 'react';
import { getIdToken } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { isPrivateRef } from '@/lib/privateMedia';

/**
 * Turns stored media values into something an <img> can show.
 *
 * A normal https link is returned unchanged. A private reference
 * (src/lib/privateMedia.ts) is exchanged for a short-lived signed link from
 * the server; until that arrives, or if the server refuses, it resolves to
 * undefined and the caller shows nothing for that photo.
 */

// Signed links last an hour; reuse one for 50 minutes so reopening a tab or
// switching between the grid and the viewer does not ask again.
const REUSE_MS = 50 * 60_000;
const cache = new Map<string, { url: string; at: number }>();

function fresh(ref: string): string | undefined {
  const hit = cache.get(ref);
  return hit && Date.now() - hit.at < REUSE_MS ? hit.url : undefined;
}

export function usePrivateMedia(values: ReadonlyArray<string | null | undefined>): (value: string | null | undefined) => string | undefined {
  const refs = useMemo(
    () => Array.from(new Set(values.filter((v): v is string => isPrivateRef(v)))).sort(),
    [values],
  );
  const signature = refs.join('\n');
  const [, setTick] = useState(0);

  useEffect(() => {
    const missing = refs.filter((r) => !fresh(r));
    if (missing.length === 0) return;
    let cancelled = false;
    (async () => {
      try {
        const user = auth.currentUser;
        if (!user) return;
        const token = await getIdToken(user);
        const res = await fetch('/api/uploads/read-urls', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ refs: missing.slice(0, 200) }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as { urls?: Record<string, string> };
        const now = Date.now();
        for (const [ref, url] of Object.entries(data.urls ?? {})) cache.set(ref, { url, at: now });
        if (!cancelled) setTick((n) => n + 1);
      } catch (err) {
        console.error('[usePrivateMedia] could not get links:', err);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  return (value) => {
    if (!value) return undefined;
    return isPrivateRef(value) ? fresh(value) : value;
  };
}
