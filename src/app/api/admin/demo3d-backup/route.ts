export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Admin only: a second copy of the 3D exercise files (public/demo3d) in the
 * R2 bucket. The app itself serves them from the site; this copy is there for
 * the day the server is lost or moved. GET counts, POST copies for up to 25
 * seconds (Cloudflare cuts long requests off) and is called until it is done.
 */
import path from 'path';
import { NextRequest, NextResponse } from 'next/server';
import { verifyAdmin } from '@/lib/verifyAdmin';
import { getR2Client } from '@/lib/r2';
import { getSecret } from '@/lib/secrets';
import { backUpDemos } from '@/lib/demo3dBackup';

async function run(req: NextRequest, ms: number) {
  try {
    const check = await verifyAdmin(req);
    if ('error' in check) return NextResponse.json({ error: check.error }, { status: check.status });
    const [client, bucket] = await Promise.all([getR2Client(), getSecret('R2_BUCKET_NAME')]);
    if (!client || !bucket) return NextResponse.json({ error: 'R2 not configured' }, { status: 500 });
    return NextResponse.json(await backUpDemos(client, bucket, path.join(process.cwd(), 'public', 'demo3d'), ms));
  } catch (err) {
    console.error('[admin/demo3d-backup]', err);
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}

export const GET = (req: NextRequest) => run(req, 0);
export const POST = (req: NextRequest) => run(req, 25_000);
