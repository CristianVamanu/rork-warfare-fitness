import type { Metadata } from 'next';
import { getSystemConfig } from '@/lib/firestore';
import { freePlanConfig, offerSlug } from '@/lib/freePlan';
import { CallClient } from './CallClient';

export const dynamic = 'force-dynamic';

/**
 * warfarefitness.com/call: the phone rings and the caller is you, one year
 * from now. He talks, the line drops, he comes back, then sends a training log
 * whose answers end on one of the free week programs. The link for bios and
 * Stories. Not for search results.
 */
export const metadata: Metadata = {
  title: 'Missed call from you | Warfare Fitness',
  description: 'Someone has been trying to reach you.',
  robots: { index: false, follow: false },
  openGraph: { title: 'Missed call from you', description: 'Someone has been trying to reach you.', images: ['/call/back.jpg'] },
};

export default async function CallPage() {
  const cfg = await getSystemConfig().catch(() => null);
  const plan = freePlanConfig(cfg as Parameters<typeof freePlanConfig>[0]);
  return <CallClient open={plan.enabled ? plan.offers.map(offerSlug) : []} days={plan.days} chooser={plan.enabled ? '/free-plan/pick' : '/programs'} />;
}
