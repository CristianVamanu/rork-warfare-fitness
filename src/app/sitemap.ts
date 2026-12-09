import type { MetadataRoute } from 'next';
import { getPublicPrograms } from '@/lib/publicPrograms';
import { UNIT_STANDARDS, slugFor } from '@/lib/ptStandards';
import { PUBLIC_TOOLS } from '@/lib/publicTools';

// This is a single-tenant, mostly-authenticated app — the only truly public,
// worth-indexing pages are the marketing/auth surface. Everything past login
// is excluded in robots.ts anyway, so there's nothing more to list here.
//
// /trainers, /download, and /b2b-terms are all public and NOT disallowed in
// robots.ts (unlike /dashboard, /training, etc.) — /trainers in particular
// is the real lead-gen page for the B2B white-label offer, so it belongs
// here just as much as /login or /terms.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://warfarefitness.com';
  const now = new Date();
  const staticRoutes: MetadataRoute.Sitemap = [
    { url: appUrl, lastModified: now, changeFrequency: 'weekly', priority: 1 },
    { url: `${appUrl}/login`, lastModified: now, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${appUrl}/onboarding`, lastModified: now, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${appUrl}/trainers`, lastModified: now, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${appUrl}/partners`, lastModified: now, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${appUrl}/challenges`, lastModified: now, changeFrequency: 'weekly', priority: 0.8 },
    { url: `${appUrl}/ripz`, lastModified: now, changeFrequency: 'monthly', priority: 0.8 },
    { url: `${appUrl}/download`, lastModified: now, changeFrequency: 'monthly', priority: 0.4 },
    { url: `${appUrl}/terms`, lastModified: now, changeFrequency: 'yearly', priority: 0.2 },
    { url: `${appUrl}/privacy`, lastModified: now, changeFrequency: 'yearly', priority: 0.2 },
    { url: `${appUrl}/b2b-terms`, lastModified: now, changeFrequency: 'yearly', priority: 0.2 },
    // The standards pages are the most searchable thing on this domain.
    // People look up "marine recon pft requirements" every day of the year,
    // and unlike a video these keep earning once they rank.
    { url: `${appUrl}/standards`, lastModified: now, changeFrequency: 'monthly', priority: 0.9 },
    ...UNIT_STANDARDS.map((s) => ({
      url: `${appUrl}/standards/${slugFor(s.id)}`,
      lastModified: now,
      changeFrequency: 'monthly' as const,
      priority: 0.8,
    })),
    // Free calculators: each one answers a search people make all year.
    { url: `${appUrl}/tools`, lastModified: now, changeFrequency: 'monthly', priority: 0.8 },
    ...PUBLIC_TOOLS.map((t) => ({
      url: `${appUrl}/tools/${t.slug}`,
      lastModified: now,
      changeFrequency: 'monthly' as const,
      priority: 0.8,
    })),
  ];

  // One entry per public program. These are the only pages on this app with
  // real, searchable content — everything else here is marketing, auth or
  // legal boilerplate. A failure to read them must not take the whole sitemap
  // down, so the static list above still stands on its own.
  try {
    const programs = await getPublicPrograms();
    return [
      ...staticRoutes,
      { url: `${appUrl}/programs`, lastModified: now, changeFrequency: 'weekly' as const, priority: 0.9 },
      ...programs.map((p) => ({
        url: `${appUrl}/programs/${p.slug}`,
        lastModified: now,
        changeFrequency: 'monthly' as const,
        priority: 0.8,
      })),
    ];
  } catch {
    return staticRoutes;
  }
}
