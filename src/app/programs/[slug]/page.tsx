import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { lengthAndDays } from '@/lib/programLength';
import { getPublicPrograms, getPublicProgramBySlug } from '@/lib/publicPrograms';
import { buildProgramMarketing } from '@/lib/programMarketing';
import { buildProgramFly } from '@/lib/programFly';
import { pickCard, programLight } from '@/lib/freePlanPick';
import { getPublicBranding, getPublicTrialTerms } from '@/lib/publicBranding';
import { PublicNav } from '@/components/public/PublicNav';
import { PublicFooter } from '@/components/public/PublicFooter';
import { ProgramFly } from '@/components/public/ProgramFly';

export const revalidate = 3600;

/**
 * One indexable page per program.
 *
 * Every number here is computed from the program document itself, so editing a
 * program in the admin panel updates its page in the same act. The training
 * PRESCRIPTION is deliberately absent — no exercises, sets, reps or rest. See
 * programMarketing.ts for why that costs nothing in search and protects the
 * thing people are paying for.
 */

export async function generateStaticParams() {
  try {
    const programs = await getPublicPrograms();
    return programs.map((p) => ({ slug: p.slug }));
  } catch {
    return [];
  }
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const program = await getPublicProgramBySlug(slug);
  if (!program) return { title: 'Program not found' };
  const m = buildProgramMarketing(program);
  return {
    title: m.seoTitle,
    description: m.seoDescription,
    alternates: { canonical: `/programs/${slug}` },
    openGraph: {
      title: m.seoTitle,
      description: m.seoDescription,
      type: 'article',
      images: [program.imageUrl ? { url: program.imageUrl } : '/og-share.jpg'],
    },
  };
}

export default async function ProgramPage({
  params, searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ ref?: string; ad?: string }>;
}) {
  const { slug } = await params;
  const { ref, ad } = await searchParams;
  // Ad mode (?ad=1), for links in paid ads and the Instagram bio: the same page with every exit
  // removed, so the only thing to do is start. Search visitors keep the full page.
  const adMode = ad === '1';
  const program = await getPublicProgramBySlug(slug);
  if (!program) notFound();

  // Who shared this link, if anyone — see ShareProgramButton and
  // /api/public/referrer. Resolved via the app's own deployed URL rather
  // than imported and called directly: this stays a plain fetch to a
  // public, cacheable endpoint instead of a second code path into
  // firebase-admin from inside a page render. A missing/invalid/unknown
  // code is silently absent, never an error — most visitors to this page
  // have no ?ref= at all, and that is the ordinary case, not a failure.
  const referrerName = ref
    ? await fetch(`${process.env.NEXT_PUBLIC_APP_URL ?? ''}/api/public/referrer?code=${encodeURIComponent(ref)}`, { next: { revalidate: 300 } })
        .then((r) => r.json()).then((d) => d.referrerName as string | null).catch(() => null)
    : null;

  const [all, brand, terms] = await Promise.all([
    getPublicPrograms(),
    getPublicBranding(),
    getPublicTrialTerms(),
  ]);
  const m = buildProgramMarketing(program, terms.disclosure);

  // Course + FAQPage structured data. The FAQ block is the cheapest ranking
  // win available here: it can occupy extra vertical space in results, and it
  // answers the questions people actually type.
  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'Course',
      name: program.name,
      description: program.description,
      provider: { '@type': 'Organization', name: brand.appName },
      ...(program.imageUrl ? { image: program.imageUrl } : {}),
      hasCourseInstance: {
        '@type': 'CourseInstance',
        courseMode: 'online',
        // No workload for a program with no end date.
        ...(program.ongoing === true ? {} : { courseWorkload: `P${program.weeks}W` }),
      },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: m.faq.map((f) => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: { '@type': 'Answer', text: f.a },
      })),
    },
  ];

  // The quiz skips its goal question for visitors from this page. This is only the starting goal:
  // onboarding then sets it from the weight they want to reach (see lib/goalFromWeight).
  const QUIZ_GOAL: Record<string, string> = { hypertrophy: 'build-muscle', strength: 'strength', 'weight-loss': 'lose-fat', endurance: 'military-prep' };
  // The CTA carries the referral code through to signup — dropping it here is
  // how a click on a shared link would silently stop crediting the sharer.
  const quizHref = `/onboarding?programId=${program.id}${ref ? `&ref=${encodeURIComponent(ref)}` : ''}&goal=${QUIZ_GOAL[program.goal] ?? 'recomposition'}`;
  const card = pickCard(program, `/programs/${slug}`);
  const level = program.level.charAt(0).toUpperCase() + program.level.slice(1);

  const nav = adMode ? (
    <div className="px-5 py-5 flex justify-center">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/logo-wf.webp" alt={brand.appName} width={920} height={155} className="w-auto" style={{ height: 26 }} />
    </div>
  ) : (
    <PublicNav programs={all.map((p) => ({ name: p.name, slug: p.slug }))} logoUrl={brand.logoUrl} appName={brand.appName} back={{ href: '/programs', label: 'All programs' }} />
  );

  return (
    <div className="bg-black">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <ProgramFly
        id={program.id} name={program.name} crest={program.imageUrl || null} hook={m.hook}
        facts={[level, ...lengthAndDays(program).split(' · ')]}
        requirement={m.requirement} honest={m.honest} equipment={m.equipment} faq={m.faq}
        fly={buildProgramFly(program, m)} light={programLight(card.tags)} referrerName={referrerName}
        href={quizHref} sex={program.targetGender === 'female' || program.targetGender === 'male' ? program.targetGender : null}
        ctaLabel={terms.ctaLabel} disclosure={terms.disclosure}
        today={new Date().toISOString().slice(0, 10)} nav={nav}
      />
      {adMode ? (
        <footer className="bg-black px-5 py-8 text-center text-xs text-[#8f8f8f]">
          © {new Date().getFullYear()} {brand.appName} · <Link href="/privacy" className="hover:text-white">Privacy</Link> · <Link href="/terms" className="hover:text-white">Terms</Link>
        </footer>
      ) : (
        <PublicFooter appName={brand.appName} flush />
      )}
    </div>
  );
}
