import { describe, it, expect, vi } from 'vitest';
vi.mock('@/lib/secrets', () => ({ getSecret: vi.fn(async () => '') }));
import crypto from 'crypto';
import { normalizeP8 } from './apns';

const { privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
const signs = (k: string | null) => { crypto.sign('sha256', Buffer.from('x'), { key: k!, dsaEncoding: 'ieee-p1363' }); return true; };

describe('normalizeP8', () => {
  it('takes the file text as it is', () => expect(signs(normalizeP8(pem))).toBe(true));
  it('rebuilds a key pasted without line breaks', () => expect(signs(normalizeP8(pem.replace(/\n/g, ' ')))).toBe(true));
  it('takes base64 of the file', () => expect(signs(normalizeP8(Buffer.from(pem).toString('base64')))).toBe(true));
  it('rejects junk', () => { expect(normalizeP8('')).toBeNull(); expect(normalizeP8('hello')).toBeNull(); });
});
