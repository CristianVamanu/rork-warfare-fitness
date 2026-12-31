import { describe, it, expect, vi, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
vi.mock('@/lib/secrets', () => ({ getSecret: async () => '' }));
import { GET } from './route';

const ask = (type: string | null) => {
  vi.stubGlobal('fetch', async () => new Response('x', { headers: type ? { 'content-type': type } : {} }));
  return GET(new NextRequest('https://app.test/api/media/audio?src=' + encodeURIComponent('https://pub-1.r2.dev/a')));
};
afterEach(() => vi.unstubAllGlobals());

describe('audio passthrough', () => {
  it('plays sound, and files stored with no useful type', async () => {
    expect((await ask('audio/mpeg')).headers.get('content-type')).toBe('audio/mpeg');
    const raw = await ask('application/octet-stream');
    expect([raw.status, raw.headers.get('content-type')]).toEqual([200, 'audio/mpeg']);
  });
  it('never serves a web page or a picture from someone else on our address', async () => {
    for (const t of ['text/html; charset=utf-8', 'image/svg+xml', 'application/xhtml+xml', 'application/javascript']) expect((await ask(t)).status).toBe(415);
  });
});
