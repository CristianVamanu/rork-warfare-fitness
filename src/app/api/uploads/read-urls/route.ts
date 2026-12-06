export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Hands out short-lived signed links for private media (progress photos kept
 * in the private bucket — see src/lib/privateMedia.ts).
 *
 * A link is only issued to the member the photo belongs to, their own
 * trainer, or an admin: the same people firestore.rules lets read the
 * progressPhotos document.
 */

import { NextRequest, NextResponse } from 'next/server';
import { GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { verifyAuthedNotTfaPending } from '@/lib/verifyAdmin';
import { getR2Client } from '@/lib/r2';
import { getSecret } from '@/lib/secrets';
import { getAdminApp, getAdminDb } from '@/lib/firebase-admin';
import { privateKeyOf, ownerOfPrivateKey } from '@/lib/privateMedia';

const MAX_REFS = 200;
const LINK_SECONDS = 60 * 60;

export async function POST(req: NextRequest) {
  try {
    const check = await verifyAuthedNotTfaPending(req);
    if ('error' in check) {
      return NextResponse.json({ error: check.error }, { status: check.status });
    }

    const body = await req.json().catch(() => null);
    const refs: unknown = body?.refs;
    if (!Array.isArray(refs) || refs.length === 0 || refs.length > MAX_REFS) {
      return NextResponse.json({ error: `refs must be a list of 1 to ${MAX_REFS} references` }, { status: 400 });
    }

    const client = await getR2Client();
    const bucket = await getSecret('R2_PRIVATE_BUCKET_NAME');
    if (!client || !bucket) {
      return NextResponse.json({ error: 'Private storage is not configured' }, { status: 500 });
    }

    // Who the caller may see, decided once per owner rather than per photo.
    const app = getAdminApp();
    const db = app ? getAdminDb(app) : null;
    let callerRole: string | undefined;
    const allowedOwner = new Map<string, boolean>();
    const mayRead = async (owner: string): Promise<boolean> => {
      if (owner === check.uid) return true;
      const known = allowedOwner.get(owner);
      if (known !== undefined) return known;
      let ok = false;
      if (db) {
        if (callerRole === undefined) {
          callerRole = ((await db.collection('users').doc(check.uid).get()).data()?.role as string | undefined) ?? 'user';
        }
        if (callerRole === 'admin') ok = true;
        else if (callerRole === 'trainer') {
          ok = (await db.collection('users').doc(owner).get()).data()?.trainerId === check.uid;
        }
      }
      allowedOwner.set(owner, ok);
      return ok;
    };

    const urls: Record<string, string> = {};
    for (const ref of refs) {
      const key = privateKeyOf(ref);
      const owner = key ? ownerOfPrivateKey(key) : null;
      if (!key || !owner) continue;            // not a reference we issue links for
      if (!(await mayRead(owner))) continue;   // not theirs: simply absent from the answer
      urls[ref as string] = await getSignedUrl(client, new GetObjectCommand({ Bucket: bucket, Key: key }), { expiresIn: LINK_SECONDS });
    }

    return NextResponse.json({ urls, expiresInSeconds: LINK_SECONDS });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
