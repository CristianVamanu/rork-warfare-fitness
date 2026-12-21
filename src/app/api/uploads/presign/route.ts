export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Authed-user presign — issues a presigned PUT URL for uploading directly to
 * Cloudflare R2 from the browser (no egress fees, unlike Firebase Storage).
 * Unlike /api/admin/r2-presign, this is open to any signed-in user, but the
 * folder is forced under their own uid so nobody can write into another
 * user's path or an admin-only folder (exerciseLibrary, branding).
 */

import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { verifyAuthed } from '@/lib/verifyAdmin';
import { rateLimit } from '@/lib/rateLimit';
import { getR2Client, r2PublicUrl } from '@/lib/r2';
import { getSecret } from '@/lib/secrets';
import { SUPPORT_MAX_BYTES } from '@/lib/supportLimits';
import { getAdminDb, getAdminApp } from '@/lib/firebase-admin';
import { resolveConfiguredDailyLimit } from '@/lib/usageLimit';
import { PRIVATE_ROOTS, toPrivateRef } from '@/lib/privateMedia';
import { uploadTypeAllowed, maxBytesForType } from '@/lib/uploadTypes';

const ALLOWED_ROOTS = ['prPosts', 'progressPhotos', 'community', 'support', 'avatars'];
/** Default when the admin has not set one (Admin → Settings → Community Uploads / Day). */
const DEFAULT_COMMUNITY_UPLOADS_PER_DAY = 20;

// Per-root size ceilings. A support attachment is a screenshot or, more often
// than the old 20MB ceiling allowed for, a screen recording of a bug being
// reproduced — the reports that most need a video are the ones that take
// longest to capture. Still bounded well under the global limit below so a
// support form never becomes the cheapest way to push 200MB into the bucket.
const ROOT_MAX_SIZE_BYTES: Record<string, number> = {
  support: SUPPORT_MAX_BYTES,
  // A profile picture is resized to 512px client-side before upload, so a
  // real one is well under 1MB; the cap leaves room for a phone that skipped
  // the resize without opening the bucket to video under this root.
  avatars: 5 * 1024 * 1024,
};
// PR posts legitimately need video (lift proof), everything else here is
// images — but nothing previously restricted contentType at all, so any
// signed-in user could presign a PUT for e.g. text/html or SVG-with-script
// under their own path. Generous enough for real phone-camera video/photos,
// small enough to bound storage cost per upload.
// Excludes image/svg+xml specifically — an SVG can carry a <script>, and
// it's served back from the public R2 bucket as active content, unlike a
// real raster image or video.
const ALLOWED_CONTENT_TYPE = /^(image|video)\//;
const DISALLOWED_CONTENT_TYPE = /^image\/svg\+xml$/i;
const MAX_SIZE_BYTES = 200 * 1024 * 1024; // 200MB — covers a real phone video clip

