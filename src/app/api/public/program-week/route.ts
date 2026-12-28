export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { getAdminApp, getAdminDb } from '@/lib/firebase-admin';
import { programPool } from '@/lib/programMatch';
import { firstWeek } from '@/lib/programSwaps';
import { rateLimit, clientIp } from '@/lib/rateLimit';
import { staleCache } from '@/lib/staleCache';
import { with3D } from '@/lib/demo3d/find';

/**
 * Week 1 of a program with the swaps on offer, for the "Make it yours" cards
 * in onboarding. The visitor has no account yet, so this is unauthenticated,
 * and it gives out only what those cards show: the names, sets and reps of
 * the first week. No later weeks, rest times, effort targets or coaching
 * notes. Public programs only (programPool leaves out coaching and members'
 * own programs). Rate limited per IP, writes nothing.
 */
const KIT = ['minimal', 'home', 'full-gym'];

// Both reads are shared by every visitor and change a few times a week.
const pool = staleCache(programPool, { ttlMs: 60_000, errorTtlMs: 10_000 });
const library = staleCache(async () => {
  const app = getAdminApp();
  if (!app) return [];
  const snap = await getAdminDb(app).collection('exerciseLibrary').get();
  return with3D(snap.docs.map((d) => d.data() as { name: string; aliases?: string[]; muscleGroups?: string[]; videoUrl?: string }));
}, { ttlMs: 5 * 60_000, errorTtlMs: 15_000 });

export async function GET(req: NextRequest) {
  try {
    const limit = await rateLimit({ scope: 'public-program-week', key: clientIp(req), windowMs: 60_000, max: 20 });
    if (!limit.allowed) {
      return NextResponse.json({ error: 'Too many requests' }, { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } });
    }
    const id = req.nextUrl.searchParams.get('id') ?? '';
    const kit = req.nextUrl.searchParams.get('equipment') ?? '';
    const [programs, lib] = await Promise.all([pool(), library()]);
    const program = programs?.find((p) => p.id === id);
    if (!program) return NextResponse.json({ error: 'Program not found' }, { status: 404 });
    return NextResponse.json(
      { days: firstWeek(program, lib ?? [], KIT.includes(kit) ? kit : undefined) },
      { headers: { 'X-Robots-Tag': 'noindex' } },
    );
  } catch (err) {
    console.error('[public/program-week] Error:', err);
    return NextResponse.json({ error: 'Could not load the first week' }, { status: 500 });
  }
}
