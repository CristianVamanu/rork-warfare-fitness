import type { Metadata } from 'next';
import { lengthLabel, cycleWeeksOf } from '@/lib/programLength';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Check, Users, ArrowRight, ShieldCheck } from 'lucide-react';
import { ProgramCta, ProgramFaqItem } from '@/components/public/ProgramLandingClient';
import { getPublicPrograms, getPublicProgramBySlug } from '@/lib/publicPrograms';
import { buildProgramMarketing } from '@/lib/programMarketing';
import { getPublicBranding, getPublicTrialTerms } from '@/lib/publicBranding';
import { PublicNav } from '@/components/public/PublicNav';
import { PublicFooter } from '@/components/public/PublicFooter';
import { Reveal } from '@/components/public/Reveal';
import { ProgramCard } from '@/components/public/ProgramCard';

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

  // Both CTAs on this page carry the code through to signup — dropping it
  // here is how a click on a shared link would silently stop crediting the
  // sharer, with nothing about the page looking any different to notice it.
  const onboardingHref = `/onboarding?programId=${program.id}${ref ? `&ref=${encodeURIComponent(ref)}` : ''}`;

  const [all, brand, terms] = await Promise.all([
    getPublicPrograms(),
    getPublicBranding(),
    getPublicTrialTerms(),
  ]);
  const m = buildProgramMarketing(program, terms.disclosure);
  // Short name for buttons: "Burn Ops", not the full "Burn Ops: 90-Day Fat Loss Protocol".
  const shortName = m.headline.split(':')[0].trim();
  const related = all.filter((p) => p.slug !== slug && p.goal === program.goal).slice(0, 3);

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

  const ongoing = program.ongoing === true;
  const weeksN = ongoing ? cycleWeeksOf(program) ?? 1 : program.weeks;
  const GOAL_TAG: Record<string, string> = { hypertrophy: 'Build muscle', strength: 'Get stronger', 'weight-loss': 'Burn fat', endurance: 'Build endurance', general: 'Get fit' };
  const goalTag = GOAL_TAG[program.goal] ?? GOAL_TAG.general;
  const facts = [
    { v: ongoing ? `${weeksN}-week` : `${program.weeks}`, u: ongoing ? 'cycle' : 'weeks' },
    { v: `${m.rhythm.trainingDays}`, u: 'days / week' },
    { v: m.ongoing ? `${program.daysPerWeek}` : `${m.totalSessions}`, u: m.ongoing ? 'sessions / week' : 'sessions' },
  ];
  const included = [
    'Every session written out, in order',
    'Weights and reps that progress as you hit your targets',
    'Calorie and macro targets for your body and goal',
    'Swap any exercise when equipment is taken',
  ];
  // The quiz skips its goal question for visitors from this page. This is only the starting goal:
  // onboarding then sets it from the weight they want to reach (see lib/goalFromWeight).
  const QUIZ_GOAL: Record<string, string> = { hypertrophy: 'build-muscle', strength: 'strength', 'weight-loss': 'lose-fat', endurance: 'military-prep' };
  const quizGoal = QUIZ_GOAL[program.goal] ?? 'recomposition';
  const withSex = (sex: 'male' | 'female') => `${onboardingHref}&sex=${sex}&goal=${quizGoal}`;
  const head = 'pl-h';
  const btn = 'wx-cta';
  // Homepage headline treatment: the last word in orange, the rest in white.
  const nameWords = shortName.split(' ');
  const nameLead = nameWords.length > 1 ? nameWords.slice(0, -1).join(' ') : '';
  const nameLast = nameWords[nameWords.length - 1];

  // Each goal gets its own photo, so programs stop sharing one hero image.
  const GOAL_ART: Record<string, string> = { hypertrophy: '/landing/card-training.webp', strength: '/training/strength-f.webp', 'weight-loss': '/training/endurance-m.webp', endurance: '/training/endurance-f.webp', general: '/training/general-m.webp' };
  const art = GOAL_ART[program.goal] ?? GOAL_ART.general;
  const level = program.level.charAt(0).toUpperCase() + program.level.slice(1);

  // The sex choice IS the call to action: one tap starts the quiz with that answer filled in.
  const Picker: React.FC<{ where: 'hero' | 'final' }> = ({ where }) => (
    <div className="pg-pick">
      {(['male', 'female'] as const).map((sex) => (
        <ProgramCta key={sex} href={withSex(sex)} placement={`${where}-${sex}`} program={program.id} className="pg-pick-btn">
          <span>I&apos;m {sex}</span><ArrowRight aria-hidden />
        </ProgramCta>
      ))}
    </div>
  );
  const H2: React.FC<{ eyebrow: string; a: string; b: string }> = ({ eyebrow, a, b }) => (
    <header className="pg-head"><p className="wx-eyebrow">{eyebrow}</p><h2 className="pl-h pg-h2">{a} <span className="wx-o">{b}</span></h2></header>
  );

  return (
    <div className="pl pg relative isolate min-h-screen text-[#F5F5F5] overflow-x-hidden">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      {adMode ? (
        <div className="max-w-5xl mx-auto px-5 py-5 flex justify-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/logo-wf.webp" alt={brand.appName} width={920} height={155} className="w-auto" style={{ height: 28 }} />
        </div>
      ) : (
        <PublicNav programs={all.map((p) => ({ name: p.name, slug: p.slug }))} logoUrl={brand.logoUrl} appName={brand.appName} />
      )}

      <main>
        {/* 1 — HERO: what it is, the numbers, start */}
        <section id="start" className="pg-hero scroll-mt-20">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={art} alt="" aria-hidden className="pg-hero-art" fetchPriority="high" />
          <div className="pg-wrap pg-hero-in">
            {referrerName && (
              <p className="pg-ref"><Users className="w-4 h-4" /> {referrerName} is training on this. Join them.</p>
            )}
            <div className="pg-chips"><span>{goalTag}</span><span>{level}</span><span>{lengthLabel(program)}</span></div>
            <div className="pg-title">
              {program.imageUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={program.imageUrl} alt="" aria-hidden className="pg-badge" width={120} height={120} />
              )}
              <h1 className="pl-h pg-h1">{nameLead && <span className="pl-w">{nameLead} </span>}<span className="wx-o">{nameLast}</span></h1>
            </div>
            <p className="pg-lead">{m.hook}</p>
            <dl className="pg-stats">
              {facts.map((f) => <div key={f.u}><dt>{f.v}</dt><dd>{f.u}</dd></div>)}
            </dl>
            <Picker where="hero" />
            <p className="pg-fine"><ShieldCheck aria-hidden /> <span>A 1-minute quiz sets your weights and calories. {terms.disclosure}</span></p>
          </div>
        </section>

        {/* 2 — OUTCOMES: why buy it */}
        {m.outcomes.length > 0 && (
          <section className="pg-wrap pg-sec">
            <H2 eyebrow="What you get out of it" a="By the end," b="you will" />
            <ol className="pg-outcomes">
              {m.outcomes.map((o, i) => <li key={i}><span className="pg-n">{String(i + 1).padStart(2, '0')}</span><p>{o}</p></li>)}
            </ol>
          </section>
        )}

        {/* 3 — FIT: honest about who it is for */}
        <section className="pg-wrap pg-sec">
          <H2 eyebrow="Is it for you?" a="Who this" b="is built for" />
          <div className="pg-fit">
            {m.whoFor && m.whoFor.length > m.hook.length + 20 && (
              <details className="pg-brief"><summary>Read the full program brief</summary><p>{m.whoFor}</p></details>
            )}
            <div className="pg-fit-grid">
              <div className="pg-card"><h3><Check aria-hidden /> You can start if</h3><p>{m.requirement}</p></div>
              <div className="pg-card"><h3><ShieldCheck aria-hidden /> Straight talk</h3><p>{m.honest}</p></div>
            </div>
          </div>
        </section>

        {/* 4 — STRUCTURE: how the weeks build */}
        <section className="pg-wrap pg-sec">
          <H2 eyebrow="The structure" a="How the" b="weeks build" />
          <div className="pg-week" aria-label={`${m.rhythm.trainingDays} training days and ${m.rhythm.restDays} rest days a week`}>
            {Array.from({ length: m.rhythm.trainingDays + m.rhythm.restDays }, (_, i) => (
              <span key={i} className={i < m.rhythm.trainingDays ? 'on' : ''}>{i < m.rhythm.trainingDays ? 'Train' : 'Rest'}</span>
            ))}
          </div>
          <p className="pg-body">{m.rhythm.description}</p>
          {m.phases.length > 0 && (
            <ol className="pg-phases">
              {m.phases.map((ph, i) => (
                <li key={i}><span className="pg-dot">{i + 1}</span><div><h3>{ph.label.replace(/^Phase \d+:\s*/i, '')}</h3><p>{ph.weeks}</p></div></li>
              ))}
            </ol>
          )}
        </section>

        {/* 5 — PRODUCT: what the app does for this program */}
        <section className="pg-wrap pg-sec pg-split">
          <div>
            <H2 eyebrow="Inside the app" a="Every session," b="done for you" />
            <ul className="pg-ticks">{included.map((t) => <li key={t}><Check aria-hidden />{t}</li>)}</ul>
            <h3 className="pg-h3">What you need</h3>
            <ul className="pg-ticks">{m.equipment.map((e) => <li key={e}><Check aria-hidden />{e}</li>)}</ul>
          </div>
          <div className="pg-phone">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/landing/app-set.webp" alt="Logging a set in the Warfare Fitness app" />
          </div>
        </section>

        {/* 6 — CLOSE */}
        <section className="pg-wrap pg-sec">
          <div className="pg-close">
            <h2 className="pl-h pg-h2">Start {shortName} <span className="wx-o">today</span></h2>
            <p className="pg-body">Answer a few questions and your first week is set up, with weights and calories for your body.</p>
            <Picker where="final" />
            <p className="pg-fine"><span>{terms.disclosure}</span></p>
          </div>
        </section>

        {/* 7 — FAQ */}
        <section className="pg-wrap pg-sec">
          <H2 eyebrow="Before you start" a="Your" b="questions" />
          <div className="mt-6 space-y-3">
            {m.faq.map((f, i) => <ProgramFaqItem key={i} q={f.q} a={f.a} program={program.id} index={i} />)}
          </div>
        </section>

        {/* 8 — SIMILAR */}
        {!adMode && related.length > 0 && (
          <section className="pg-wrap pg-sec pb-32 lg:pb-24">
            <div className="flex items-end justify-between gap-4">
              <h2 className="pl-h pg-h2">Similar <span className="wx-o">programs</span></h2>
              <Link href="/programs" className="text-[15px] text-[#F5A623] hover:underline shrink-0 mb-1">View all</Link>
            </div>
            <div className="grid gap-5 sm:grid-cols-3 mt-6">
              {related.map((r, i) => <Reveal key={r.slug} delay={i * 0.05}><ProgramCard p={r} /></Reveal>)}
            </div>
          </section>
        )}
      </main>

      {/* Sticky CTA on phones: jumps back to the picker */}
      <div className="lg:hidden fixed inset-x-0 bottom-0 z-40 border-t border-[rgb(var(--accent-light-rgb)/.25)] bg-[#080808]/90 backdrop-blur-md px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <ProgramCta href="#start" placement="sticky" program={program.id} className={`${btn} w-full`}>
          {terms.ctaLabel}<ArrowRight className="w-5 h-5" />
        </ProgramCta>
      </div>

      {adMode ? (
        <footer className="border-t border-white/10 px-5 pt-6 pb-28 lg:pb-8 text-center text-xs text-[#8f8f8f]">
          © {new Date().getFullYear()} {brand.appName} · <Link href="/privacy" className="hover:text-white">Privacy</Link> · <Link href="/terms" className="hover:text-white">Terms</Link>
        </footer>
      ) : (
        <PublicFooter appName={brand.appName} />
      )}
    </div>
  );
}
