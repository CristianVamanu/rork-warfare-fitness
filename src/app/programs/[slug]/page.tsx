import type { Metadata } from 'next';
import { lengthLabel, cycleWeeksOf } from '@/lib/programLength';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Dumbbell, Check, Lock, Users, ArrowRight, ShieldCheck, Smartphone, TrendingUp, Utensils } from 'lucide-react';
import { getPublicPrograms, getPublicProgramBySlug } from '@/lib/publicPrograms';
import { buildProgramMarketing } from '@/lib/programMarketing';
import { getPublicBranding, getPublicTrialTerms } from '@/lib/publicBranding';
import { PublicNav } from '@/components/public/PublicNav';
import { PublicFooter } from '@/components/public/PublicFooter';
import { TacticalBackdrop } from '@/components/public/TacticalBackdrop';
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

  return (
    <div className="min-h-screen bg-background">
      <style>{`@keyframes wfspin{to{transform:rotate(360deg)}}@keyframes wfscan{0%{top:-25%}100%{top:100%}}@keyframes wfpulse{50%{opacity:.25}}`}</style>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      <div className="relative">
        <TacticalBackdrop className="h-[640px]" />
        <div aria-hidden className="absolute inset-x-0 top-0 h-[760px] opacity-40 [mask-image:radial-gradient(ellipse_at_70%_40%,black,transparent_70%)] bg-[linear-gradient(rgba(245,166,35,0.12)_1px,transparent_1px),linear-gradient(90deg,rgba(245,166,35,0.12)_1px,transparent_1px)] bg-[size:48px_48px]" />
        <div className="relative z-10">
          <PublicNav
            programs={all.map((p) => ({ name: p.name, slug: p.slug }))}
            logoUrl={brand.logoUrl}
            appName={brand.appName}
           
          />

          <header className="max-w-6xl mx-auto px-5 pt-6 pb-12 sm:pt-10 sm:pb-20">
            <Reveal>
              <Link href="/programs" className="text-xs text-text-tertiary hover:text-white transition-colors">
                ← All programs
              </Link>

              <div className="grid lg:grid-cols-[minmax(0,1fr)_380px] gap-10 lg:gap-16 items-center mt-6">
                <div>
                  {referrerName && (
                    <p className="inline-flex items-center gap-2 text-sm font-semibold text-accent bg-accent-muted border border-accent/20 rounded-full px-3.5 py-1.5 mb-5">
                      <Users className="w-3.5 h-3.5" /> {referrerName} is training on this — join them
                    </p>
                  )}
                  <div className="flex items-center gap-2.5">
                    <span className="w-8 h-px bg-accent" />
                    <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-accent">{m.eyebrow}</p>
                  </div>

                  <h1 className="text-5xl sm:text-7xl font-black text-white tracking-tight mt-5 leading-[0.95]">
                    {m.headline}
                  </h1>
                  <p className="text-lg sm:text-2xl text-white/90 mt-5 leading-snug font-semibold max-w-2xl">
                    {m.hook}
                  </p>

                  {/* Three outcomes up top: the reason to keep reading, before any detail. */}
                  <ul className="mt-6 space-y-2.5">
                    {m.outcomes.slice(0, 3).map((o, i) => (
                      <li key={i} className="flex gap-3 items-start text-sm sm:text-base text-text-secondary">
                        <span className="mt-0.5 w-5 h-5 rounded-full bg-accent/15 border border-accent/40 flex items-center justify-center shrink-0">
                          <Check className="w-3 h-3 text-accent" />
                        </span>
                        {o}
                      </li>
                    ))}
                  </ul>

                  <div className="mt-8 flex flex-col sm:flex-row sm:items-center gap-3">
                    <Link
                      href={onboardingHref}
                      className="group inline-flex items-center justify-center gap-2 bg-accent text-black font-black text-lg rounded-2xl px-9 py-4 shadow-[0_10px_40px_rgba(245,166,35,0.35)] hover:opacity-90 transition-opacity"
                    >
                      Start {shortName} <ArrowRight className="w-5 h-5 group-hover:translate-x-0.5 transition-transform" />
                    </Link>
                  </div>
                  <p className="mt-3 flex items-center gap-2 text-xs text-text-tertiary">
                    <ShieldCheck className="w-4 h-4 text-accent shrink-0" /> {terms.disclosure}
                  </p>
                </div>

                {/* Program HUD — built only from this program's own data and cover, so no page can ever show another program. */}
                <div className="relative mx-auto w-full max-w-[440px]">
                  <div className="relative aspect-square">
                    <div className="absolute inset-[-12%] bg-[radial-gradient(circle_at_50%_50%,rgba(245,166,35,0.28),transparent_62%)]" />
                    <div className="absolute inset-[4%] rounded-full border border-accent/25" style={{ animation: 'wfspin 60s linear infinite' }}>
                      <span className="absolute left-1/2 -top-1 w-2 h-2 -ml-1 rounded-full bg-accent shadow-[0_0_12px_#f5a623]" />
                    </div>
                    <div className="absolute inset-[10%] rounded-full border border-dashed border-accent/35" style={{ animation: 'wfspin 40s linear infinite reverse' }} />
                    <div className="absolute inset-[16%] rounded-full border-2 border-accent/60 shadow-[0_0_60px_rgba(245,166,35,0.35),inset_0_0_40px_rgba(245,166,35,0.25)] overflow-hidden bg-black">
                      {program.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={program.imageUrl} alt={program.name} className="w-full h-full object-cover scale-110" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center"><Dumbbell className="w-20 h-20 text-accent/40" /></div>
                      )}
                      <div className="absolute inset-0 bg-[repeating-linear-gradient(0deg,rgba(0,0,0,0.18)_0px,rgba(0,0,0,0.18)_1px,transparent_1px,transparent_3px)]" />
                      <div className="absolute inset-x-0 h-1/4 bg-gradient-to-b from-transparent via-accent/25 to-transparent" style={{ animation: 'wfscan 3.5s ease-in-out infinite' }} />
                    </div>
                    {[['left-0 top-0', 'border-l-2 border-t-2'], ['right-0 top-0', 'border-r-2 border-t-2'], ['left-0 bottom-0', 'border-l-2 border-b-2'], ['right-0 bottom-0', 'border-r-2 border-b-2']].map(([pos, b]) => (
                      <span key={pos} className={`absolute ${pos} w-8 h-8 ${b} border-accent/70`} />
                    ))}
                    <div className="absolute left-3 top-3 font-mono text-[10px] leading-tight text-accent/90">PROGRAM<br /><span className="text-white text-xs font-bold">{shortName.toUpperCase()}</span></div>
                    <div className="absolute right-3 top-3 text-right font-mono text-[10px] leading-tight text-accent/90">LEVEL<br /><span className="text-white text-xs font-bold">{program.level.toUpperCase()}</span></div>
                    <div className="absolute left-3 bottom-3 font-mono text-[10px] leading-tight text-accent/90">SESSIONS<br /><span className="text-white text-xs font-bold">{m.ongoing ? `${program.daysPerWeek}/WK` : m.totalSessions}</span></div>
                    <div className="absolute right-3 bottom-3 text-right font-mono text-[10px] leading-tight text-accent/90">AI PROGRESSION<br />
                      <span className="inline-flex items-center gap-1.5 text-white text-xs font-bold"><span className="w-1.5 h-1.5 rounded-full bg-accent" style={{ animation: 'wfpulse 1.4s ease-in-out infinite' }} />ACTIVE</span></div>
                  </div>
                  {m.phases.length > 0 && (() => {
                    const span = (w: string) => { const n = (w.match(/\d+/g) ?? []).map(Number); return n.length >= 2 ? n[1] - n[0] + 1 : 1; };
                    return (
                      <div className="mt-5">
                        <p className="font-mono text-[10px] text-text-tertiary tracking-widest">MISSION TIMELINE</p>
                        <div className="mt-2 flex gap-1.5">
                          {m.phases.map((ph, i) => (
                            <div key={i} style={{ flexGrow: span(ph.weeks) }} className="min-w-0">
                              <div className="h-1.5 rounded-full bg-gradient-to-r from-accent to-accent/50 shadow-[0_0_10px_rgba(245,166,35,0.5)]" style={{ opacity: 1 - i * 0.15 }} />
                              <p className="mt-1.5 font-mono text-[9px] text-text-tertiary truncate">{ph.weeks.toUpperCase()}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>
            </Reveal>
          </header>
        </div>
      </div>

      {/* Stats as HUD tiles. */}
      <div className="relative z-10 max-w-6xl mx-auto px-5">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {m.stats.map((s) => (
            <div key={s.label} className="relative rounded-xl border border-accent/20 bg-black/60 backdrop-blur-md px-4 py-4 overflow-hidden">
              <span className="absolute left-0 top-0 w-3 h-3 border-l-2 border-t-2 border-accent" />
              <span className="absolute right-0 bottom-0 w-3 h-3 border-r-2 border-b-2 border-accent" />
              <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-accent/80">{s.label}</p>
              <p className="text-2xl sm:text-3xl font-black text-white mt-1">{s.value}</p>
            </div>
          ))}
        </div>
      </div>

      <main className="relative z-10 max-w-5xl mx-auto px-5 pb-32 lg:pb-24">
        {/* Inside the app — the product, shown. */}
        <Reveal>
          <section className="py-14">
            <p className="font-mono text-[11px] font-bold uppercase tracking-[0.3em] text-accent text-center">{"// Inside the app"}</p>
            <h2 className="text-3xl sm:text-5xl font-black text-white tracking-tight text-center mt-3">Open it. Do what it says.</h2>
            <div className="grid sm:grid-cols-3 gap-6 mt-10">
              {[
                { img: '/landing/app-coach.webp', icon: Smartphone, t: 'An AI coach in your pocket', d: 'A weekly review of your training and food, with your next move written out for you.' },
                { img: '/landing/card-tracking.webp', icon: TrendingUp, t: 'It tells you when to add weight', d: 'Hit your reps and the app moves you up. Miss them and it holds you there.' },
                { img: '/landing/app-nutrition.webp', icon: Utensils, t: 'Food that matches the goal', d: 'Calorie and macro targets calculated for your body, tracked next to your training.' },
              ].map((c) => (
                <div key={c.t} className="rounded-3xl border border-white/8 bg-surface overflow-hidden">
                  <div className="h-72 overflow-hidden bg-black">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={c.img} alt={c.t} loading="lazy" className={`w-full h-full object-cover ${c.img.includes('card-') ? 'object-center' : c.img.includes('coach') ? 'object-[center_22%]' : 'object-top'}`} />
                  </div>
                  <div className="p-5">
                    <c.icon className="w-5 h-5 text-accent" />
                    <p className="font-black text-white mt-3">{c.t}</p>
                    <p className="text-sm text-text-secondary mt-1.5 leading-relaxed">{c.d}</p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </Reveal>

        <Reveal>
          <section className="py-12 border-t border-white/8 grid lg:grid-cols-2 gap-8">
            <div>
              <h2 className="text-2xl sm:text-4xl font-black text-white tracking-tight">Who it&apos;s for</h2>
              {(() => {
                // Lead with the first paragraph; the full breakdown is one tap away instead of a wall of text.
                const [lead, ...rest] = m.whoFor.split(/\n\s*\n/);
                return <>
                  <p className="text-white/85 text-lg mt-4 leading-relaxed">{lead}</p>
                  {rest.length > 0 && (
                    <details className="group mt-4">
                      <summary className="cursor-pointer list-none text-sm font-bold text-accent">Read the full breakdown <span className="inline-block group-open:rotate-90 transition-transform">›</span></summary>
                      <p className="text-text-secondary mt-3 leading-relaxed whitespace-pre-line">{rest.join('\n\n')}</p>
                    </details>
                  )}
                </>;
              })()}
            </div>
            <div className="rounded-3xl border border-accent/25 bg-accent/5 p-6 self-start">
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-accent">Straight talk</p>
              <p className="text-white/90 mt-3 leading-relaxed">{m.honest}</p>
            </div>
          </section>
        </Reveal>

        <Reveal>
          <section className="py-12 border-t border-white/8">
            <h2 className="text-2xl sm:text-4xl font-black text-white tracking-tight">What it does to you</h2>
            <div className="mt-8 grid sm:grid-cols-2 gap-4">
              {m.outcomes.map((o, i) => (
                <div key={i} className="flex gap-4 items-start rounded-2xl border border-white/8 bg-surface p-5">
                  <span className="text-2xl font-black text-accent/80 tabular-nums leading-none">{String(i + 1).padStart(2, '0')}</span>
                  <span className="text-sm sm:text-base text-white/85 leading-relaxed">{o}</span>
                </div>
              ))}
            </div>
          </section>
        </Reveal>

        {m.phases.length > 0 && (
          <Reveal>
            <section className="py-12 border-t border-white/8">
              <h2 className="text-2xl sm:text-4xl font-black text-white tracking-tight">How it&apos;s built</h2>
              <p className="text-text-secondary mt-3 max-w-2xl">
                {m.phases.length} phases across {program.ongoing === true ? `a ${cycleWeeksOf(program) ?? 1}-week cycle that repeats` : `${program.weeks} weeks`}. Each one builds on the last — volume, intensity and complexity all move, and the deloads are planned.
              </p>
              <div className="mt-8 grid sm:grid-cols-3 gap-4">
                {m.phases.map((ph, i) => (
                  <div key={i} className="relative rounded-2xl border border-white/8 bg-surface p-5 overflow-hidden">
                    <span className="absolute right-4 top-2 text-6xl font-black text-white/5">{i + 1}</span>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-accent">{ph.weeks}</p>
                    <p className="font-black text-white text-lg mt-2">{ph.label}</p>
                  </div>
                ))}
              </div>
            </section>
          </Reveal>
        )}

        <Reveal>
          <section className="py-12 border-t border-white/8">
            <h2 className="text-2xl sm:text-4xl font-black text-white tracking-tight">The commitment</h2>
            <div className="grid sm:grid-cols-2 gap-4 mt-8">
              <div className="rounded-2xl border border-white/8 bg-surface p-6">
                <p className="text-[10px] font-bold uppercase tracking-wider text-accent">Your week</p>
                <p className="text-4xl font-black text-white mt-2 tabular-nums">
                  {m.rhythm.trainingDays}<span className="text-text-tertiary text-xl"> / 7</span>
                </p>
                <p className="text-sm text-text-secondary mt-2 leading-relaxed">{m.rhythm.description}</p>
              </div>
              <div className="rounded-2xl border border-white/8 bg-surface p-6">
                <p className="text-[10px] font-bold uppercase tracking-wider text-accent">What you need</p>
                <ul className="mt-3 space-y-2">
                  {m.equipment.map((e) => (
                    <li key={e} className="flex gap-2.5 items-start text-sm text-text-secondary">
                      <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-accent shrink-0" />
                      {e}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            <p className="text-sm text-text-tertiary mt-4">{m.commitment}</p>
          </section>
        </Reveal>

        {/* The offer: everything included, one button, the terms in plain words. */}
        <Reveal>
          <section className="py-12 border-t border-white/8">
            <div className="relative rounded-3xl border border-accent/40 bg-surface overflow-hidden">
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_80%_0%,rgba(245,166,35,0.18),transparent_55%)]" />
              <div className="relative grid lg:grid-cols-[1fr_320px] gap-8 p-7 sm:p-10">
                <div>
                  <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.2em] text-accent">
                    <Lock className="w-3.5 h-3.5" /> {m.ongoing ? 'Every session, written and ordered' : `${m.totalSessions} sessions, written and ordered`}
                  </p>
                  <h2 className="text-2xl sm:text-4xl font-black text-white tracking-tight mt-3">Everything you get</h2>
                  <ul className="mt-6 grid sm:grid-cols-2 gap-x-6 gap-y-3">
                    {m.includes.map((item, i) => (
                      <li key={i} className="flex gap-3 items-start text-sm text-white/85">
                        <Check className="w-4 h-4 text-accent shrink-0 mt-0.5" /> {item}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="flex flex-col justify-center">
                  <Link href={onboardingHref} className="inline-flex items-center justify-center gap-2 bg-accent text-black font-black text-lg rounded-2xl px-8 py-4 hover:opacity-90 transition-opacity">
                    Start {shortName} <ArrowRight className="w-5 h-5" />
                  </Link>
                  <p className="mt-3 text-xs text-text-tertiary text-center leading-relaxed">{terms.disclosure}</p>
                </div>
              </div>
            </div>
          </section>
        </Reveal>

        <Reveal>
          <section className="py-12 border-t border-white/8">
            <h2 className="text-2xl sm:text-4xl font-black text-white tracking-tight">Questions</h2>
            <div className="mt-6 divide-y divide-white/8 border-y border-white/8">
              {m.faq.map((f, i) => (
                <details key={i} className="group py-4">
                  <summary className="flex justify-between items-center gap-4 cursor-pointer list-none">
                    <span className="text-sm sm:text-base font-bold text-white">{f.q}</span>
                    <span className="text-accent text-xl shrink-0 group-open:rotate-45 transition-transform">+</span>
                  </summary>
                  <p className="text-sm text-text-secondary mt-3 leading-relaxed">{f.a}</p>
                </details>
              ))}
            </div>
          </section>
        </Reveal>

        <Reveal>
          <section className="mt-6 relative rounded-3xl border border-accent/30 overflow-hidden p-10 sm:p-14 text-center">
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_0%,rgba(245,166,35,0.18),transparent_60%)]" />
            <div className="relative">
              <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-accent">
                {lengthLabel(program)} · {m.sessionsLine}
              </p>
              <h2 className="text-3xl sm:text-5xl font-black text-white tracking-tight mt-4">Start the first one today.</h2>
              <Link href={onboardingHref} className="inline-flex items-center gap-2 mt-8 bg-accent text-black font-black text-lg rounded-2xl px-10 py-4 hover:opacity-90 transition-opacity">
                Start {shortName} <ArrowRight className="w-5 h-5" />
              </Link>
              <p className="text-text-tertiary text-xs mt-4 max-w-lg mx-auto">{terms.disclosure}</p>
            </div>
          </section>
        </Reveal>
      </main>

      {/* Sticky CTA on phones — the button is always one tap away. */}
      <div className="lg:hidden fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-background/90 backdrop-blur-md px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <Link href={onboardingHref} className="flex items-center justify-center gap-2 w-full bg-accent text-black font-black rounded-xl py-3.5">
          Start {shortName} <ArrowRight className="w-4 h-4" />
        </Link>
      </div>

      {related.length > 0 && (
        <section className="max-w-5xl mx-auto px-5 pb-24">
          <Reveal>
            <h2 className="text-sm font-bold uppercase tracking-[0.16em] text-text-tertiary border-b border-white/8 pb-4">
              Similar programs
            </h2>
          </Reveal>
          <div className="grid gap-5 sm:grid-cols-3 mt-6">
            {related.map((r, i) => (
              <Reveal key={r.slug} delay={i * 0.05}>
                <ProgramCard p={r} />
              </Reveal>
            ))}
          </div>
        </section>
      )}

      <PublicFooter appName={brand.appName} />
    </div>
  );
}
