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
  const TAGLINE: Record<string, string> = {
    hypertrophy: 'Build muscle. Stay ready.', strength: 'Get stronger. Every week.', 'weight-loss': 'Strip fat. Keep your strength.',
    endurance: 'Go longer. Recover faster.', general: 'Be hard to kill.',
  };
  const WHY: Record<string, string> = {
    hypertrophy: 'Build muscle without guesswork.', strength: 'Strength, built on a plan.', 'weight-loss': 'Lose fat without losing your edge.',
    endurance: 'Engine first. Everything else follows.', general: 'Fit for anything.',
  };
  const weeksLabel = program.ongoing === true ? 'Ongoing' : `${program.weeks}`;
  const sessionsLabel = m.ongoing ? `${program.daysPerWeek}/wk` : `${m.totalSessions}`;
  const stats = [
    { icon: CalendarDays, v: weeksLabel, u: program.ongoing === true ? '' : 'Weeks', d: program.ongoing === true ? `A ${cycleWeeksOf(program) ?? 1}-week cycle that repeats.` : 'Complete training block.' },
    { icon: Layers, v: sessionsLabel, u: 'Sessions', d: 'Every workout structured.' },
    { icon: Repeat, v: `${m.rhythm.trainingDays}`, u: 'Days / week', d: `${m.rhythm.restDays} rest days built in.` },
  ];
  const NUM = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight'];
  const phaseDesc = (label: string) => /deload|recover/i.test(label) ? 'A planned lighter week so you come back fresher, not flatter.'
    : /found/i.test(label) ? 'Learn the movements, set your baselines and build the habit.'
    : /escal|build|progress/i.test(label) ? 'Volume and load climb step by step as the app moves you up.'
    : /peak|full send|intens|final/i.test(label) ? 'The hardest block, built on the base you already earned.'
    : 'Each week builds on the last, with progression decided for you.';
  const PHASE_IMG = [`${LP}/phase1.webp`, `${LP}/phase2.webp`, `${LP}/phase3.webp`, `${LP}/phase4.webp`];
  const features = [
    { icon: Brain, t: 'AI-guided progression', d: 'Hit your reps and the app moves your load and volume up for you.' },
    { icon: ListChecks, t: m.ongoing ? 'Structured sessions' : `${m.totalSessions} structured sessions`, d: 'Every session written out in full and in order.' },
    { icon: Utensils, t: 'Personalised nutrition', d: 'Calorie and macro targets calculated for your body and goal.' },
    { icon: Shuffle, t: 'Exercise substitutions', d: 'Swap a movement when kit is missing or you need a modification.' },
    { icon: History, t: 'Training history', d: 'Your place in the program remembered from session to session.' },
    { icon: Trophy, t: 'Community', d: 'Community channels and the PR wall alongside other members.' },
  ];
  const ctaPrimary = 'inline-flex items-center justify-center min-h-[58px] px-8 rounded-2xl text-[#140a00] bg-gradient-to-b from-[#FFC861] via-[#F5A623] to-[#E8941A] shadow-[inset_0_0_0_1px_rgba(255,214,140,.6),0_14px_40px_-10px_rgba(245,166,35,.75)] hover:-translate-y-0.5 hover:brightness-105 transition-all';
  const H2 = 'lx-display text-white text-[40px] sm:text-[64px]';

  return (
    <div className="min-h-screen bg-[#080808] text-[#F5F5F5] overflow-x-hidden">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      {/* ── 1. HERO ─────────────────────────────────────────────── */}
      <section className="relative isolate min-h-[640px] lg:min-h-[760px]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`${LP}/hero.webp`} alt={`Athlete training on ${program.name}`} fetchPriority="high"
          className="absolute inset-0 -z-10 w-full h-full object-cover object-[72%_15%] lg:object-[70%_20%]" />
        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-[#080808] via-[#080808]/85 to-[#080808]/20 lg:via-[#080808]/70" />
        <div className="absolute inset-0 -z-10 bg-gradient-to-t from-[#080808] via-transparent to-[#080808]/60" />
        <div className="absolute -z-10 right-[10%] top-[20%] w-[520px] h-[520px] rounded-full bg-[#F5A623]/15 blur-[140px]" />
        <PublicNav programs={all.map((p) => ({ name: p.name, slug: p.slug }))} logoUrl={brand.logoUrl} appName={brand.appName} />

        <div className="max-w-6xl mx-auto px-5 pt-8 sm:pt-16 pb-14 lg:pb-24">
          <Link href="/programs" className="text-xs text-[#A3A3A3] hover:text-white transition-colors">← All programs</Link>
          <Reveal>
            <div className="max-w-[620px] mt-6">
              {referrerName && (
                <p className="inline-flex items-center gap-2 text-sm font-semibold text-[#F5A623] bg-[#F5A623]/10 border border-[#F5A623]/25 rounded-full px-3.5 py-1.5 mb-5">
                  <Users className="w-3.5 h-3.5" /> {referrerName} is training on this — join them
                </p>
              )}
              <p className="lx-eyebrow">{m.eyebrow}</p>
              <h1 className="lx-display mt-4 text-[68px] sm:text-[120px] leading-[.85] bg-gradient-to-b from-white via-[#F5F5F5] to-[#F5A623] bg-clip-text text-transparent drop-shadow-[0_6px_30px_rgba(0,0,0,.8)]">
                {shortName}
              </h1>
              <p className="lx-label !text-[24px] sm:!text-[32px] mt-5">{TAGLINE[goal] ?? TAGLINE.general}</p>
              <p className="text-[16px] sm:text-[18px] text-[#D4D4D4] mt-4 leading-relaxed max-w-[540px]">{m.hook}</p>

              <div className="mt-7 grid grid-cols-3 gap-2.5 max-w-[460px]">
                {stats.map((s) => (
                  <div key={s.u} className="rounded-xl border border-white/10 bg-black/40 backdrop-blur-md px-3 py-3 text-center">
                    <p className="lx-display text-[30px] sm:text-[36px] text-white leading-none">{s.v}</p>
                    <p className="lx-eyebrow !text-[10px] !tracking-[.2em] mt-1.5">{s.u || 'Cycle'}</p>
                  </div>
                ))}
              </div>

              <div className="mt-8 flex flex-col sm:flex-row gap-3">
                <ProgramCta href={onboardingHref} placement="hero" program={program.id} className={ctaPrimary}>
                  <span className="lx-cta-label !text-[22px] !text-[#140a00]">{terms.ctaLabel} <ArrowRight className="w-5 h-5" /></span>
                </ProgramCta>
                <a href="#inside" className="inline-flex items-center justify-center min-h-[58px] px-7 rounded-2xl border border-white/20 bg-white/5 backdrop-blur-md hover:border-[#F5A623]/60 transition-colors">
                  <span className="lx-cta-label !text-[20px] !text-white">Explore the program</span>
                </a>
              </div>
              <p className="mt-4 flex items-start gap-2 text-[13px] text-[#A3A3A3] max-w-[520px]">
                <ShieldCheck className="w-4 h-4 text-[#F5A623] shrink-0 mt-0.5" /> {terms.disclosure}
              </p>
            </div>
          </Reveal>
        </div>
      </section>

      <main className="relative">
        {/* ── 2. STATS ──────────────────────────────────────────── */}
        <section className="max-w-6xl mx-auto px-5 -mt-4 sm:mt-0">
          <div className="grid sm:grid-cols-3 gap-3 sm:gap-4">
            {stats.map((s, i) => (
              <Reveal key={s.u} delay={i * 0.06}>
                <div className="group relative rounded-2xl border border-white/8 bg-gradient-to-b from-[#1C1C1C] to-[#141414] p-6 overflow-hidden hover:border-[#F5A623]/40 transition-colors">
                  <div className="absolute -right-10 -top-10 w-32 h-32 rounded-full bg-[#F5A623]/10 blur-2xl" />
                  <s.icon className="w-6 h-6 text-[#F5A623]" />
                  <p className="lx-display text-[54px] text-white mt-3 leading-none">{s.v} <span className="text-[26px] text-[#F5A623]">{s.u}</span></p>
                  <p className="text-[#A3A3A3] mt-2 text-[15px]">{s.d}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </section>

        {/* ── 3. WHY ────────────────────────────────────────────── */}
        <section className="max-w-6xl mx-auto px-5 py-20 sm:py-28">
          <Reveal><h2 className={`${H2} max-w-3xl`}>{WHY[goal] ?? WHY.general}</h2></Reveal>
          <div className="mt-10 grid lg:grid-cols-2 gap-8 lg:gap-12 items-center">
            <Reveal>
              <div className="relative rounded-3xl overflow-hidden border border-white/10 aspect-[4/3]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`${LP}/why.webp`} alt="Athlete squatting under a loaded barbell" loading="lazy" className="w-full h-full object-cover" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
                <p className="absolute left-5 bottom-5 lx-eyebrow">{m.eyebrow}</p>
              </div>
            </Reveal>
            <Reveal>
              <div>
                <p className="lx-label !text-[26px] !text-[#F5A623]">A smarter approach</p>
                <p className="text-[#D4D4D4] mt-4 text-[17px] leading-relaxed">{(m.whoFor.split(/\n\s*\n/)[0] ?? '').trim()}</p>
                <div className="mt-8 space-y-4">
                  {[['Structured volume', 'Training volume rises deliberately, week by week, rather than at random.'],
                    ['Built-in recovery', 'Rest days and planned lighter weeks are part of the plan, not an afterthought.'],
                    ['Progressive overload', 'Hit your reps and the app moves you up, so every week has a clear target.']].map(([t, d], i) => (
                    <div key={t} className="flex gap-5 rounded-2xl border border-white/8 bg-[#141414] p-5 hover:border-[#F5A623]/40 transition-colors">
                      <span className="lx-display text-[40px] text-[#F5A623] leading-none">0{i + 1}</span>
                      <div><p className="lx-label">{t}</p><p className="text-[#A3A3A3] text-[15px] mt-1">{d}</p></div>
                    </div>
                  ))}
                </div>
                <details className="group mt-6">
                  <summary className="cursor-pointer list-none text-sm font-bold text-[#F5A623]">Read the full breakdown <span className="inline-block group-open:rotate-90 transition-transform">›</span></summary>
                  <p className="text-[#A3A3A3] mt-3 leading-relaxed whitespace-pre-line text-[15px]">{m.whoFor.split(/\n\s*\n/).slice(1).join('\n\n')}</p>
                </details>
              </div>
            </Reveal>
          </div>
        </section>

        {/* ── 4. PHASES ─────────────────────────────────────────── */}
        {m.phases.length > 0 && (
          <section className="relative py-20 sm:py-28 bg-gradient-to-b from-[#080808] via-[#0f0c08] to-[#080808]">
            <div className="max-w-6xl mx-auto px-5">
              <Reveal>
                <p className="lx-eyebrow">The plan</p>
                <h2 className={`${H2} mt-3`}>
                  {program.ongoing === true ? `${cycleWeeksOf(program) ?? 1}-week cycle.` : `${program.weeks} weeks.`} {NUM[m.phases.length] ?? m.phases.length} stages. One mission.
                </h2>
              </Reveal>
              <div className="relative mt-12">
                <div className="hidden lg:block absolute left-0 right-0 top-[30px] h-[2px] bg-white/10">
                  <div className="h-full bg-gradient-to-r from-[#F5A623] to-[#E8941A] shadow-[0_0_14px_#F5A623]" />
                </div>
                <div className={`grid gap-5 sm:grid-cols-2 ${m.phases.length >= 4 ? 'lg:grid-cols-4' : 'lg:grid-cols-3'}`}>
                  {m.phases.map((ph, i) => (
                    <Reveal key={i} delay={i * 0.08}>
                      <div className="group">
                        <div className="relative z-10 w-[60px] h-[60px] rounded-full bg-[#080808] border-2 border-[#F5A623] flex items-center justify-center shadow-[0_0_24px_rgba(245,166,35,.5)]">
                          <span className="lx-display text-[24px] text-white">{String(i + 1).padStart(2, '0')}</span>
                        </div>
                        <div className="mt-5 rounded-2xl overflow-hidden border border-white/8 bg-[#141414] group-hover:border-[#F5A623]/50 transition-colors">
                          <div className="relative h-44 overflow-hidden">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={PHASE_IMG[i % PHASE_IMG.length]} alt="" loading="lazy" className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700" />
                            <div className="absolute inset-0 bg-gradient-to-t from-[#141414] to-transparent" />
                          </div>
                          <div className="p-5 -mt-6 relative">
                            <p className="lx-eyebrow !text-[12px]">{ph.weeks}</p>
                            <p className="lx-label !text-[24px] mt-1.5">{ph.label.replace(/^Phase \d+:\s*/i, '')}</p>
                            <p className="text-[#A3A3A3] text-[14px] mt-2 leading-relaxed">{phaseDesc(ph.label)}</p>
                            <div className="mt-4 h-1 rounded-full bg-white/10 overflow-hidden"><div className="h-full bg-[#F5A623]" style={{ width: `${((i + 1) / m.phases.length) * 100}%` }} /></div>
                          </div>
                        </div>
                      </div>
                    </Reveal>
                  ))}
                </div>
              </div>
            </div>
          </section>
        )}

        {/* ── 5. INSIDE THE APP ─────────────────────────────────── */}
        <section id="inside" className="max-w-6xl mx-auto px-5 py-20 sm:py-28 scroll-mt-20">
          <Reveal>
            <p className="lx-eyebrow">Inside the Warfare Fitness app</p>
            <h2 className={`${H2} mt-3 max-w-4xl`}>Your training. Your progression. Your mission control.</h2>
          </Reveal>
          <div className="mt-14 space-y-20 sm:space-y-28">
            {[
              { img: '/landing/app-coach.webp', pos: 'object-[center_22%]', n: '01', k: 'Your AI coach', t: 'An AI coach in your pocket.', d: 'A weekly review of your training and nutrition, with your next steps laid out for you.' },
              { img: '/landing/app-set.webp', pos: 'object-top', n: '02', k: 'Smart progression', t: 'Know when to push for more.', d: 'Log each set as you go. Hit your prescribed reps and the app progresses you; miss them and it holds you there.' },
              { img: '/landing/app-nutrition.webp', pos: 'object-top', n: '03', k: 'Nutrition guidance', t: 'Fuel the goal.', d: 'Calorie and macro targets calculated around your body, your training and your goal.' },
            ].map((c, i) => (
              <Reveal key={c.n}>
                <div className={`grid lg:grid-cols-2 gap-10 lg:gap-16 items-center ${i % 2 ? 'lg:[&>*:first-child]:order-2' : ''}`}>
                  <div className="relative mx-auto w-full max-w-[300px]">
                    <div className="absolute -inset-12 rounded-full bg-[#F5A623]/15 blur-[80px]" />
                    <div className="relative rounded-[2.6rem] border-[7px] border-[#1a1a1a] bg-black overflow-hidden aspect-[9/19] shadow-[0_40px_100px_rgba(0,0,0,.8)] [transform:perspective(1400px)_rotateY(-8deg)_rotateX(2deg)]">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={c.img} alt={c.k} loading="lazy" className={`w-full h-full object-cover ${c.pos}`} />
                    </div>
                  </div>
                  <div>
                    <p className="lx-eyebrow">{c.n} — {c.k}</p>
                    <p className="lx-display text-white text-[40px] sm:text-[56px] mt-3">{c.t}</p>
                    <p className="text-[#A3A3A3] text-[17px] mt-4 leading-relaxed max-w-md">{c.d}</p>
                  </div>
                </div>
              </Reveal>
            ))}
          </div>
          <div className="mt-16 flex justify-center">
            <ProgramCta href={onboardingHref} placement="mid" program={program.id} className={ctaPrimary}>
              <span className="lx-cta-label !text-[22px] !text-[#140a00]">Start {shortName} <ArrowRight className="w-5 h-5" /></span>
            </ProgramCta>
          </div>
        </section>

        {/* ── 6. EVERYTHING INCLUDED ────────────────────────────── */}
        <section className="max-w-6xl mx-auto px-5 pb-20 sm:pb-28">
          <Reveal><h2 className={H2}>Everything you need to execute.</h2></Reveal>
          <div className="mt-10 grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {features.map((f, i) => (
              <Reveal key={f.t} delay={i * 0.04}>
                <div className="h-full rounded-2xl border border-white/8 bg-gradient-to-b from-[#1C1C1C] to-[#141414] p-6 hover:-translate-y-1 hover:border-[#F5A623]/40 transition-all">
                  <div className="w-12 h-12 rounded-xl bg-[#F5A623]/10 border border-[#F5A623]/30 flex items-center justify-center"><f.icon className="w-6 h-6 text-[#F5A623]" /></div>
                  <p className="lx-label mt-5">{f.t}</p>
                  <p className="text-[#A3A3A3] text-[15px] mt-2 leading-relaxed">{f.d}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </section>

        {/* ── 7. EQUIPMENT & COMMITMENT ─────────────────────────── */}
        <section className="max-w-6xl mx-auto px-5 pb-20 sm:pb-28">
          <Reveal><h2 className={H2}>Built for people who train harder.</h2></Reveal>
          <div className="mt-10 grid lg:grid-cols-2 gap-6 items-stretch">
            <Reveal>
              <div className="relative h-full min-h-[300px] rounded-3xl overflow-hidden border border-white/10">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`${LP}/equipment.webp`} alt="Training equipment in a dark gym" loading="lazy" className="absolute inset-0 w-full h-full object-cover" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 to-transparent" />
                <p className="absolute left-6 bottom-6 lx-display text-white text-[40px]">{lengthLabel(program)}<br /><span className="text-[#F5A623]">{m.sessionsLine}</span></p>
              </div>
            </Reveal>
            <Reveal>
              <div className="grid gap-4 h-full">
                <div className="rounded-2xl border border-white/8 bg-[#141414] p-6">
                  <p className="lx-eyebrow !text-[12px]">Your week</p>
                  <div className="mt-3 flex gap-1.5">
                    {Array.from({ length: 7 }, (_, d) => <div key={d} className={`flex-1 h-10 rounded-lg ${d < m.rhythm.trainingDays ? 'bg-[#F5A623]' : 'bg-white/10'}`} />)}
                  </div>
                  <p className="lx-label mt-4">{m.rhythm.trainingDays} training days · {m.rhythm.restDays} rest days</p>
                  <p className="text-[#A3A3A3] text-[15px] mt-2">{m.rhythm.description}</p>
                </div>
                <div className="rounded-2xl border border-white/8 bg-[#141414] p-6">
                  <p className="lx-eyebrow !text-[12px]">What you need</p>
                  <ul className="mt-4 grid sm:grid-cols-2 gap-3">
                    {m.equipment.map((e) => (
                      <li key={e} className="flex gap-2.5 items-start text-[15px] text-[#D4D4D4]"><Check className="w-4 h-4 text-[#F5A623] shrink-0 mt-1" />{e}</li>
                    ))}
                  </ul>
                  <p className="text-[#737373] text-[13px] mt-4">{m.commitment}</p>
                </div>
              </div>
            </Reveal>
          </div>
        </section>

        {/* ── 8. FINAL CTA ──────────────────────────────────────── */}
        <section className="relative isolate overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`${LP}/final.webp`} alt="" loading="lazy" className="absolute inset-0 -z-10 w-full h-full object-cover object-[50%_30%]" />
          <div className="absolute inset-0 -z-10 bg-gradient-to-r from-[#080808] via-[#080808]/80 to-[#080808]/40" />
          <div className="absolute inset-0 -z-10 bg-[radial-gradient(circle_at_30%_50%,rgba(245,166,35,.22),transparent_55%)]" />
          <div className="max-w-6xl mx-auto px-5 py-24 sm:py-32">
            <Reveal>
              <div className="max-w-xl">
                <p className="lx-eyebrow">{lengthLabel(program)} · {m.sessionsLine}</p>
                <h2 className="lx-display text-white text-[52px] sm:text-[84px] mt-4">Your next level <span className="text-[#F5A623]">starts here.</span></h2>
                <p className="text-[#D4D4D4] text-[17px] mt-5">{TAGLINE[goal] ?? TAGLINE.general} A structured plan, every session written, progression handled.</p>
                <ProgramCta href={onboardingHref} placement="final" program={program.id} className={`${ctaPrimary} mt-8`}>
                  <span className="lx-cta-label !text-[22px] !text-[#140a00]">{terms.ctaLabel} <ArrowRight className="w-5 h-5" /></span>
                </ProgramCta>
                <p className="mt-4 text-[13px] text-[#A3A3A3]">{terms.disclosure}</p>
              </div>
            </Reveal>
          </div>
        </section>

        {/* ── 9. FAQ ────────────────────────────────────────────── */}
        <section className="max-w-3xl mx-auto px-5 py-20 sm:py-28">
          <Reveal><h2 className={`${H2} text-center`}>Questions</h2></Reveal>
          <div className="mt-10 space-y-3">
            {m.faq.map((f, i) => <ProgramFaqItem key={i} q={f.q} a={f.a} program={program.id} index={i} />)}
          </div>
        </section>

        {/* ── 10. SIMILAR PROGRAMS ──────────────────────────────── */}
        {related.length > 0 && (
          <section className="max-w-6xl mx-auto px-5 pb-32 lg:pb-24">
            <Reveal>
              <div className="flex items-end justify-between gap-4 border-b border-white/8 pb-4">
                <h2 className="lx-display text-white text-[34px] sm:text-[44px]">Similar programs</h2>
                <Link href="/programs" className="text-sm text-[#F5A623] hover:underline shrink-0">View all</Link>
              </div>
            </Reveal>
            <div className="grid gap-5 sm:grid-cols-3 mt-6">
              {related.map((r, i) => (
                <Reveal key={r.slug} delay={i * 0.05}><ProgramCard p={r} /></Reveal>
              ))}
            </div>
          </section>
        )}
      </main>

      {/* Sticky CTA on phones */}
      <div className="lg:hidden fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-[#080808]/90 backdrop-blur-md px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <ProgramCta href={onboardingHref} placement="sticky" program={program.id} className="flex items-center justify-center gap-2 w-full bg-gradient-to-b from-[#FFB43A] to-[#E8941A] text-black rounded-xl py-3.5">
          <span className="lx-cta-label !text-[20px] !text-black">{terms.ctaLabel} <ArrowRight className="w-4 h-4" /></span>
        </ProgramCta>
      </div>

      <PublicFooter appName={brand.appName} />
    </div>
  );
}
