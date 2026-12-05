import { NextResponse } from 'next/server';
import { getSecret } from '@/lib/secrets';
import { buildAppleAppSite } from '@/lib/appleAppSite';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * iPhone's "which links open the app" file, at
 * /.well-known/apple-app-site-association (rewritten here by next.config.js).
 * Built from the Apple Team ID already saved for push notifications
 * (APPLE_TEAM_ID); without it there is nothing truthful to serve, so 404.
 * Apple wants JSON with no redirect and no file extension.
 */
export async function GET() {
  const team = await getSecret('APPLE_TEAM_ID').catch(() => null);
  const body = buildAppleAppSite(team);
  if (!body) return NextResponse.json({ error: 'not configured' }, { status: 404 });
  return NextResponse.json(body, { headers: { 'Cache-Control': 'public, max-age=3600' } });
}
