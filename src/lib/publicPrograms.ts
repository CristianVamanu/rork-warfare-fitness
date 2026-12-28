import { withHouseSwaps } from './houseSwaps';
import 'server-only';
import { cache } from 'react';
import { getAdminApp, getAdminDb } from '@/lib/firebase-admin';
import { MOCK_PROGRAMS } from '@/lib/programs';
import { slugify } from '@/lib/slug';
import { ttlCache } from '@/lib/ttlCache';
import type { Program } from '@/types';

/**
 * The public, indexable view of the program catalogue.
 *
 * Shared by /api/public/programs (the landing page's fetch) and by the
 * /programs pages, so the two cannot drift into disagreeing about which
 * programs exist — which they already did once, when the app filtered
 * hiddenMocks and the landing page filtered both hidden and deleted.
 *
 * Server-only: it reads with the Admin SDK, which bypasses security rules.
 */

/**
 * URL-safe slug from a program name. Re-exported from the neutral
 * slug.ts (no server-only import) so a client component — the share
 * button — can build the identical slug without pulling firebase-admin
 * into the client bundle.
 */
export const programSlug = slugify;

export interface PublicProgram extends Program {
  slug: string;
}

/**
 * Memoised per request. generateMetadata and the page body both need the
 * catalogue, and each call was a fresh collection read plus two config reads —
 * about five round trips to render one page. React's cache() dedupes them
 * within a single render pass.
 */
/** How long the catalogue is reused across requests. An admin edit shows on the public pages within this time. */
const CATALOGUE_TTL_MS = 60_000;

export const getPublicPrograms = cache((): Promise<PublicProgram[]> => ttlCache('public-programs', CATALOGUE_TTL_MS, loadPublicPrograms));

async function loadPublicPrograms(): Promise<PublicProgram[]> {
  const app = getAdminApp();
  let firestorePrograms: Program[] = [];
  let deletedIds = new Set<string>();
  let builtinsImported = false;

  if (app) {
    const db = getAdminDb(app);
    const [progsSnap, deletedSnap, configSnap] = await Promise.all([
      db.collection('programs').where('isPublic', '==', true).get(),
      db.collection('config').doc('deletedMocks').get(),
      db.collection('system').doc('config').get(),
    ]);
    firestorePrograms = progsSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Program, 'id'>) }))
      // Coaching programs are assigned, and a member's own program is theirs alone: neither is ever listed publicly.
        .filter((p) => !['coaching', 'personal'].includes((p as Program & { visibility?: string }).visibility ?? ''));
    deletedIds = new Set((deletedSnap.data()?.ids as string[]) ?? []);
    builtinsImported = configSnap.data()?.builtinsImported === true;
  }

  const fpIds = new Set(firestorePrograms.map((p) => p.id));
  const mocks = builtinsImported
    ? []
    // isPublic is checked on the seeds too. The Firestore query already filters
    // on it; the seeds were filtered only by deletion, so a built-in marked
    // private would have been published anyway. Inert today — every remaining
    // seed is public — but the asymmetry is the kind that bites later.
    : MOCK_PROGRAMS.filter((p) => !fpIds.has(p.id) && !deletedIds.has(p.id) && p.isPublic !== false);

  return [...firestorePrograms, ...mocks]
    .map((p) => ({ ...withHouseSwaps(p), slug: programSlug(p.name) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function getPublicProgramBySlug(slug: string): Promise<PublicProgram | null> {
  const all = await getPublicPrograms();
  return all.find((p) => p.slug === slug) ?? null;
}
