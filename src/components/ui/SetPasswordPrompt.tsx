'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { updatePassword } from 'firebase/auth';
import { Eye, EyeOff, Loader2, KeyRound } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { updateUserDoc } from '@/lib/firestore';
import { resetPassword } from '@/lib/auth';
import { passwordProblem, shouldAskForPassword } from '@/lib/passwordSetup';

const LATER_KEY = 'wf:set-password-later';

/**
 * "Set a password to keep your program": shown inside the app to an account
 * made by quick sign-up, which starts with a random password nobody knows
 * (lib/passwordSetup). Sign-up asks for it here, after the offer, instead of
 * before it. "Later" hides it for this visit only; it returns until one is
 * set. If the session is too old for Firebase to accept a new password, a
 * reset link is emailed instead and the flag is left on.
 */
export function SetPasswordPrompt() {
  const { user, profile, refreshProfile } = useAuth();
  const pathname = usePathname();
  const [later, setLater] = useState(true); // true until storage is read, so it never flashes
  const [pw, setPw] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    try { setLater(sessionStorage.getItem(LATER_KEY) === (user?.uid ?? '')); } catch { setLater(false); }
  }, [user?.uid]);

  if (!user || later || !shouldAskForPassword(profile, pathname)) return null;

  const problem = passwordProblem(pw);

  async function save() {
    if (busy || !user) return;
    if (problem) { setMsg(problem); return; }
    setBusy(true); setMsg(null);
    try {
      await updatePassword(user, pw);
      await updateUserDoc(user.uid, { passwordPending: false });
      await refreshProfile();
    } catch (e) {
      const code = (e as { code?: string })?.code;
      if (code === 'auth/requires-recent-login' && user.email) {
        // Firebase only changes a password on a fresh sign-in. Send the link instead.
        try { await resetPassword(user.email); setSent(true); }
        catch { setMsg('Could not set it just now. Use "Forgot password" on the sign-in screen.'); }
      } else if (code === 'auth/weak-password') setMsg('That password is too weak. Try a longer one.');
      else setMsg('Could not save it. Check your connection and try again.');
    } finally { setBusy(false); }
  }

  function notNow() {
    try { sessionStorage.setItem(LATER_KEY, user?.uid ?? ''); } catch { /* storage blocked: hidden until reload */ }
    setLater(true);
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 px-4 py-6 overflow-y-auto" role="dialog" aria-modal="true" aria-labelledby="set-password-title">
      <div className="w-full max-w-sm rounded-2xl border border-accent/30 bg-surface p-5 space-y-3 wf-rise">
        <div className="flex items-center gap-3">
          <span className="w-10 h-10 rounded-full bg-accent/10 text-accent flex items-center justify-center flex-shrink-0"><KeyRound className="w-5 h-5" /></span>
          <div className="min-w-0">
            <h2 id="set-password-title" className="text-base font-black text-white leading-tight">Set a password to keep your program</h2>
            <p className="text-xs text-text-secondary mt-0.5 break-words">You sign in with {user.email ?? 'your email'} and this password.</p>
          </div>
        </div>
        {sent ? (
          <>
            <p className="text-sm text-text-secondary">We emailed a link to {user.email}. Open it to choose your password.</p>
            <button type="button" onClick={notNow} className="w-full min-h-[48px] rounded-xl bg-gradient-accent text-black text-sm font-black">OK</button>
          </>
        ) : (
          <form onSubmit={(e) => { e.preventDefault(); void save(); }} className="space-y-3">
            {/* The email as a username field, so the phone's password manager saves the pair. */}
            <input type="email" name="username" autoComplete="username" value={user.email ?? ''} readOnly hidden />
            <div className="relative">
              <input
                type={show ? 'text' : 'password'} value={pw} onChange={(e) => { setPw(e.target.value); setMsg(null); }}
                placeholder="8+ characters" autoComplete="new-password" aria-label="New password"
                className="w-full bg-background border border-white/10 rounded-xl pl-3 pr-12 py-3 text-white text-base placeholder:text-text-tertiary focus:outline-none focus:border-accent/50"
              />
              <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? 'Hide password' : 'Show password'} className="absolute inset-y-0 right-0 px-3 flex items-center text-text-tertiary">
                {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {msg && <p className="text-xs text-red-400" role="alert">{msg}</p>}
            <button type="submit" disabled={busy} className="w-full min-h-[48px] rounded-xl bg-gradient-accent text-black text-sm font-black flex items-center justify-center gap-2 disabled:opacity-60">
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Save password'}
            </button>
            <button type="button" onClick={notNow} disabled={busy} className="w-full min-h-[40px] text-xs font-semibold text-text-secondary">Later</button>
          </form>
        )}
      </div>
    </div>
  );
}
