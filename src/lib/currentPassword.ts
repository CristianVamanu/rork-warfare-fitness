/**
 * Is this the account's current password?
 *
 * A reset link let someone "change" their password to the one they already
 * had, which is not a reset at all (and no help if the old one leaked).
 * Firebase has no such check, so this asks it the only way a browser can:
 * by signing in with the candidate. It is done on a separate, throwaway
 * Firebase app kept in memory, so the page's own session is never touched:
 * nobody is signed in or out by it, and nothing is stored.
 *
 * Answers false whenever it cannot tell (offline, rate-limited): a check
 * that cannot run must not stop someone resetting their password.
 */
import { initializeApp, deleteApp, type FirebaseApp } from 'firebase/app';
import { initializeAuth, inMemoryPersistence, signInWithEmailAndPassword, signOut, connectAuthEmulator } from 'firebase/auth';
import app, { auth } from '@/lib/firebase';

let n = 0;
export async function isCurrentPassword(email: string, password: string): Promise<boolean> {
  if (!email || !password) return false;
  let probe: FirebaseApp | null = null;
  try {
    probe = initializeApp(app.options, `password-check-${++n}`);
    const a = initializeAuth(probe, { persistence: inMemoryPersistence });
    // Same server as the page's own sign-in (the local emulator, when that is in use).
    const emu = auth.emulatorConfig;
    if (emu) connectAuthEmulator(a, `${emu.protocol}://${emu.host}${emu.port ? `:${emu.port}` : ''}`, { disableWarnings: true });
    await signInWithEmailAndPassword(a, email, password);
    await signOut(a).catch(() => {});
    return true;
  } catch {
    return false;
  } finally {
    if (probe) void deleteApp(probe).catch(() => {});
  }
}
