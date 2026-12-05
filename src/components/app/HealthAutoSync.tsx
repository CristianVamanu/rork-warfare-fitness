'use client';

/**
 * Reads the phone's health data when the app opens, whichever screen it
 * opens on, and again when it comes back to the front. Without this only the
 * Home card did, so a member who went straight to a workout synced nothing.
 * Inside the phone apps only, and only once health access has been granted:
 * it never asks for permission (the Home card and Settings do that).
 */
import { useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { isNativeApp, checkHealthAuth } from '@/lib/native/health';
import { runHealthSync, healthSyncDue, resetHealthSyncClock, healthLastSyncAt } from '@/lib/healthAutoSync';

export function HealthAutoSync() {
  const { user } = useAuth();
  useEffect(() => {
    if (!user || !isNativeApp()) return;
    let cancelled = false, granted: boolean | null = null;
    const go = async () => {
      if (cancelled || document.visibilityState !== 'visible' || !healthSyncDue()) return;
      try {
        if (granted === null) { const s = await checkHealthAuth(); granted = s === 'granted' || s === 'partial'; }
        if (!granted || cancelled) return;
        await runHealthSync(user);
      } catch { /* the Home card shows sync errors; a background read stays quiet */ }
    };
    void go();
    // Back from the watch app, a call or the lock screen: read again, at most every 30 seconds.
    const onVisible = () => { if (document.visibilityState === 'visible' && Date.now() - healthLastSyncAt() > 30_000) { resetHealthSyncClock(); granted = null; void go(); } };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => { cancelled = true; document.removeEventListener('visibilitychange', onVisible); window.removeEventListener('focus', onVisible); };
  }, [user]);
  return null;
}
