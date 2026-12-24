import type { Metadata } from 'next';
import { getPublicPrograms } from '@/lib/publicPrograms';
import { getPublicBranding } from '@/lib/publicBranding';
import { PublicNav } from '@/components/public/PublicNav';
import { PublicFooter } from '@/components/public/PublicFooter';
import { pickCard, pickOrder } from '@/lib/freePlanPick';
import { cycleWeeksOf, isOngoing, totalSessions } from '@/lib/programLength';
import type { PublicProgram } from '@/lib/publicPrograms';
import { ProgramLibrary, type LibraryCard } from './ProgramLibrary';

export const revalidate = 3600;

export async function generateMetadata(): Promise<Metadata> {
  const [programs, brand] = await Promise.all([getPublicPrograms(), getPublicBranding()]);
  return {
    title: `Training Programs — ${brand.appName}`,
    description:
      `${programs.length} structured training programs: fat loss, muscle, strength ` +
      `and endurance. Full week-by-week plans with sets, reps and progression.`,
    alternates: { canonical: '/programs' },
  };
}

function libraryCard(p: PublicProgram): LibraryCard {
  const card = pickCard(p, `/programs/${p.slug}`);
  const facts: [string, string][] = [];
  if (isOngoing(p)) {
    const cycle = cycleWeeksOf(p) ?? 1;
    facts.push(['Ongoing', cycle > 1 ? `${cycle}-week cycle` : 'repeats weekly']);
  } else facts.push([String(p.weeks), p.weeks === 1 ? 'week' : 'weeks']);
  facts.push([String(p.daysPerWeek), p.daysPerWeek === 1 ? 'day a week' : 'days a week']);
  const sessions = totalSessions(p);
  if (sessions) facts.push([String(sessions), 'sessions']);
  if (p.level) facts.push([p.level, 'level']);
  // Admin descriptions can carry markdown and line breaks; this is a short plain excerpt.
  const description = (p.description ?? '').replace(/\*\*|^#+\s*/gm, '').replace(/\s+/g, ' ').trim();
  return { ...card, goal: p.goal, facts, description: description.length > 420 ? `${description.slice(0, 420).replace(/\s+\S*$/, '')}…` : description };
}

export default async function ProgramsIndexPage() {
  const [programs, brand] = await Promise.all([getPublicPrograms(), getPublicBranding()]);
  const nav = <PublicNav programs={programs.map((p) => ({ name: p.name, slug: p.slug }))} logoUrl={brand.logoUrl} appName={brand.appName} />;

  return (
    <div className="min-h-screen bg-background">
      {programs.length === 0
        ? <>{nav}<main className="max-w-5xl mx-auto px-5 py-24 text-text-secondary">No programs published yet.</main></>
        : <ProgramLibrary cards={pickOrder(programs).map(libraryCard)} nav={nav} />}
      <PublicFooter appName={brand.appName} flush={programs.length > 0} />
    </div>
  );
}