export async function POST(req: NextRequest) {
  try {
    const check = await verifyAuthed(req);
    if ('error' in check) {
      return NextResponse.json({ error: check.error }, { status: check.status });
    }

    // Nothing bounded how often one account could mint upload URLs, and the
    // ceiling per URL is 100MB. An account looping this fills the bucket as
    // fast as its connection allows, and R2 bills for what is stored. Sixty an
    // hour is far above any real session — a photo, a clip, a progress
    // picture — and far below what an abusive loop needs to be worth running.
    const limit = await rateLimit({ scope: 'uploads-presign', key: check.uid, windowMs: 60 * 60_000, max: 60 });
    if (!limit.allowed) {
      return NextResponse.json(
        { error: 'Too many uploads in a short time — try again shortly.', retryAfter: limit.retryAfterSeconds },
        { status: 429 },
      );
    }

    const client = await getR2Client();
    const bucket = await getSecret('R2_BUCKET_NAME');
    if (!client || !bucket) {
      return NextResponse.json({ error: 'R2 not configured' }, { status: 500 });
    }

    const { filename, contentType, root, sizeBytes } = await req.json();
    if (!filename || typeof filename !== 'string') {
      return NextResponse.json({ error: 'filename is required' }, { status: 400 });
    }
    if (!contentType || typeof contentType !== 'string' || !ALLOWED_CONTENT_TYPE.test(contentType) || DISALLOWED_CONTENT_TYPE.test(contentType)
        || !uploadTypeAllowed(contentType, filename)) {
      return NextResponse.json({ error: 'Only photos (JPG, PNG, WebP, HEIC, GIF) or videos (MP4, MOV, WebM) can be uploaded' }, { status: 400 });
    }
    // Resolved before the size check, because the ceiling is per-root.
    const safeRoot = typeof root === 'string' && ALLOWED_ROOTS.includes(root) ? root : ALLOWED_ROOTS[0];

    // Community media has its own daily ceiling on top of the hourly one
    // above. The hourly limit stops a loop; this stops a person. Twenty
    // photos and clips a day is more than any genuine member posts and far
    // fewer than a feed can be flooded with.
    //
    // Admins are exempt. The cap used to count against them too, and the
    // day the challenges shipped the admin uploaded a six-slide carousel a
    // few times over (plus a poster frame per clip) and every upload in the
    // app — theirs and the community's from their account — refused with
    // "Failed to upload" until midnight. An admin publishing content is not
    // the flood this guards against; the hourly limit above still applies.
    if (safeRoot === 'community') {
      const app = getAdminApp();
      const role = app
        ? await getAdminDb(app).collection('users').doc(check.uid).get().then((s) => s.data()?.role as string | undefined).catch(() => undefined)
        : undefined;
      const perDay = role === 'admin' ? Number.POSITIVE_INFINITY : app
        ? await resolveConfiguredDailyLimit(app, 'communityUploadsDailyLimit', DEFAULT_COMMUNITY_UPLOADS_PER_DAY).catch(() => DEFAULT_COMMUNITY_UPLOADS_PER_DAY)
        : DEFAULT_COMMUNITY_UPLOADS_PER_DAY;
      const daily = Number.isFinite(perDay)
        ? await rateLimit({ scope: 'uploads-community-day', key: check.uid, windowMs: 24 * 60 * 60_000, max: perDay })
        : { allowed: true as const, retryAfterSeconds: 0 };
      if (!daily.allowed) {
        return NextResponse.json(
          { error: `That's the most photos and clips one account can post in a day (${perDay}). Try again tomorrow.`, retryAfter: daily.retryAfterSeconds },
          { status: 429 },
        );
      }
    }
    const maxBytes = Math.min(ROOT_MAX_SIZE_BYTES[safeRoot] ?? MAX_SIZE_BYTES, maxBytesForType(contentType));
    if (typeof sizeBytes !== 'number' || sizeBytes <= 0 || sizeBytes > maxBytes) {
      return NextResponse.json({ error: `File must be under ${maxBytes / (1024 * 1024)}MB` }, { status: 400 });
    }

    const safeName = filename.replace(/\s+/g, '_').replace(/[^a-zA-Z0-9._-]/g, '');
    // The bucket is public-read by URL, so the key IS the access control.
    // `${uid}/${Date.now()}_${name}` was guessable: anyone who knew a uid
    // could walk the millisecond space for their support screenshots and
    // body-progress photos. 128 random bits make the URL a capability —
    // shareable on purpose, not enumerable. (A private bucket with signed
    // reads is the fuller fix and needs the bucket flipped in Cloudflare;
    // this closes enumeration without breaking any <img src> in the app.)
    const nonce = crypto.randomBytes(16).toString('hex');
    const key = `${safeRoot}/${check.uid}/${Date.now()}_${nonce}_${safeName}`;

    // Body-progress photos go to the private bucket when one is configured.
    // Nothing in it is reachable by link; the app shows them through
    // short-lived signed links issued only to the owner and staff
    // (/api/uploads/read-urls). Without a private bucket the behaviour is
    // unchanged: the public bucket and an unguessable link.
    const privateBucket = (PRIVATE_ROOTS as readonly string[]).includes(safeRoot)
      ? ((await getSecret('R2_PRIVATE_BUCKET_NAME').catch(() => '')) || '')
      : '';

    const command = new PutObjectCommand({
      Bucket: privateBucket || bucket,
      Key: key,
      ContentType: contentType,
      // R2/S3 rejects the actual PUT if its real body size doesn't match —
      // this is what makes the sizeBytes check above load-bearing rather
      // than just a UI-trusted number.
      ContentLength: sizeBytes,
    });

    const uploadUrl = await getSignedUrl(client, command, { expiresIn: 300 });

    return NextResponse.json({
      uploadUrl,
      key,
      publicUrl: privateBucket ? toPrivateRef(key) : await r2PublicUrl(key),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
