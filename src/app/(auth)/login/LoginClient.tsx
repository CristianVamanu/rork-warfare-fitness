'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import toast from 'react-hot-toast';
import { Mail, Lock, Eye, EyeOff, Loader2, ArrowRight } from 'lucide-react';
import { signIn, signOut } from '@/lib/auth';
import { getUserDoc } from '@/lib/firestore';
import { getTrustedDevice } from '@/lib/twoFactor';
import { isMfaRequiredError, totpChallengeFrom, resolveTotpSignIn, mfaErrorMessage, type TotpChallenge } from '@/lib/mfa';
import { authErrorMessage } from '@/lib/authErrors';
import { consumeCheckoutIntent } from '@/lib/checkoutMode';
import type { User } from 'firebase/auth';

const schema = z.object({
  email: z.string().email('Invalid email'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

type FormData = z.infer<typeof schema>;

export default function LoginClient({
  initialAppName,
}: {
  initialAppName: string;
  // No longer used — the logo box now always shows the animated brand-mark
  // video (same as the landing page hero), not the admin-configured static
  // logo. Kept in the props type so page.tsx doesn't need touching too.
  initialLogoUrl: string | null;
}) {
  const router = useRouter();
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  // Native Firebase MFA: when the account has an authenticator app enrolled,
  // signInWithEmailAndPassword throws auth/multi-factor-auth-required and
  // hands back a resolver. The password was correct; we now need the code.
  // Firebase itself refuses to issue a token until it is supplied — this is
  // what makes it unbypassable, unlike the legacy email-code flag.
  const [totpChallenge, setTotpChallenge] = useState<TotpChallenge | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [appName] = useState(initialAppName);

  // Firebase's action handler sends the member here after confirming their
  // address (see generateEmailVerificationLink's continueUrl). It's nearly
  // always the default browser rather than the PWA they signed up in, so
  // there's no session and they land on a plain login form with no sign
  // anything happened — which reads as "the link didn't work". Read from
  // window rather than useSearchParams to keep this page off a Suspense
  // boundary it doesn't otherwise need.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('verified') === '1') {
      toast.success('Email confirmed. Sign in to start your trial.', { duration: 6000 });
    } else if (params.get('emailChanged') === '1') {
      // Changing an address through the Admin SDK invalidates the session, so
      // the member arrives here signed out. Landing on a bare login form with
      // no explanation reads as "something went wrong" — it didn't.
      toast.success(
        params.get('code') === '0'
          ? 'Email updated. Sign in with your new address, then tap “Send code”.'
          : 'Email updated. Sign in with your new address — your code is on its way.',
        { duration: 8000 },
      );
    } else {
      return;
    }
    // Drop the param so a refresh doesn't repeat the toast.
    window.history.replaceState({}, '', window.location.pathname);
  }, []);

  const { register, handleSubmit, formState: { errors } } = useForm<FormData>({
    resolver: zodResolver(schema),
  });

  const onSubmit = async (data: FormData) => {
    setLoading(true);
    try {
      let user: User;
      try {
        user = await signIn(data.email, data.password);
      } catch (signInErr) {
        if (isMfaRequiredError(signInErr)) {
          const challenge = totpChallengeFrom(signInErr);
          if (!challenge) {
            toast.error('This account requires a second factor this app does not support.', { duration: 8000 });
            return;
          }
          setTotpChallenge(challenge);
          return; // the code form below takes over; finishTotp() completes sign-in
        }
        throw signInErr;
      }
      await afterSignIn(user);
    } catch (err: unknown) {
      const e = err as Error & { code?: string };
      console.error('[Login] Sign-in FAILED:', {
        code: e?.code,
        message: e?.message,
        stack: e?.stack,
      });
      // The raw code/message is in the console.error above; the toast gets
      // a sentence a person can act on (authErrorMessage falls back to the
      // raw text for anything it does not recognise, so nothing is hidden).
      toast.error(authErrorMessage(err), { duration: 6000 });
    } finally {
      setLoading(false);
    }
  };

  const finishTotp = async () => {
    if (!totpChallenge) return;
    if (!/^\d{6}$/.test(totpCode.replace(/\s+/g, ''))) { toast.error('Enter the 6-digit code from your app.'); return; }
    setLoading(true);
    try {
      const user = await resolveTotpSignIn(totpChallenge, totpCode);
      setTotpChallenge(null);
      setTotpCode('');
      await afterSignIn(user);
    } catch (err) {
      toast.error(mfaErrorMessage(err), { duration: 7000 });
    } finally {
      setLoading(false);
    }
  };

  // Everything that used to follow signIn() — the legacy email-code check
  // and the dashboard redirect — unchanged, just callable from both paths.
  const afterSignIn = async (user: User) => {
    try {
      // Ask the server whether this account needs a code — either it
      // doesn't have 2FA on at all, or this exact browser was already
      // remembered from a previous verification. Either way skips straight
      // to the dashboard; otherwise a code has just been emailed and the
      // verify screen takes over.
      let twoFaCheckFailed = false;
      try {
        const idToken = await user.getIdToken();
        const trusted = getTrustedDevice(user.uid);
        const res = await fetch('/api/auth/2fa/login-check', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
          body: JSON.stringify(trusted ?? {}),
        });
        const body = await res.json().catch(() => ({}));
        // login-check just set (or cleared) this account's tfaPending
        // custom claim server-side — force-refreshing here picks that up
        // before the next Firestore call, which is what actually enforces
        // 2FA (see firestore.rules' notTfaPending()), not just this redirect.
        await user.getIdToken(true).catch(() => {});
        if (res.ok && body.required) {
          router.replace('/verify-2fa');
          return;
        }
        // A non-ok response means we do NOT know whether this account
        // needed a code — login-check sets the tfaPending claim as its last
        // step, so an error anywhere before that leaves 2FA silently
        // skipped with no pending marker for AppLayout to catch either.
        if (!res.ok) twoFaCheckFailed = true;
      } catch (twoFaErr) {
        console.error('[Login] 2FA check failed:', twoFaErr);
        twoFaCheckFailed = true;
      }

      // Failing OPEN here defeated the whole feature: any transient error in
      // the 2FA check handed out a fully-authenticated session with no code
      // ever requested. Fail closed instead — but only for accounts that
      // actually have 2FA enabled, so an outage in this check can't lock out
      // the entire (mostly non-2FA) user base. If we can't even read the
      // profile to tell, assume the stricter case.
      if (twoFaCheckFailed) {
        let requires2fa = true;
        try {
          const snap = await getUserDoc(user.uid) as { twoFactorEnabled?: boolean } | null;
          requires2fa = snap?.twoFactorEnabled === true;
        } catch {
          // Couldn't determine — treat as protected rather than waving through.
        }
        if (requires2fa) {
          await signOut().catch(() => {});
          toast.error("We couldn't send your two-factor code. Please try signing in again.", { duration: 8000 });
          return;
        }
      }
      // A checkout interrupted by the sign-in gate is resumed; otherwise home.
      router.replace(consumeCheckoutIntent() ?? '/dashboard');
    } catch (err: unknown) {
      const e = err as Error & { code?: string };
      console.error('[Login] Sign-in FAILED:', {
        code: e?.code,
        message: e?.message,
        stack: e?.stack,
      });
      // The raw code/message is in the console.error above; the toast gets
      // a sentence a person can act on (authErrorMessage falls back to the
      // raw text for anything it does not recognise, so nothing is hidden).
      toast.error(authErrorMessage(err), { duration: 6000 });
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
    {/* Outside the animated wrapper: a transformed parent would trap the
        fixed backdrop inside the form's own box instead of the screen. */}
    <div aria-hidden="true" className="wfl-bg">
      <div className="wfl-mtn" />
      <div className="wfl-haze" />
      <div className="wfl-fade" />
    </div>
    <div className="wf-rise wfl">
      <Link href="/" className="block mx-auto w-[200px] max-w-[64%] mb-[clamp(28px,9dvh,84px)]" aria-label={appName}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/logo-wf.webp" alt={appName} width={920} height={155} className="w-full h-auto" />
      </Link>

      <div className="wfl-card">
        {totpChallenge ? (
          <form onSubmit={(e) => { e.preventDefault(); finishTotp(); }} className="space-y-4">
            <div>
              <h2 className="text-lg font-bold text-white">Enter your authenticator code</h2>
              <p className="text-sm text-[#A9A9B2] mt-1">Open your authenticator app and enter the 6-digit code for {appName}.</p>
            </div>
            <label className="block">
              <span className="text-xs text-[#8A8A93]">6-digit code</span>
              <input
                autoFocus
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]*"
                maxLength={7}
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                className="wfl-input text-xl font-bold tracking-[0.3em] text-center !pl-4"
                placeholder="000000"
              />
            </label>
            <button type="submit" className="wfl-btn" disabled={loading || totpCode.replace(/\s+/g, '').length !== 6} aria-busy={loading || undefined}>
              {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Verify'}
            </button>
            <button type="button" onClick={() => { setTotpChallenge(null); setTotpCode(''); }} className="w-full text-xs text-[#A9A9B2] hover:text-white">
              Use a different account
            </button>
          </form>
        ) : (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-3" noValidate>
          <div className="text-center pb-2">
            <h1 className="text-[26px] leading-tight font-black text-white">Log In</h1>
            <p className="text-sm text-[#B4B4BC] mt-1">Discipline builds freedom.</p>
          </div>
          <div>
            <label className="wfl-field">
              <span className="sr-only">Email</span>
              <Mail className="wfl-icon" aria-hidden="true" />
              <input
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                placeholder="Email"
                aria-invalid={!!errors.email || undefined}
                className="wfl-input"
                {...register('email')}
              />
            </label>
            {errors.email?.message && <p className="wfl-error">{errors.email.message}</p>}
          </div>
          <div>
            <label className="wfl-field">
              <span className="sr-only">Password</span>
              <Lock className="wfl-icon" aria-hidden="true" />
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="Password"
                aria-invalid={!!errors.password || undefined}
                className="wfl-input !pr-12"
                {...register('password')}
              />
              <button type="button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? 'Hide password' : 'Show password'} className="absolute inset-y-0 right-0 w-12 flex items-center justify-center text-[#8A8A93] hover:text-white">
                {showPassword ? <EyeOff className="w-[18px] h-[18px]" /> : <Eye className="w-[18px] h-[18px]" />}
              </button>
            </label>
            {errors.password?.message && <p className="wfl-error">{errors.password.message}</p>}
          </div>

          <div className="flex justify-end pt-0.5">
            <Link href="/forgot-password" className="text-[13px] font-semibold text-[#F5B544] hover:underline">
              Forgot password?
            </Link>
          </div>

          <button type="submit" className="wfl-btn" disabled={loading} aria-busy={loading || undefined}>
            {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : <>Sign In <ArrowRight className="w-[18px] h-[18px] ml-2" strokeWidth={2.5} /></>}
          </button>
        </form>
        )}
      </div>

      <p className="text-center text-sm text-[#A9A9B2] mt-7">
        New here?{' '}
        <Link href="/onboarding" className="text-[#F5B544] font-semibold underline underline-offset-4 decoration-[#F5B544]/50">
          Create account
        </Link>
      </p>

      <style>{WFL_CSS}</style>
    </div>
    </>
  );
}

/** Styles for this screen only (matte black, gunmetal, metallic gold). */
const WFL_CSS = `
.wfl-bg{position:fixed;inset:0;z-index:-1;overflow:hidden;background:#050505;pointer-events:none}
.wfl-mtn{position:absolute;inset:0 0 auto 0;height:62%;background:url(/home/mountain.webp) 84% 38%/auto 118% no-repeat;opacity:.95;
  -webkit-mask-image:linear-gradient(180deg,#000 55%,transparent);mask-image:linear-gradient(180deg,#000 55%,transparent)}
.wfl-haze{position:absolute;inset:0;background:
  radial-gradient(70% 34% at 50% 20%,rgba(245,166,35,.30),transparent 70%),
  radial-gradient(60% 30% at 85% 30%,rgba(245,166,35,.16),transparent 70%)}
.wfl-fade{position:absolute;inset:0;background:linear-gradient(180deg,rgba(5,5,5,.25) 0%,rgba(5,5,5,0) 22%,rgba(5,5,5,.55) 58%,#050505 82%)}
.wfl-rule{display:block;width:44px;height:2px;margin:14px auto 0;border-radius:2px;
  background:linear-gradient(90deg,#B9791A,#FFD27A,#B9791A);box-shadow:0 0 10px rgba(245,166,35,.5)}
.wfl-card{position:relative;padding:24px 18px 22px;border-radius:24px;
  background:linear-gradient(180deg,rgba(22,20,18,.62),rgba(8,8,10,.74));
  -webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);
  border:1px solid rgba(245,166,35,.38);
  box-shadow:0 0 0 1px rgba(255,255,255,.03) inset,0 0 38px -10px rgba(245,166,35,.32),0 24px 50px -24px #000}
.wfl-field{position:relative;display:block}
.wfl-icon{position:absolute;left:16px;top:50%;transform:translateY(-50%);width:18px;height:18px;color:#B8B8C0;pointer-events:none}
.wfl-input{width:100%;height:54px;padding:0 16px 0 46px;border-radius:14px;color:#fff;font-size:16px;
  background:rgba(8,8,10,.85);border:1px solid rgba(255,255,255,.10);outline:none;
  transition:border-color .15s,box-shadow .15s}
.wfl-input::placeholder{color:#7C7C86}
.wfl-input:focus{border-color:rgba(245,166,35,.65);box-shadow:0 0 0 3px rgba(245,166,35,.14)}
.wfl-input[aria-invalid="true"]{border-color:rgba(248,113,113,.7)}
.wfl-input:-webkit-autofill{-webkit-text-fill-color:#fff;box-shadow:0 0 0 1000px #0a0a0c inset;caret-color:#fff}
.wfl-error{margin:6px 4px 0;font-size:12px;color:#F87171}
.wfl-btn{display:flex;align-items:center;justify-content:center;width:100%;height:56px;margin-top:6px;border-radius:999px;
  font-size:17px;font-weight:800;color:#141006;
  background:linear-gradient(180deg,#FFD27A 0%,#F5A623 48%,#C9821A 100%);
  border:1px solid rgba(255,226,160,.85);
  box-shadow:0 0 0 1px rgba(245,166,35,.35),0 0 26px rgba(245,166,35,.45),0 10px 24px -10px rgba(245,166,35,.6),inset 0 1px 0 rgba(255,255,255,.55);
  transition:transform .1s,filter .15s}
.wfl-btn:hover{filter:brightness(1.06)}
.wfl-btn:active{transform:scale(.985)}
.wfl-btn:disabled{opacity:.6}
.wfl-btn:focus-visible,.wfl a:focus-visible{outline:2px solid #FFD27A;outline-offset:3px}
@media (max-height:640px){.wfl .mt-9{margin-top:20px}}
@media (prefers-reduced-motion:reduce){.wfl-btn{transition:none}}
`;
