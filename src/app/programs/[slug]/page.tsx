import type { Metadata } from 'next';
import { lengthLabel, cycleWeeksOf } from '@/lib/programLength';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Check, Users, ArrowRight, ShieldCheck, CalendarDays, Layers, Repeat, Brain, ListChecks, Utensils, Shuffle, History, Trophy } from 'lucide-react';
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
  searchParams: Promise<{ ref?: string }>;
}) {
  const { slug } = await params;
  const { ref } = await searchParams;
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

  const LP = '/programs-lp';
  const goal = program.goal;
  const isAlpha = slug.startsWith('alpha-bulk');
  const ongoing = program.ongoing === true;
  const weeksN = ongoing ? cycleWeeksOf(program) ?? 1 : program.weeks;
  // Copy: Alpha Bulk uses the approved brief word for word; other programs fall back to goal-based lines until they get their own.
  const GOAL_TAG: Record<string, string> = { hypertrophy: 'Build muscle. Stay ready.', strength: 'Get stronger. Every week.', 'weight-loss': 'Strip fat. Keep your strength.', endurance: 'Go longer. Recover faster.', general: 'Be hard to kill.' };
  const C = {
    tag: isAlpha ? 'Build muscle. Stay ready.' : GOAL_TAG[goal] ?? GOAL_TAG.general,
    desc: isAlpha ? 'A 13-week hypertrophy program designed for athletes who want serious muscle growth without sacrificing their combat sports training.' : m.hook,
    whyH: isAlpha ? 'Build muscle without compromising your fight.' : `Why ${shortName}?`,
    whySub: isAlpha ? 'A smarter approach to muscle gain' : 'A smarter approach',
    whyP: isAlpha ? 'Alpha Bulk is designed for people who want to build serious muscle while maintaining the recovery capacity needed for martial arts or combat sports.' : (m.whoFor.split(/\n\s*\n/)[0] ?? '').trim(),
    benefits: [
      ['Structured volume', 'Training volume increases deliberately rather than randomly.'],
      ['Built-in recovery', isAlpha ? 'A planned structure that helps balance resistance training with combat sports.' : 'Rest days and lighter weeks are planned into the program.'],
      ['Progressive overload', 'A structured progression system that helps you keep moving forward.'],
    ] as [string, string][],
    eqH: isAlpha ? 'Built for athletes who train harder.' : 'Equipment & commitment',
    finalH: 'Your next level starts here.',
  };
  const NUM = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight'];
  const phaseDesc = (label: string) => /deload|recover/i.test(label) ? 'A planned recovery week.'
    : /found/i.test(label) ? 'Establish the foundation and build consistency.'
    : /escal/i.test(label) ? 'Progressively increase training demands.'
    : /peak|full send|intens|final/i.test(label) ? 'The final training phase.'
    : 'Each week builds on the last.';
  const PHASE_IMG = [`${LP}/phase1.webp`, `${LP}/phase2.webp`, `${LP}/phase3.webp`, `${LP}/phase4.webp`];
  const stats = [
    { icon: CalendarDays, v: ongoing ? `${weeksN}-wk` : `${program.weeks}`, u: ongoing ? 'Cycle' : 'Weeks', d: ongoing ? 'Repeating cycle.' : 'Complete training block.' },
    { icon: Layers, v: m.ongoing ? `${program.daysPerWeek}` : `${m.totalSessions}`, u: m.ongoing ? 'Sessions / wk' : 'Sessions', d: 'Every workout structured.' },
    { icon: Repeat, v: `${m.rhythm.trainingDays}`, u: 'Days / week', d: 'Training designed around recovery.' },
  ];
  const features = [
    { icon: Brain, t: 'AI-guided progression', d: 'Your load and volume progress through the app as you hit your targets.' },
    { icon: ListChecks, t: m.ongoing ? 'Structured sessions' : `${m.totalSessions} structured sessions`, d: 'Every session written out and ordered.' },
    { icon: Utensils, t: 'Personalised nutrition', d: 'Calorie and macro targets calculated for your body and goal.' },
    { icon: Shuffle, t: 'Exercise substitutions', d: 'Alternatives when equipment is unavailable or you need a modification.' },
    { icon: History, t: 'Training history', d: 'Your place in the program remembered from session to session.' },
    { icon: Trophy, t: 'Community', d: 'Community channels and the PR wall alongside other members.' },
  ];
  // Shared styles
  const metal = 'bg-[linear-gradient(180deg,#FFF4D6_0%,#F7C46A_28%,#C47A1C_55%,#6B3A0C_70%,#E8A23A_86%,#FFD58A_100%)] bg-clip-text text-transparent [filter:drop-shadow(0_2px_0_rgba(0,0,0,.6))_drop-shadow(0_10px_24px_rgba(0,0,0,.7))]';
  const btn = 'inline-flex items-center justify-center gap-2 min-h-[54px] px-7 rounded-[6px] bg-gradient-to-b from-[#FFB43A] to-[#E8941A] text-[#140a00] wf-cond shadow-[0_10px_30px_-8px_rgba(245,166,35,.8),inset_0_1px_0_rgba(255,236,190,.7)] hover:brightness-110 hover:-translate-y-0.5 transition-all';
  const btnTxt = 'font-bold uppercase tracking-[.06em] text-[18px]';
  const head = 'wf-cond font-bold uppercase tracking-[.02em] leading-[.95]';
  const SecTitle: React.FC<{ eyebrow?: string; children: React.ReactNode; center?: boolean }> = ({ eyebrow, children, center }) => (
    <div className={center ? 'text-center' : ''}>
      {eyebrow && <p className="wf-cond font-bold uppercase tracking-[.3em] text-[13px] text-[#F5A623]">{eyebrow}</p>}
      <h2 className={`${head} text-[38px] sm:text-[54px] text-[#F5F5F5] mt-2`}>{children}</h2>
      <div className={`mt-4 h-[3px] w-16 bg-[#F5A623] ${center ? 'mx-auto' : ''}`} />
    </div>
  );
  const Smoke: React.FC<{ className?: string }> = ({ className = '' }) => (
    <div aria-hidden className={`pointer-events-none absolute inset-0 ${className}`} style={{ background: 'radial-gradient(60% 40% at 20% 80%, rgba(245,166,35,.10), transparent 70%), radial-gradient(50% 35% at 85% 20%, rgba(232,148,26,.08), transparent 70%)' }} />
  );

  return (
    <div className="min-h-screen bg-[#080808] text-[#F5F5F5] overflow-x-hidden">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      {/* 1 — HERO */}
      <section className="relative isolate">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`${LP}/hero.webp`} alt={`${shortName} — athlete in a dark gym`} fetchPriority="high"
          className="absolute inset-0 -z-10 w-full h-full object-cover object-[78%_12%] sm:object-[70%_18%]" />
        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-[#080808] via-[#080808]/80 to-transparent" />
        <div className="absolute inset-0 -z-10 bg-gradient-to-t from-[#080808] via-[#080808]/10 to-[#080808]/50" />
        <PublicNav programs={all.map((p) => ({ name: p.name, slug: p.slug }))} logoUrl={brand.logoUrl} appName={brand.appName} />
        <div className="max-w-6xl mx-auto px-5 pt-6 sm:pt-14 pb-12 sm:pb-24">
          <Link href="/programs" className="text-xs text-[#A3A3A3] hover:text-white">← All programs</Link>
          <Reveal>
            <div className="max-w-[560px] mt-5">
              {referrerName && (
                <p className="inline-flex items-center gap-2 text-sm font-semibold text-[#F5A623] bg-[#F5A623]/10 border border-[#F5A623]/25 rounded px-3 py-1.5 mb-4">
                  <Users className="w-3.5 h-3.5" /> {referrerName} is training on this — join them
                </p>
              )}
              <h1 className={`wf-cond font-extrabold italic uppercase leading-[.82] text-[86px] sm:text-[150px] ${metal}`}>
                {shortName.split(' ').map((w, i) => <span key={i} className="block">{w}</span>)}
              </h1>
              <p className={`${head} text-[26px] sm:text-[34px] text-white mt-4`}>{C.tag}</p>
              <p className="text-[15px] sm:text-[17px] text-[#D4D4D4] mt-3 leading-relaxed max-w-[480px]">{C.desc}</p>
              <p className="mt-4 wf-cond font-bold uppercase tracking-[.08em] text-[16px] text-white">
                {ongoing ? `${weeksN}-week cycle` : `${program.weeks} weeks`} <span className="text-[#F5A623] mx-1.5">•</span>
                {m.ongoing ? `${program.daysPerWeek} sessions / week` : `${m.totalSessions} sessions`} <span className="text-[#F5A623] mx-1.5">•</span>
                {m.rhythm.trainingDays} days weekly
              </p>
              <div className="mt-7 flex flex-col sm:flex-row gap-3">
                <ProgramCta href={onboardingHref} placement="hero" program={program.id} className={btn}>
                  <span className={btnTxt}>{terms.ctaLabel}</span><ArrowRight className="w-5 h-5" />
                </ProgramCta>
                <a href="#phases" className="inline-flex items-center justify-center min-h-[54px] px-7 rounded-[6px] border border-white/25 bg-black/30 backdrop-blur hover:border-[#F5A623] transition-colors">
                  <span className={`${btnTxt} text-white`}>Explore the program</span>
                </a>
              </div>
              <p className="mt-4 flex items-start gap-2 text-[13px] text-[#A3A3A3] max-w-[480px]"><ShieldCheck className="w-4 h-4 text-[#F5A623] shrink-0 mt-0.5" />{terms.disclosure}</p>
            </div>
          </Reveal>
        </div>
      </section>

      <main>
        {/* 2 — STATS: one bar, three columns with dividers */}
        <section className="max-w-6xl mx-auto px-5">
          <div className="grid grid-cols-3 rounded-lg border border-white/10 bg-[#141414] divide-x divide-white/10 overflow-hidden">
            {stats.map((s) => (
              <div key={s.u} className="text-center px-2 py-6 sm:py-8">
                <s.icon className="w-6 h-6 sm:w-7 sm:h-7 text-[#F5A623] mx-auto" />
                <p className={`${head} text-[34px] sm:text-[54px] text-white mt-2`}>{s.v}</p>
                <p className="wf-cond font-bold uppercase tracking-[.14em] text-[12px] sm:text-[15px] text-[#F5A623]">{s.u}</p>
                <p className="hidden sm:block text-[14px] text-[#A3A3A3] mt-1.5">{s.d}</p>
              </div>
            ))}
          </div>
        </section>

        {/* 3 — WHY */}
        <section className="relative py-16 sm:py-24">
          <Smoke />
          <div className="relative max-w-6xl mx-auto px-5 grid lg:grid-cols-2 gap-10 items-center">
            <Reveal>
              <div className="relative">
                <div className="absolute -inset-4 bg-[#F5A623]/10 blur-3xl" />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`${LP}/why.webp`} alt="Athlete performing a heavy barbell squat" loading="lazy" className="relative w-full aspect-[16/10] object-cover rounded-lg border border-white/10" />
              </div>
            </Reveal>
            <Reveal>
              <div>
                <h2 className={`${head} text-[40px] sm:text-[56px] text-white`}>{C.whyH}</h2>
                <p className={`${head} text-[22px] sm:text-[26px] text-[#F5A623] mt-5`}>{C.whySub}</p>
                <p className="text-[16px] text-[#D4D4D4] mt-3 leading-relaxed">{C.whyP}</p>
                <div className="mt-6 divide-y divide-white/10 border-y border-white/10">
                  {C.benefits.map(([t, d], i) => (
                    <div key={t} className="flex gap-4 py-4">
                      <span className={`${head} text-[30px] text-[#F5A623] w-10 shrink-0`}>0{i + 1}</span>
                      <div><p className={`${head} text-[20px] text-white`}>{t}</p><p className="text-[14.5px] text-[#A3A3A3] mt-1">{d}</p></div>
                    </div>
                  ))}
                </div>
              </div>
            </Reveal>
          </div>
        </section>

        {/* 4 — PHASES */}
        {m.phases.length > 0 && (
          <section id="phases" className="relative py-16 sm:py-24 bg-gradient-to-b from-[#080808] via-[#100c07] to-[#080808] scroll-mt-16">
            <div className="max-w-6xl mx-auto px-5">
              <SecTitle center eyebrow="The plan">{ongoing ? `${weeksN}-week cycle.` : `${program.weeks} weeks.`} {NUM[m.phases.length] ?? m.phases.length} phases. One mission.</SecTitle>
              {/* timeline */}
              <div className="mt-12 relative hidden sm:block">
                <div className="absolute left-[12.5%] right-[12.5%] top-[9px] h-[2px] bg-gradient-to-r from-[#F5A623] via-[#F5A623] to-[#E8941A]" />
                <div className="grid" style={{ gridTemplateColumns: `repeat(${m.phases.length}, minmax(0,1fr))` }}>
                  {m.phases.map((ph, i) => (
                    <div key={i} className="text-center">
                      <span className="relative inline-block w-5 h-5 rounded-full bg-[#F5A623] ring-4 ring-[#080808] shadow-[0_0_14px_#F5A623]" />
                      <p className="wf-cond font-bold uppercase tracking-[.1em] text-[14px] text-white mt-3">{ph.weeks}</p>
                    </div>
                  ))}
                </div>
              </div>
              <div className={`mt-8 grid grid-cols-2 gap-3 sm:gap-4 ${m.phases.length >= 4 ? 'lg:grid-cols-4' : 'lg:grid-cols-3'}`}>
                {m.phases.map((ph, i) => (
                  <Reveal key={i} delay={i * 0.07}>
                    <div className="group relative aspect-[3/4] rounded-lg overflow-hidden border border-white/10 hover:border-[#F5A623]/60 transition-colors">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={PHASE_IMG[i % PHASE_IMG.length]} alt="" loading="lazy" className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-700" />
                      <div className="absolute inset-0 bg-gradient-to-t from-black via-black/40 to-transparent" />
                      <span className={`absolute right-3 top-2 ${head} text-[44px] text-white/15`}>{String(i + 1).padStart(2, '0')}</span>
                      <div className="absolute left-0 right-0 bottom-0 p-3 sm:p-5">
                        <p className="wf-cond font-bold uppercase tracking-[.16em] text-[11px] sm:text-[12px] text-[#F5A623]">Phase {String(i + 1).padStart(2, '0')}</p>
                        <p className={`${head} text-[22px] sm:text-[30px] text-white mt-1`}>{ph.weeks}</p>
                        <p className={`${head} text-[15px] sm:text-[19px] text-[#F5A623]`}>{ph.label.replace(/^Phase \d+:\s*/i, '')}</p>
                        <p className="hidden sm:block text-[13px] text-[#D4D4D4] mt-1.5">{phaseDesc(ph.label)}</p>
                        <div className="mt-3 h-[3px] bg-white/15"><div className="h-full bg-[#F5A623]" style={{ width: `${((i + 1) / m.phases.length) * 100}%` }} /></div>
                      </div>
                    </div>
                  </Reveal>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* 5 — INSIDE THE APP */}
        <section id="inside" className="relative py-16 sm:py-24 overflow-hidden">
          <Smoke />
          <div className="relative max-w-6xl mx-auto px-5">
            <SecTitle center eyebrow="Inside the Warfare Fitness app">Your training. Your progression. Your mission control.</SecTitle>
            {/* fanned phones */}
            <div className="relative mt-14 h-[460px] sm:h-[560px] max-w-[820px] mx-auto">
              <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[70%] h-[60%] rounded-full bg-[#F5A623]/25 blur-[90px]" />
              {[
                { img: '/landing/app-nutrition.webp', cls: 'left-[2%] sm:left-[6%] top-[14%] -rotate-[10deg] w-[34%] sm:w-[30%] z-0 opacity-90' },
                { img: '/landing/app-set.webp', cls: 'right-[2%] sm:right-[6%] top-[14%] rotate-[10deg] w-[34%] sm:w-[30%] z-0 opacity-90' },
                { img: '/landing/app-coach.webp', cls: 'left-1/2 -translate-x-1/2 top-0 w-[44%] sm:w-[36%] z-10' },
              ].map((p, i) => (
                <div key={i} className={`absolute aspect-[9/19] rounded-[1.8rem] sm:rounded-[2.4rem] border-[5px] sm:border-[7px] border-[#1b1b1b] bg-black overflow-hidden shadow-[0_30px_80px_rgba(0,0,0,.85)] ${p.cls}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.img} alt="Warfare Fitness app screen" loading="lazy" className="w-full h-full object-cover object-top" />
                </div>
              ))}
            </div>
            <div className="relative z-20 mt-16 sm:mt-24 grid sm:grid-cols-3 gap-4">
              {[
                ['01', 'Your AI coach', 'An AI coach in your pocket.', 'Get a weekly review of your training and nutrition, with your next steps clearly laid out.'],
                ['02', 'Smart progression', 'Know when to push for more.', 'Hit your prescribed reps and the app progresses your training. Miss your target and progression adjusts accordingly.'],
                ['03', 'Nutrition guidance', 'Fuel your growth.', 'Calorie and macro targets calculated around your body, training and goal.'],
              ].map(([n, k, t, d]) => (
                <div key={n} className="rounded-lg border border-white/10 bg-[#141414] p-5 hover:border-[#F5A623]/50 transition-colors">
                  <p className="wf-cond font-bold uppercase tracking-[.2em] text-[12px] text-[#F5A623]">{n} — {k}</p>
                  <p className={`${head} text-[24px] text-white mt-2`}>{t}</p>
                  <p className="text-[14.5px] text-[#A3A3A3] mt-2 leading-relaxed">{d}</p>
                </div>
              ))}
            </div>
            <div className="mt-10 text-center">
              <ProgramCta href={onboardingHref} placement="mid" program={program.id} className={btn}>
                <span className={btnTxt}>Start {shortName}</span><ArrowRight className="w-5 h-5" />
              </ProgramCta>
            </div>
          </div>
        </section>

        {/* 6 — EVERYTHING INCLUDED */}
        <section className="max-w-6xl mx-auto px-5 py-16 sm:py-24">
          <SecTitle center eyebrow="Program includes">Everything you need to execute.</SecTitle>
          <div className="mt-10 grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
            {features.map((f) => (
              <div key={f.t} className="group text-center rounded-lg border border-white/10 bg-gradient-to-b from-[#1C1C1C] to-[#141414] px-4 py-6 sm:p-7 hover:-translate-y-1 hover:border-[#F5A623]/50 transition-all">
                <div className="mx-auto w-14 h-14 rounded-full border-2 border-[#F5A623]/70 flex items-center justify-center group-hover:shadow-[0_0_20px_rgba(245,166,35,.45)] transition-shadow"><f.icon className="w-6 h-6 text-[#F5A623]" /></div>
                <p className={`${head} text-[18px] sm:text-[22px] text-white mt-4`}>{f.t}</p>
                <p className="text-[13px] sm:text-[14.5px] text-[#A3A3A3] mt-2 leading-relaxed">{f.d}</p>
              </div>
            ))}
          </div>
        </section>

        {/* 7 — EQUIPMENT & COMMITMENT */}
        <section className="relative isolate overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`${LP}/equipment.webp`} alt="" loading="lazy" className="absolute inset-y-0 left-0 -z-10 w-full lg:w-1/2 h-full object-cover opacity-40 lg:opacity-100" />
          <div className="absolute inset-0 -z-10 bg-gradient-to-r from-[#080808]/60 via-[#080808]/90 to-[#080808] lg:from-transparent lg:via-[#080808]/70" />
          <div className="max-w-6xl mx-auto px-5 py-16 sm:py-24 grid lg:grid-cols-2 gap-10">
            <div className="hidden lg:block" />
            <Reveal>
              <div>
                <SecTitle eyebrow="Equipment & commitment">{C.eqH}</SecTitle>
                <div className="mt-8 grid sm:grid-cols-2 gap-6">
                  <div>
                    <p className="wf-cond font-bold uppercase tracking-[.2em] text-[13px] text-[#F5A623]">Your week</p>
                    <p className={`${head} text-[30px] text-white mt-2`}>{m.rhythm.trainingDays} training days</p>
                    <p className={`${head} text-[22px] text-[#A3A3A3]`}>{m.rhythm.restDays} rest days</p>
                    <div className="mt-3 flex gap-1">{Array.from({ length: 7 }, (_, d) => <span key={d} className={`flex-1 h-2 rounded-sm ${d < m.rhythm.trainingDays ? 'bg-[#F5A623]' : 'bg-white/15'}`} />)}</div>
                  </div>
                  <div>
                    <p className="wf-cond font-bold uppercase tracking-[.2em] text-[13px] text-[#F5A623]">What you need</p>
                    <ul className="mt-3 space-y-2">
                      {m.equipment.map((e) => <li key={e} className="flex gap-2.5 text-[15px] text-[#E5E5E5]"><Check className="w-4 h-4 text-[#F5A623] shrink-0 mt-1" />{e}</li>)}
                    </ul>
                  </div>
                </div>
                <p className="mt-8 pt-5 border-t border-white/10 text-[15px] text-[#D4D4D4]">
                  <span className={`${head} text-white text-[20px]`}>{lengthLabel(program)}. {m.sessionsLine}.</span><br />Designed to fit around a demanding training schedule.
                </p>
              </div>
            </Reveal>
          </div>
        </section>

        {/* 8 — FINAL CTA */}
        <section className="relative isolate overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`${LP}/final.webp`} alt="" loading="lazy" className="absolute inset-0 -z-10 w-full h-full object-cover object-[75%_50%]" />
          <div className="absolute inset-0 -z-10 bg-gradient-to-r from-[#080808] via-[#080808]/75 to-[#080808]/10" />
          <div className="absolute inset-0 -z-10 bg-gradient-to-t from-[#080808] via-transparent to-[#080808]" />
          <div className="max-w-6xl mx-auto px-5 py-24 sm:py-32">
            <Reveal>
              <div className="max-w-[560px]">
                <h2 className={`wf-cond font-extrabold italic uppercase leading-[.88] text-[54px] sm:text-[88px] ${metal}`}>{C.finalH}</h2>
                <p className="text-[16px] sm:text-[18px] text-[#D4D4D4] mt-5">{ongoing ? `${weeksN}-week cycle` : `${program.weeks} weeks`}. {m.sessionsLine}. A structured approach to {goal === 'hypertrophy' ? 'building serious muscle' : 'reaching your goal'}.</p>
                <ProgramCta href={onboardingHref} placement="final" program={program.id} className={`${btn} mt-8`}>
                  <span className={btnTxt}>{terms.ctaLabel}</span><ArrowRight className="w-5 h-5" />
                </ProgramCta>
                <p className="mt-4 text-[13px] text-[#A3A3A3]">{terms.disclosure}</p>
              </div>
            </Reveal>
          </div>
        </section>

        {/* 9 — FAQ */}
        <section className="max-w-3xl mx-auto px-5 py-16 sm:py-24">
          <SecTitle center eyebrow="FAQ">Questions</SecTitle>
          <div className="mt-10 space-y-3">
            {m.faq.map((f, i) => <ProgramFaqItem key={i} q={f.q} a={f.a} program={program.id} index={i} />)}
          </div>
        </section>

        {/* 10 — SIMILAR PROGRAMS */}
        {related.length > 0 && (
          <section className="max-w-6xl mx-auto px-5 pb-32 lg:pb-24">
            <div className="flex items-end justify-between gap-4">
              <SecTitle eyebrow="Keep exploring">Similar programs</SecTitle>
              <Link href="/programs" className="text-sm text-[#F5A623] hover:underline shrink-0 mb-4">View all programs</Link>
            </div>
            <div className="grid gap-5 sm:grid-cols-3 mt-8">
              {related.map((r, i) => <Reveal key={r.slug} delay={i * 0.05}><ProgramCard p={r} /></Reveal>)}
            </div>
          </section>
        )}
      </main>

      {/* Sticky CTA on phones */}
      <div className="lg:hidden fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-[#080808]/90 backdrop-blur-md px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <ProgramCta href={onboardingHref} placement="sticky" program={program.id} className={`${btn} w-full`}>
          <span className={btnTxt}>{terms.ctaLabel}</span><ArrowRight className="w-5 h-5" />
        </ProgramCta>
      </div>

      <PublicFooter appName={brand.appName} />
    </div>
  );
}
