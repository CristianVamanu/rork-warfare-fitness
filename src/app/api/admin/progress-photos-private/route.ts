export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/**
 * One-off mover: takes progress photos that were uploaded to the PUBLIC
 * bucket and moves them into the private one, so their old public links stop
 * working.
 *
 * Run from the server itself with the cron secret. Without `"apply": true` it
 * only counts and changes nothing.
 *
 * For each photo, in this order, so a failure part-way never loses a photo:
 *   1. copy the file to the private bucket
 *   2. confirm the copy exists and is the same size
 *   3. point the document at the private copy
 *   4. delete the public file
 * A photo whose link is not under the configured public address (an older
 * Firebase Storage link, or one already moved) is left exactly as it is.
 */

import { NextRequest, NextResponse } from 'next/server';
import { CopyObjectCommand, HeadObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { timingSafeEqualString } from '@/lib/crypto';
import { getR2Client } from '@/lib/r2';
import { getSecret } from '@/lib/secrets';
import { getAdminApp, getAdminDb } from '@/lib/firebase-admin';
import { isPrivateRef, publicProgressPhotoKey, toPrivateRef } from '@/lib/privateMedia';

export async function POST(req: NextRequest) {
  try {
    const secret = process.env.CRON_SECRET;
    if (!secret) return NextResponse.json({ error: 'Server not configured' }, { status: 503 });
    if (!timingSafeEqualString(req.headers.get('authorization') ?? '', `Bearer ${secret}`)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const apply = body?.apply === true;
    const limit = Math.min(Math.max(Number(body?.limit) || 500, 1), 2000);

    const app = getAdminApp();
    const client = await getR2Client();
    const publicBucket = await getSecret('R2_BUCKET_NAME');
    const publicBase = await getSecret('R2_PUBLIC_URL');
    const privateBucket = (await getSecret('R2_PRIVATE_BUCKET_NAME').catch(() => '')) || '';
    if (!app || !client || !publicBucket || !publicBase) {
      return NextResponse.json({ error: 'Storage is not configured' }, { status: 500 });
    }
    if (!privateBucket) {
      return NextResponse.json({ error: 'Set the Progress Photos Bucket Name in Admin → Settings first' }, { status: 400 });
    }
    if (privateBucket === publicBucket) {
      return NextResponse.json({ error: 'The private bucket must not be the public bucket' }, { status: 400 });
    }

    const db = getAdminDb(app);
    const snap = await db.collection('progressPhotos').get();

    let alreadyPrivate = 0;
    let notRecognised = 0;
    let toMove = 0;
    let moved = 0;
    const failures: { id: string; step: string; reason: string }[] = [];

    for (const doc of snap.docs) {
      const url = doc.data().photoUrl as unknown;
      if (isPrivateRef(url)) { alreadyPrivate++; continue; }
      const key = publicProgressPhotoKey(url, publicBase);
      if (!key) { notRecognised++; continue; }
      toMove++;
      if (!apply || moved + failures.length >= limit) continue;

      let step = 'read the public file';
      try {
        const original = await client.send(new HeadObjectCommand({ Bucket: publicBucket, Key: key }));
        step = 'copy to the private bucket';
        await client.send(new CopyObjectCommand({
          Bucket: privateBucket,
          Key: key,
          CopySource: `${publicBucket}/${key.split('/').map(encodeURIComponent).join('/')}`,
        }));
        step = 'confirm the copy';
        const copy = await client.send(new HeadObjectCommand({ Bucket: privateBucket, Key: key }));
        if (copy.ContentLength !== original.ContentLength) throw new Error('the copy is a different size');
        step = 'update the document';
        await doc.ref.update({ photoUrl: toPrivateRef(key) });
        step = 'delete the public file';
        await client.send(new DeleteObjectCommand({ Bucket: publicBucket, Key: key }));
        moved++;
      } catch (err) {
        failures.push({ id: doc.id, step, reason: err instanceof Error ? err.message : String(err) });
      }
    }

    return NextResponse.json({
      mode: apply ? 'apply' : 'dry run — nothing was changed',
      photos: snap.size,
      alreadyPrivate,
      notRecognised,
      inPublicBucket: toMove,
      moved,
      failed: failures.length,
      remaining: apply ? toMove - moved : toMove,
      failures: failures.slice(0, 50),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
