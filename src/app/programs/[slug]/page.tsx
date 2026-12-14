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

  // The gender picker IS the call to action: one tap starts the quiz with that answer already filled in.
  const Picker: React.FC<{ where: 'hero' | 'final' }> = ({ where }) => (
    <div className="mt-6 grid grid-cols-2 gap-3 sm:gap-5 max-w-[640px] mx-auto">
      {(['male', 'female'] as const).map((sex) => (
        <ProgramCta key={sex} href={withSex(sex)} placement={`${where}-${sex}`} program={program.id}
          className="group relative block pl-card">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/home/hero-${sex}-signature.webp`} alt={sex === 'male' ? 'Male athlete' : 'Female athlete'}
            {...(where === 'hero' ? { fetchPriority: 'high' as const } : { loading: 'lazy' as const })}
            className="w-full aspect-[5/6] object-cover object-[57%_0%] group-hover:scale-[1.03] transition-transform duration-500" />
          <span className="wx-cta !flex !justify-between !h-[50px] sm:!h-[58px] m-2 sm:m-3 !px-4 sm:!px-5">
            <span className="pl-h text-[18px] sm:text-[22px]">{sex === 'male' ? 'Male' : 'Female'}</span>
            <span className="w-8 h-8 rounded-full bg-[#140a00] text-[#FFB43A] flex items-center justify-center"><ArrowRight className="w-4 h-4" /></span>
          </span>
        </ProgramCta>
      ))}
    </div>
  );

  return (
    <div className="pl relative isolate min-h-screen text-[#F5F5F5] overflow-x-hidden">
      <div className="pl-hero-bg" aria-hidden>
        <picture><source media="(min-width: 1024px)" srcSet="/landing/hero-battlefield.webp" /><img src="/landing/hero-mobile.webp" alt="" /></picture>
      </div>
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
        {/* 1 — HERO: name, three facts, pick gender to start */}
        <section id="start" className={`max-w-4xl mx-auto px-4 ${adMode ? 'pt-1 sm:pt-4' : 'pt-8 sm:pt-14'} pb-12 text-center scroll-mt-20`}>
          {referrerName && (
            <p className="inline-flex items-center gap-2 text-sm font-semibold text-[#F5A623] bg-[#F5A623]/10 border border-[#F5A623]/25 rounded px-3 py-1.5 mb-4">
              <Users className="w-3.5 h-3.5" /> {referrerName} is training on this — join them
            </p>
          )}
          <p className="wx-eyebrow !text-[13px]">{goalTag} program</p>
          <h1 className={`${head} text-[50px] sm:text-[84px] mt-2`}>{nameLead && <span className="pl-w">{nameLead} </span>}<span className="wx-o">{nameLast}</span></h1>
          {!adMode && <p className="text-[15px] sm:text-[17px] text-[#BDBDBD] mt-3 max-w-[560px] mx-auto leading-relaxed">{m.hook}</p>}
          <p className="mt-4 wf-cond font-bold uppercase tracking-[.08em] text-[15px] sm:text-[17px] text-white [text-shadow:0_1px_8px_rgba(0,0,0,.9)]">
            {facts.map((f, i) => <span key={f.u}>{i > 0 && <span className="text-[#F5A623] mx-2">•</span>}{f.v} {f.u}</span>)}
          </p>
          <p className={`${head} text-[20px] sm:text-[28px] text-white ${adMode ? 'mt-5' : 'mt-8'}`}>Select your <span className="wx-o">gender</span> to start</p>
          <Picker where="hero" />
          <p className="mt-5 flex items-start justify-center gap-2 text-[13px] text-[#8f8f8f] max-w-[520px] mx-auto">
            <ShieldCheck className="w-4 h-4 text-[#F5A623] shrink-0 mt-0.5" /><span>1-minute quiz, then your plan. {terms.disclosure}</span>
          </p>
        </section>

        {/* 2 — WHAT YOU GET */}
        <section className="px-3 sm:px-5">
          <div className="pl-panel max-w-5xl mx-auto px-5 sm:px-10 py-10 sm:py-14 grid md:grid-cols-2 gap-10 items-center">
            <div>
              <h2 className={`${head} text-[34px] sm:text-[46px] text-white`}>What you <span className="wx-o">get</span></h2>
              <ul className="mt-6 space-y-3.5">
                {included.map((t) => <li key={t} className="flex gap-3 text-[16px] text-[#E5E5E5]"><Check className="pl-tick" />{t}</li>)}
              </ul>
              <div className="mt-8 grid grid-cols-3 rounded-2xl border border-[rgb(var(--accent-light-rgb)/.3)] divide-x divide-white/10 text-center">
                {facts.map((f) => <div key={f.u} className="py-4"><p className={`${head} text-[30px] sm:text-[38px] text-white`}>{f.v}</p><p className="wf-cond font-bold uppercase tracking-[.1em] text-[12px] text-[#F5A623]">{f.u}</p></div>)}
              </div>
            </div>
            <div className="mx-auto w-[230px] sm:w-[270px] aspect-[9/19] rounded-[2.2rem] border-[7px] border-[#1b1b1b] bg-black overflow-hidden shadow-[0_30px_80px_rgba(0,0,0,.8)]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/landing/app-set.webp" alt="Warfare Fitness app — logging a set" loading="lazy" className="w-full h-full object-cover object-top" />
            </div>
          </div>
        </section>

        {/* 3 — THE PLAN + WHAT YOU NEED */}
        <section className="max-w-5xl mx-auto px-5 py-14 sm:py-20 grid md:grid-cols-2 gap-10">
          {m.phases.length > 0 && (
            <div>
              <h2 className={`${head} text-[34px] sm:text-[46px] text-white`}>The <span className="wx-o">plan</span></h2>
              <ol className="mt-6 space-y-3">
                {m.phases.map((ph, i) => (
                  <li key={i} className="flex items-center gap-4 rounded-2xl border border-[rgb(var(--accent-light-rgb)/.3)] bg-[linear-gradient(180deg,rgba(22,18,14,.96),rgba(10,9,8,.98))] px-4 py-3.5">
                    <span className={`${head} text-[26px] wx-o w-8`}>{i + 1}</span>
                    <span><span className={`${head} text-[19px] text-white block`}>{ph.label.replace(/^Phase \d+:\s*/i, '')}</span><span className="text-[13.5px] text-[#A3A3A3]">{ph.weeks}</span></span>
                  </li>
                ))}
              </ol>
            </div>
          )}
          <div>
            <h2 className={`${head} text-[34px] sm:text-[46px] text-white`}>What you <span className="wx-o">need</span></h2>
            <ul className="mt-6 space-y-3">
              {m.equipment.map((e) => <li key={e} className="flex gap-3 text-[16px] text-[#E5E5E5]"><Check className="pl-tick" />{e}</li>)}
            </ul>
            <p className="mt-6 text-[15px] text-[#A3A3A3]">{lengthLabel(program)}. {m.sessionsLine}. {m.rhythm.trainingDays} training days and {m.rhythm.restDays} rest days each week.</p>
          </div>
        </section>

        {/* 4 — SECOND PICKER */}
        <section className="px-3 sm:px-5">
          <div className="pl-panel max-w-4xl mx-auto px-4 py-10 sm:py-14 text-center">
            <h2 className={`${head} text-[36px] sm:text-[54px] text-white`}>Start {shortName} <span className="wx-o">today</span></h2>
            <p className={`${head} text-[18px] sm:text-[24px] text-white mt-3`}>Select your <span className="wx-o">gender</span> to start</p>
            <Picker where="final" />
            <p className="mt-5 text-[13px] text-[#8f8f8f]">{terms.disclosure}</p>
          </div>
        </section>

        {/* 5 — FAQ */}
        <section className="max-w-3xl mx-auto px-5 py-14 sm:py-20">
          <h2 className={`${head} text-[34px] sm:text-[46px] text-white text-center`}>Questions</h2>
          <div className="mt-8 space-y-3">
            {m.faq.map((f, i) => <ProgramFaqItem key={i} q={f.q} a={f.a} program={program.id} index={i} />)}
          </div>
        </section>

        {/* 6 — SIMILAR PROGRAMS */}
        {!adMode && related.length > 0 && (
          <section className="max-w-6xl mx-auto px-5 pb-32 lg:pb-24">
            <div className="flex items-end justify-between gap-4">
              <h2 className={`${head} text-[30px] sm:text-[40px] text-white`}>Similar programs</h2>
              <Link href="/programs" className="text-sm text-[#F5A623] hover:underline shrink-0 mb-1">View all programs</Link>
            </div>
            <div className="grid gap-5 sm:grid-cols-3 mt-8">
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
