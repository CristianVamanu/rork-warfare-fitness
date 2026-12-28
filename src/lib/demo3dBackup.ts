import fs from 'fs/promises';
import path from 'path';
import { ListObjectsV2Command, PutObjectCommand, type S3Client } from '@aws-sdk/client-s3';

/** Where the copy lives in the bucket. Nothing outside this folder is read, changed or removed. */
export const BACKUP_PREFIX = 'demo3d/';
const TYPES: Record<string, string> = { '.bin': 'application/octet-stream', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.txt': 'text/plain; charset=utf-8' };

export interface BackupState { total: number; saved: number; bytes: number }

async function onDisk(root: string) {
  const files: { key: string; file: string; size: number }[] = [];
  const walk = async (dir: string) => {
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) await walk(file);
      else if (entry.isFile()) files.push({ key: BACKUP_PREFIX + path.relative(root, file).split(path.sep).join('/'), file, size: (await fs.stat(file)).size });
    }
  };
  await walk(root);
  return files;
}

async function inBucket(client: S3Client, bucket: string) {
  const sizes = new Map<string, number>();
  let token: string | undefined;
  do {
    const page = await client.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: BACKUP_PREFIX, ContinuationToken: token }));
    for (const o of page.Contents ?? []) if (o.Key) sizes.set(o.Key, o.Size ?? -1);
    token = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (token);
  return sizes;
}

/**
 * Copies the 3D exercise files to the bucket, only the ones that are not
 * there yet (or are there with another size), for at most `ms`. Call it again
 * until `saved` is `total`: a stopped copy carries on where it was. With
 * ms = 0 it only counts.
 */
export async function backUpDemos(client: S3Client, bucket: string, root: string, ms: number): Promise<BackupState> {
  const [files, there] = await Promise.all([onDisk(root), inBucket(client, bucket)]);
  const missing = files.filter((f) => there.get(f.key) !== f.size);
  let saved = files.length - missing.length;
  const stop = Date.now() + ms;
  const next = async (): Promise<void> => {
    while (missing.length && Date.now() < stop) {
      const f = missing.shift()!;
      await client.send(new PutObjectCommand({
        Bucket: bucket, Key: f.key, Body: await fs.readFile(f.file),
        ContentType: TYPES[path.extname(f.file)] ?? 'application/octet-stream', CacheControl: 'public, max-age=31536000, immutable',
      }));
      saved++;
    }
  };
  await Promise.all(Array.from({ length: 8 }, next));
  return { total: files.length, saved, bytes: files.reduce((n, f) => n + f.size, 0) };
}
