'use client';

/**
 * Inside the native apps: a one-time card on Home offering notifications.
 * Until this existed the only way to turn them on was a switch in Settings
 * that nobody was pointed to, so most phones never registered at all.
 * "Not now" hides it for two weeks; turning it on (or having it on) hides it
 * for good. Renders nothing on the web.
 */
import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Bell } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { isNativeApp } from '@/lib/native/health';
import { nativePushEnabled, nativePushEnable } from '@/lib/native/push';

const KEY = 'wf.pushAsk';
const SNOOZE_MS = 14 * 86_400_000;

export function NativePushPrompt() {
  const { user } = useAuth();
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!user || !isNativeApp()) return;
    let off = false;
    try { if (Date.now() - Number(localStorage.getItem(KEY) || 0) < SNOOZE_MS) return; } catch { /* private mode */ }
    nativePushEnabled().then((on) => { if (!off && !on) setShow(true); }).catch(() => {});
    return () => { off = true; };
  }, [user]);

  if (!show || !user) return null;
  const snooze = () => { try { localStorage.setItem(KEY, String(Date.now())); } catch { /* private mode */ } setShow(false); };
  const enable = async () => {
    setBusy(true);
    try {
      const ok = await nativePushEnable(user.uid);
      if (ok) toast.success('Notifications are on');
      else toast('Notifications are off for Warfare Fitness in your phone settings. You can turn them on there.', { duration: 6000 });
      snooze();
    } catch { toast.error('Could not turn notifications on. Try again from Settings.'); snooze(); }
    finally { setBusy(false); }
  };

  return (
    <div className="rounded-2xl border border-accent/30 p-4 flex items-center gap-3" style={{ background: 'linear-gradient(135deg, rgb(var(--accent-rgb) / 0.14), rgba(0,0,0,0.2))' }}>
      <div className="w-11 h-11 rounded-xl bg-accent/15 flex items-center justify-center flex-shrink-0"><Bell className="w-5 h-5 text-accent" /></div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-bold text-white">Turn on reminders</p>
        <p className="text-xs text-text-secondary">Workout reminders, streak warnings and challenge updates.</p>
        <div className="flex gap-2 mt-2.5">
          <button onClick={enable} disabled={busy} className="px-3.5 py-1.5 rounded-lg bg-accent text-black text-xs font-bold disabled:opacity-60">{busy ? 'Turning on…' : 'Turn on'}</button>
          <button onClick={snooze} className="px-3.5 py-1.5 rounded-lg border border-white/10 text-xs font-semibold text-text-secondary">Not now</button>
        </div>
      </div>
    </div>
  );
}
