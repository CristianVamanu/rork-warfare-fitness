import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { ListObjectsV2Command, PutObjectCommand, type S3Client } from '@aws-sdk/client-s3';
import { expect, it } from 'vitest';
import { backUpDemos } from './demo3dBackup';

it('copies only what is missing or different, and only counts with no time', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'demo3d-'));
  await fs.mkdir(path.join(root, 'clips'));
  await fs.writeFile(path.join(root, 'clips/a.bin'), 'aaaa');
  await fs.writeFile(path.join(root, 'clips/b.bin'), 'bb');
  await fs.writeFile(path.join(root, 'LICENSE.txt'), 'MIT');
  const bucket = new Map([['demo3d/clips/a.bin', 4], ['demo3d/clips/b.bin', 1]]);
  const puts: string[] = [];
  const client = { send: async (c: unknown) => {
    if (c instanceof ListObjectsV2Command) return { Contents: [...bucket].map(([Key, Size]) => ({ Key, Size })) };
    const { Key, Body } = (c as PutObjectCommand).input;
    puts.push(Key!); bucket.set(Key!, (Body as Buffer).length);
  } } as unknown as S3Client;
  expect(await backUpDemos(client, 'x', root, 0)).toEqual({ total: 3, saved: 1, bytes: 9 });
  expect(puts).toEqual([]);
  expect(await backUpDemos(client, 'x', root, 5000)).toEqual({ total: 3, saved: 3, bytes: 9 });
  expect(puts.sort()).toEqual(['demo3d/LICENSE.txt', 'demo3d/clips/b.bin']);
  await fs.rm(root, { recursive: true });
});
