'use client';

import Link from 'next/link';
import { useAuth } from '@/contexts/AuthContext';
import { Arrow } from '@/components/public/SlashNav';
import s from '@/components/public/slash.module.css';

/**
 * The one button on the public challenge page. Where it goes depends on
 * who is looking: a member opens the challenge in the app, a stranger goes
 * through onboarding with ?next= pointing back at the challenge and ?ref=
 * crediting the sharer. Rendered client-side because only the browser
 * knows which of the two it is.
 */
export function ChallengeJoinCTA({ challengeId, live, refCode }: { challengeId: string; live: boolean; refCode: string | null }) {
  const { user, loading } = useAuth();
  const inApp = `/community/challenges/${challengeId}`;
  const joinHref = `/onboarding?next=${encodeURIComponent(inApp)}${refCode ? `&ref=${encodeURIComponent(refCode)}` : ''}`;
  const loginHref = `/login?next=${encodeURIComponent(inApp)}`;

  if (loading) return <div className={`${s.cta} opacity-60`}>…</div>;

  if (user) return <Link href={inApp} className={s.cta}>{live ? 'Open the challenge' : 'See the board'} <Arrow /></Link>;
  return (
    <>
      <Link href={joinHref} className={s.cta}>{live ? 'Join and enter the challenge' : 'Join Warfare Fitness'} <Arrow /></Link>
      <p className={s.login2}>Already a member? <Link href={loginHref}>Log in</Link></p>
    </>
  );
}
