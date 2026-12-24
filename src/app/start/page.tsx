export const dynamic = 'force-dynamic';

import type { Metadata } from 'next';
import { getLandingSettings } from '@/lib/serverConfig';
import { trialNote } from '@/lib/trialNote';
import { getPublicPrograms } from '@/lib/publicPrograms';
import { DEFAULT_THEME, normalizeTheme, themeById } from '@/lib/themes';
import { StartGoal } from '@/components/landing/StartGoal';

// Ad landing page (see StartGoal.tsx). Kept out of search results: the home
// page is the one Google should rank.
export const metadata: Metadata = { title: 'Build your training plan in 2 minutes | Warfare Fitness', robots: { index: false, follow: false }, alternates: { canonical: '/' } };

export default async function Page() {
  const [{ membership }, programs] = await Promise.all([getLandingSettings(), getPublicPrograms().catch(() => [])]);
  // Light or dark follows the app's default theme (Admin), the same for every visitor and browser.
  const light = themeById(normalizeTheme(membership?.defaultTheme) ?? DEFAULT_THEME).mode === 'light';
  return <StartGoal note={trialNote(membership)} programs={programs.length || 16} light={light} />;
}
