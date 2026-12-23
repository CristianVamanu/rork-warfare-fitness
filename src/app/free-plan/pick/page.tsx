import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getSystemConfig } from '@/lib/firestore';
import { getAdminApp, getAdminDb } from '@/lib/firebase-admin';
import { freePlanConfig, offerPath } from '@/lib/freePlan';
import { MOCK_PROGRAMS } from '@/lib/programs';
import { pickCard, pickOrder } from '@/lib/freePlanPick';
import type { Program } from '@/types';
import { PickSwipe } from './PickSwipe';
import s from '@/components/public/swipe.module.css';

export const dynamic = 'force-dynamic';

/**
 * The chooser: every program on offer, one tap each to its own page.
 *
 * This is the link for an organic post — "here's a free week, pick your
 * program" — where the reader has not yet been told which program the
 * post is about. Paid ads skip it and land on the single-program page,
 * because an ad has already made the choice. Two links, two jobs.
 *
 * One screen: swipe the cards, press the button, leave an email. The form is
 * the same sign-up the single-program pages use.
 */

/** The same wordmark the public header shows. */
const WORDMARK = '/brand/logo-wf-600.webp';
const DAYS_WORD: Record<number, string> = { 7: 'seven days', 14: 'two weeks', 30: 'thirty days' };

async function load() {
  const cfg = (await getSystemConfig().catch(() => null)) as Record<string, unknown> | null;
  const plan = freePlanConfig(cfg as { freePlan?: Record<string, unknown> } | null);
  if (!plan.enabled) return null;

  type Card = Pick<Program, 'id' | 'name' | 'daysPerWeek' | 'level' | 'goal' | 'targetGender' | 'imageUrl'>;
  const byId = new Map<string, Card>();
  const app = getAdminApp();
  if (app) {
    const db = getAdminDb(app);
    const snaps = await db.getAll(...plan.offers.map((o) => db.collection('programs').doc(o.id))).catch(() => []);
    for (const d of snaps) if (d.exists) byId.set(d.id, { ...(d.data() as Program), id: d.id });
  }
  for (const o of plan.offers) {
    if (!byId.has(o.id)) {
      const m = MOCK_PROGRAMS.find((p) => p.id === o.id);
      if (m) byId.set(o.id, m);
    }
  }
  const programs = [plan.programId, ...plan.offers.map((o) => o.id).filter((id) => id !== plan.programId)]
    .map((id) => byId.get(id)).filter((p): p is Card => Boolean(p));
  if (programs.length === 0) return null;
  return { cfg, plan, programs };
}

export async function generateMetadata(): Promise<Metadata> {
  const data = await load();
  if (!data) return { title: 'Free plan', robots: { index: false } };
  const title = `Pick your free ${DAYS_WORD[data.plan.days] ?? `${data.plan.days} days`} of training`;
  const description = 'Choose a program. One real session lands in your inbox every morning. No account, no card.';
  return { title, description, alternates: { canonical: '/free-plan/pick' }, openGraph: { title, description, images: ['/og-share.jpg'] } };
}

export default async function PickPage() {
  const data = await load();
  if (!data) notFound();
  const { cfg, plan, programs } = data;
  const appName = (cfg?.appName as string) || 'Warfare Fitness';

  return (
    <>
      <PickSwipe
        cards={pickOrder(programs).map((p) => pickCard(p, offerPath(p)))}
        days={plan.days}
        appName={appName}
        logoUrl={WORDMARK}
      />
      <footer className={s.legal}>
        <p>
          {appName} is not affiliated with, endorsed by, or connected to any armed force or government. Programs are
          general fitness programs inspired by military training; they are not official selection preparation.
        </p>
      </footer>
    </>
  );
}
