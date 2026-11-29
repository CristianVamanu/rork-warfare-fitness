import { redirect } from 'next/navigation';

/** Lift challenges now live with the other challenges, under Community. */
export default function StrengthChallengesRedirect() {
  redirect('/community/challenges');
}
