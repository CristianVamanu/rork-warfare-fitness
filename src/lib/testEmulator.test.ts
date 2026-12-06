import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { clientUsesEmulators, adminUsesEmulator } from './testEmulator';

describe('the emulator switch', () => {
  it('is off by default', () => {
    expect(clientUsesEmulators({})).toBe(false);
    expect(adminUsesEmulator({})).toBe(false);
    expect(clientUsesEmulators({ NODE_ENV: 'development' })).toBe(false);
    expect(adminUsesEmulator({ NODE_ENV: 'development' })).toBe(false);
  });
  it('is on only in a non-production run with its variable set', () => {
    expect(clientUsesEmulators({ NODE_ENV: 'development', NEXT_PUBLIC_WF_EMU: '1' })).toBe(true);
    expect(adminUsesEmulator({ NODE_ENV: 'development', FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080' })).toBe(true);
    expect(clientUsesEmulators({ NODE_ENV: 'test', NEXT_PUBLIC_WF_EMU: '1' })).toBe(true);
  });
  it('can never be on in a production build, whatever the environment says', () => {
    expect(clientUsesEmulators({ NODE_ENV: 'production', NEXT_PUBLIC_WF_EMU: '1' })).toBe(false);
    expect(adminUsesEmulator({ NODE_ENV: 'production', FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080' })).toBe(false);
    expect(adminUsesEmulator({ NODE_ENV: 'production', FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080', NEXT_PUBLIC_WF_EMU: '1' })).toBe(false);
  });
  it('only an exact "1" turns the browser side on', () => {
    for (const v of ['0', 'true', 'yes', '', ' 1']) expect(clientUsesEmulators({ NODE_ENV: 'development', NEXT_PUBLIC_WF_EMU: v })).toBe(false);
  });
  it('reads its variables literally, so the bundler can fill them in for browser code', () => {
    const src = readFileSync('src/lib/testEmulator.ts', 'utf8');
    expect(src).toContain('process.env.NEXT_PUBLIC_WF_EMU');
    expect(src).toContain('process.env.NODE_ENV');
    expect(src).not.toMatch(/=\s*process\.env\s*[,)]/); // never the whole object as a default
  });
  it('the two Firebase setup files connect to an emulator only behind the switch', () => {
    const client = readFileSync('src/lib/firebase.ts', 'utf8'), admin = readFileSync('src/lib/firebase-admin.ts', 'utf8');
    // Browser side: the literal condition (so a production build removes the block), then the two connects.
    const GUARD = "if (process.env.NODE_ENV !== 'production' && process.env.NEXT_PUBLIC_WF_EMU === '1' && typeof window !== 'undefined') {";
    const guard = client.indexOf(GUARD), c = client.indexOf('connectFirestoreEmulator(db'), a = client.indexOf('connectAuthEmulator(auth');
    expect(guard).toBeGreaterThan(-1);
    expect(c).toBeGreaterThan(guard); expect(a).toBeGreaterThan(c);
    expect(a - guard).toBeLessThan(500);
    expect(client.slice(guard, a)).not.toMatch(/\n  \}\n/); // both connects are inside the guarded block
    expect(client.match(/connectFirestoreEmulator\(db/g)).toHaveLength(1);
    expect(client.match(/connectAuthEmulator\(auth/g)).toHaveLength(1);
    // Server side: only through adminUsesEmulator().
    expect(admin.match(/adminUsesEmulator\(\)/g)).toHaveLength(2);
    expect(admin).toMatch(/if \(adminUsesEmulator\(\)\) \{\s+_app = /);
    expect(admin).not.toMatch(/FIRESTORE_EMULATOR_HOST/);
  });
});
