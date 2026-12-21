import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, deleteField, collection, query, where, orderBy, writeBatch, serverTimestamp, type Firestore } from 'firebase/firestore';

/**
 * Firestore rules, exercised against the real rules engine in the emulator.
 *
 * These are the app's actual authorization boundary — every server route
 * re-checks membership, but everything the CLIENT does is governed here
 * alone. The rules had grown to ~700 lines with no test at all, so a wrong
 * character in a deny-list would have silently handed out admin or free
 * membership with nothing to catch it.
 *
 * Requires the emulator: `npm run test:rules` starts it and runs this file.
 */

let env: RulesTestEnvironment;

const ALICE = 'alice';
const BOB = 'bob';
const ADMIN = 'admin1';

/** Seeds documents with rules disabled, so tests start from a real state. */
async function seed(fn: (db: Firestore) => Promise<void>) {
  await env.withSecurityRulesDisabled(async (ctx) => { await fn(ctx.firestore() as unknown as Firestore); });
}

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-warfare',
    firestore: {
      rules: readFileSync('firestore.rules', 'utf8'),
      host: '127.0.0.1',
      port: 8080,
    },
  });
});

afterAll(async () => { await env?.cleanup(); });

beforeEach(async () => {
  await env.clearFirestore();
  await seed(async (db) => {
    await setDoc(doc(db, 'users', ALICE), { role: 'user', displayName: 'Alice', trainerId: null, stats: { streak: 1 } });
    await setDoc(doc(db, 'users', BOB), { role: 'user', displayName: 'Bob', trainerId: null });
    await setDoc(doc(db, 'users', ADMIN), { role: 'admin', displayName: 'Admin' });
    // The installer marker is irrelevant now — the bootstrap exemption it
    // used to unlock has been deleted. Seeded absent on purpose so these
    // tests prove that, rather than passing only because it happens to be set.
    await setDoc(doc(db, 'system', 'config'), { appName: 'Warfare' });
  });
});

const asAlice = () => env.authenticatedContext(ALICE).firestore();
const asBob = () => env.authenticatedContext(BOB).firestore();
const asAdmin = () => env.authenticatedContext(ADMIN).firestore();
const asAnon = () => env.unauthenticatedContext().firestore();

// ── The privilege escalation surface ────────────────────────────────────────

describe('users/{uid} — privileged fields', () => {
  it('lets a user update their own harmless profile fields', async () => {
    await assertSucceeds(updateDoc(doc(asAlice(), 'users', ALICE), { displayName: 'Alice A' }));
  });

  it.each([
    ['role', { role: 'admin' }],
    ['membership', { membership: { status: 'active' } }],
    ['coaching', { coaching: { status: 'active' } }],
    ['purchasedProgramIds', { purchasedProgramIds: ['prog1'] }],
    ['trainerId', { trainerId: 'someone' }],
    ['banned', { banned: false }],
    ['trialUsedAt', { trialUsedAt: null }],
    ['communityStats', { communityStats: { posts: 999 } }],
    ['twoFactorEnabled', { twoFactorEnabled: false }],
    ['twoFactorEmail', { twoFactorEmail: 'attacker@evil.com' }],
  ])('refuses a self-write to %s', async (_name, patch) => {
    await assertFails(updateDoc(doc(asAlice(), 'users', ALICE), patch));
  });

  it('refuses to grant membership even alongside a legitimate field', async () => {
    await assertFails(updateDoc(doc(asAlice(), 'users', ALICE), {
      displayName: 'Alice', membership: { status: 'active' },
    }));
  });

  it('lets an admin write those fields', async () => {
    await assertSucceeds(updateDoc(doc(asAdmin(), 'users', ALICE), { membership: { status: 'active' } }));
  });
});

describe('users/{uid} — creation', () => {
  it('allows a normal signup', async () => {
    const db = env.authenticatedContext('newbie').firestore();
    await assertSucceeds(setDoc(doc(db, 'users', 'newbie'), { role: 'user', displayName: 'New', trainerId: null }));
  });

  // The exact sequence signUp() and AuthContext run for a brand-new account:
  // the profile listener reads the doc before it exists, then signUp writes
  // the full payload with a server timestamp and null photo.
  it('allows the real signup sequence: read own missing doc, then write the full payload', async () => {
    const db = env.authenticatedContext('fresh').firestore();
    await assertSucceeds(getDoc(doc(db, 'users', 'fresh')));
    await assertSucceeds(setDoc(doc(db, 'users', 'fresh'), {
      displayName: 'Fresh', email: 'fresh@example.com', photoURL: null, weightUnit: 'kg',
      role: 'user', trainerId: null, createdAt: serverTimestamp(), lastActive: serverTimestamp(),
      onboardingComplete: false, stats: { streak: 0, powerLevel: 1, totalWorkouts: 0, totalWeightLifted: 0 },
      timezone: 'Europe/London',
    }));
  });

  it('REFUSES self-signup as admin even with no installer marker present', async () => {
    // The regression that mattered: this was permitted for as long as
    // system/installer.installed wasn't exactly true, and that flag was only
    // written at the very end of a browser-side install. Setup is server-side
    // now and this must never be allowed again.
    const db = env.authenticatedContext('attacker').firestore();
    await assertFails(setDoc(doc(db, 'users', 'attacker'), { role: 'admin', displayName: 'Evil', trainerId: null }));
  });

  it('refuses a signup that pre-loads paid state', async () => {
    const db = env.authenticatedContext('n2').firestore();
    await assertFails(setDoc(doc(db, 'users', 'n2'), { role: 'user', membership: { status: 'active' } }));
    await assertFails(setDoc(doc(db, 'users', 'n2'), { role: 'user', purchasedProgramIds: ['p'] }));
  });

  it('refuses creating a doc under someone else\'s uid', async () => {
    await assertFails(setDoc(doc(asAlice(), 'users', 'victim'), { role: 'user' }));
  });
});

// ── Isolation between users ─────────────────────────────────────────────────

describe('users/{uid} — program switch allowance', () => {
  const entryPlan = { membership: { status: 'active', planId: 'conquer' } };

  async function seedEntryMember(used?: number) {
    await seed(async (db) => {
      await setDoc(doc(db, 'config', 'planEntitlements'), {
        // conquer does NOT include premium-programs, so switching is only
        // possible through the allowance.
        membership: { conquer: ['barcode'] },
      });
      // p2 must actually be gated, or the free/non-premium clause in
      // premiumEnrollAllowed lets anyone switch to it and the allowance is
      // never consulted — which is the intended behaviour for a free program.
      await setDoc(doc(db, 'programs', 'p2'), { name: 'Two', isPremium: true });
      await setDoc(doc(db, 'users', ALICE), {
        role: 'user', displayName: 'A', ...entryPlan,
        activeProgram: { programId: 'p1', programName: 'One' },
        ...(used !== undefined ? { programSwitchesUsed: used } : {}),
      });
    });
  }

  it('lets an entry-plan member switch program by spending one', async () => {
    await seedEntryMember();
    await assertSucceeds(updateDoc(doc(asAlice(), 'users', ALICE), {
      activeProgram: { programId: 'p2', programName: 'Two' },
      programSwitchesUsed: 1,
    }));
  });

  it('refuses a switch that does not spend one', async () => {
    await seedEntryMember();
    await assertFails(updateDoc(doc(asAlice(), 'users', ALICE), {
      activeProgram: { programId: 'p2', programName: 'Two' },
    }));
  });

  it('refuses a switch once the allowance is used up', async () => {
    await seedEntryMember(3);
    await assertFails(updateDoc(doc(asAlice(), 'users', ALICE), {
      activeProgram: { programId: 'p2', programName: 'Two' },
      programSwitchesUsed: 4,
    }));
  });

  it('refuses winding the counter back to buy more switches', async () => {
    await seedEntryMember(3);
    await assertFails(updateDoc(doc(asAlice(), 'users', ALICE), { programSwitchesUsed: 0 }));
  });

  it('refuses spending more than one on a single write', async () => {
    await seedEntryMember();
    await assertFails(updateDoc(doc(asAlice(), 'users', ALICE), {
      activeProgram: { programId: 'p2', programName: 'Two' },
      programSwitchesUsed: 2,
    }));
  });

  it('does not charge a switch for a program that was never gated', async () => {
    await seedEntryMember(3);
    await assertSucceeds(updateDoc(doc(asAlice(), 'users', ALICE), {
      activeProgram: { programId: 'free-one', programName: 'Free' },
    }));
  });

  it('does not charge a switch for ordinary progress writes', async () => {
    await seedEntryMember(3);
    await assertSucceeds(updateDoc(doc(asAlice(), 'users', ALICE), {
      activeProgram: { programId: 'p1', programName: 'One', completedWorkouts: 4 },
    }));
  });

  it('lets an admin reset someone\'s allowance', async () => {
    await seedEntryMember(3);
    await seed(async (db) => {
      await setDoc(doc(db, 'users', ADMIN), { role: 'admin', displayName: 'Admin' });
    });
    await assertSucceeds(updateDoc(doc(asAdmin(), 'users', ALICE), { programSwitchesUsed: 0 }));
  });
});

describe('1-to-1 coaching programs', () => {
  // A full-library member: every other gate is open to her, so anything
  // refused below is refused by the coaching rule alone.
  async function seedCoaching(aliceProgram = 'lib1') {
    await seed(async (db) => {
      await setDoc(doc(db, 'config', 'planEntitlements'), { membership: { vanguard: ['premium-programs'] } });
      await setDoc(doc(db, 'programs', 'lib1'), { name: 'Library', isPublic: true, visibility: 'public' });
      await setDoc(doc(db, 'programs', 'lib2'), { name: 'Library two', isPublic: true });
      // Published coaching programs used to be saved with isPublic: true.
      await setDoc(doc(db, 'programs', 'coach1'), { name: 'Built for Bob', isPublic: true, visibility: 'coaching' });
      await setDoc(doc(db, 'users', ALICE), {
        role: 'user', displayName: 'A', membership: { status: 'active', planId: 'vanguard' },
        activeProgram: { programId: aliceProgram, programName: 'x', completedWorkouts: 1 },
      });
    });
  }

  it('refuses a member enrolling herself in a coaching program', async () => {
    await seedCoaching();
    await assertFails(updateDoc(doc(asAlice(), 'users', ALICE), { activeProgram: { programId: 'coach1', programName: 'Built for Bob' } }));
  });

  it('is not fooled by a forged programProgress entry', async () => {
    await seedCoaching();
    await assertSucceeds(updateDoc(doc(asAlice(), 'users', ALICE), { programProgress: { coach1: { programName: 'x', completedWorkouts: 3, totalWorkouts: 10 } } }));
    await assertFails(updateDoc(doc(asAlice(), 'users', ALICE), { activeProgram: { programId: 'coach1', programName: 'Built for Bob' } }));
  });

  it('still lets her switch between library programs', async () => {
    await seedCoaching();
    await assertSucceeds(updateDoc(doc(asAlice(), 'users', ALICE), { activeProgram: { programId: 'lib2', programName: 'Library two' } }));
  });

  it('lets an admin assign one, and the member then log progress on it', async () => {
    await seedCoaching();
    await assertSucceeds(updateDoc(doc(asAdmin(), 'users', ALICE), { activeProgram: { programId: 'coach1', programName: 'Built for Bob', completedWorkouts: 0 } }));
    await assertSucceeds(updateDoc(doc(asAlice(), 'users', ALICE), { activeProgram: { programId: 'coach1', programName: 'Built for Bob', completedWorkouts: 1, lastCompletedDayIndex: 0 } }));
  });

  it('keeps the program itself private to staff and the member it was assigned to', async () => {
    await seedCoaching();
    await assertFails(getDoc(doc(asAlice(), 'programs', 'coach1')));
    await assertSucceeds(getDoc(doc(asAlice(), 'programs', 'lib1')));
    await assertSucceeds(getDoc(doc(asAdmin(), 'programs', 'coach1')));
    await seedCoaching('coach1'); // as if a trainer had assigned it
    await assertSucceeds(getDoc(doc(asAlice(), 'programs', 'coach1')));
    await assertFails(getDoc(doc(asBob(), 'programs', 'coach1')));
  });

  it('refuses a member listing the whole collection, and allows staff', async () => {
    await seedCoaching();
    await assertFails(getDocs(collection(asAlice(), 'programs')));
    await assertSucceeds(getDocs(collection(asAdmin(), 'programs')));
  });
});

// The admin audit (api/admin/coaching-audit) signs in as a throwaway member
// and makes exactly these reads and writes against the live database. This
// pins what each must return under the rules in this repo, so a verdict from
// the audit means the published rules differ, never that the probe is wrong.
describe('the coaching audit probe', () => {
  const enrol = (programId: string, extra: object = {}) =>
    updateDoc(doc(asAlice(), 'users', ALICE), { activeProgram: { programId, programName: 'audit', lastCompletedDayIndex: -1, ...extra } });
  async function seedProbe() {
    await seed(async (db) => {
      await setDoc(doc(db, 'programs', 'a-coach'), { name: 'Audit (temporary 1-to-1)', visibility: 'coaching', isPublic: false, _audit: true });
      await setDoc(doc(db, 'programs', 'a-lib'), { name: 'Audit (temporary library)', visibility: 'personal', ownerId: ALICE, isPublic: false, _audit: true });
      await setDoc(doc(db, 'users', ALICE), { role: 'user', displayName: 'Rules audit', purchasedProgramIds: ['a-coach', 'a-lib'], _audit: true });
    });
  }

  it('is refused the coaching program three ways', async () => {
    await seedProbe();
    await assertFails(enrol('a-coach'));
    await assertFails(getDoc(doc(asAlice(), 'programs', 'a-coach')));
    await assertFails(getDocs(collection(asAlice(), 'programs')));
  });

  it('is allowed the control program', async () => {
    await seedProbe();
    await assertSucceeds(getDoc(doc(asAlice(), 'programs', 'a-lib')));
    await assertSucceeds(enrol('a-lib'));
  });

  it('can open and log on the coaching program once an admin has assigned it', async () => {
    await seedProbe();
    await seed(async (db) => { await setDoc(doc(db, 'users', ALICE), { activeProgram: { programId: 'a-coach', programName: 'audit', lastCompletedDayIndex: -1 } }, { merge: true }); });
    await assertSucceeds(getDoc(doc(asAlice(), 'programs', 'a-coach')));
    await assertSucceeds(enrol('a-coach', { lastCompletedDayIndex: 0, completedWorkouts: 1 }));
  });
});

describe('library programs are unaffected by the coaching rule', () => {
  // The coaching rule sits on every activeProgram write and every program
  // read. These pin the ordinary paths it must leave alone.
  async function seedLibrary(extra: Record<string, unknown> = {}) {
    await seed(async (db) => {
      await setDoc(doc(db, 'programs', 'pub'), { name: 'Public', isPublic: true, visibility: 'public' });
      await setDoc(doc(db, 'programs', 'legacy'), { name: 'Old doc, no visibility field', isPublic: true });
      await setDoc(doc(db, 'programs', 'mine'), { name: 'Built by Alice', visibility: 'personal', ownerId: ALICE });
      await setDoc(doc(db, 'users', ALICE), { role: 'user', displayName: 'A', onboardingComplete: false, ...extra });
    });
  }

  it('a brand-new member is enrolled by the quiz: an admin program, and a seed program with no document', async () => {
    await seedLibrary();
    await assertSucceeds(updateDoc(doc(asAlice(), 'users', ALICE), { activeProgram: { programId: 'pub', programName: 'Public', completedWorkouts: 0, lastCompletedDayIndex: -1 }, onboardingComplete: true }));
    await seedLibrary();
    await assertSucceeds(updateDoc(doc(asAlice(), 'users', ALICE), { activeProgram: { programId: 'p16', programName: 'Alpha Bulk', completedWorkouts: 0, lastCompletedDayIndex: -1 } }));
  });

  it('a member switches between library programs, old-style and personal ones included', async () => {
    await seedLibrary({ activeProgram: { programId: 'pub', programName: 'Public', lastCompletedDayIndex: -1 } });
    await assertSucceeds(updateDoc(doc(asAlice(), 'users', ALICE), { activeProgram: { programId: 'legacy', programName: 'Old', lastCompletedDayIndex: -1 } }));
    await assertSucceeds(updateDoc(doc(asAlice(), 'users', ALICE), { activeProgram: { programId: 'mine', programName: 'Mine', lastCompletedDayIndex: -1 } }));
    await assertSucceeds(updateDoc(doc(asAlice(), 'users', ALICE), { activeProgram: { programId: 'p13', programName: 'Seed', lastCompletedDayIndex: -1 } }));
  });

  it('a member logs progress on the program they are on', async () => {
    await seedLibrary({ activeProgram: { programId: 'pub', programName: 'Public', completedWorkouts: 0, lastCompletedDayIndex: -1 } });
    await assertSucceeds(updateDoc(doc(asAlice(), 'users', ALICE), { activeProgram: { programId: 'pub', programName: 'Public', completedWorkouts: 1, lastCompletedDayIndex: 0 } }));
  });

  it('a member opens any library program, and one that does not exist reads as missing rather than refused', async () => {
    await seedLibrary();
    for (const id of ['pub', 'legacy', 'mine']) await assertSucceeds(getDoc(doc(asAlice(), 'programs', id)));
    const snap = await assertSucceeds(getDoc(doc(asAlice(), 'programs', 'p16')));
    expect(snap.exists()).toBe(false);
    await assertFails(getDoc(doc(asAnon(), 'programs', 'pub')));
  });

  it('an admin assigns a library program and still edits programs', async () => {
    await seedLibrary();
    await assertSucceeds(updateDoc(doc(asAdmin(), 'users', ALICE), { activeProgram: { programId: 'pub', programName: 'Public' } }));
    await assertSucceeds(setDoc(doc(asAdmin(), 'programs', 'pub'), { name: 'Public (edited)', isPublic: true, visibility: 'public' }));
    await assertFails(setDoc(doc(asAlice(), 'programs', 'pub'), { name: 'hacked' }));
  });
});

describe('channel mute', () => {
  async function seedChannelAnd(muteUntil: 'none' | 'forever' | 'past') {
    await seed(async (db) => {
      await setDoc(doc(db, 'channels', 'c1'), { name: 'General', allowUserPosts: true });
      await setDoc(doc(db, 'channels', 'c1', 'posts', 'p1'), { userId: BOB, content: 'hi' });
      await setDoc(doc(db, 'users', ALICE), {
        role: 'user', displayName: 'A',
        ...(muteUntil === 'forever' ? { channelMute: { until: null } } : {}),
        ...(muteUntil === 'past' ? { channelMute: { until: new Date(Date.now() - 60_000) } } : {}),
      });
    });
  }
  const post = () => setDoc(doc(asAlice(), 'channels', 'c1', 'posts', 'new'), { userId: ALICE, content: 'x' });
  const reply = () => setDoc(doc(asAlice(), 'channels', 'c1', 'posts', 'p1', 'replies', 'r1'), { userId: ALICE, content: 'x' });

  it('a muted member can neither post nor reply', async () => {
    await seedChannelAnd('forever');
    await assertFails(post());
    await assertFails(reply());
  });
  it('an expired mute no longer blocks', async () => {
    await seedChannelAnd('past');
    await assertSucceeds(post());
  });
  it('a member cannot lift their own mute', async () => {
    await seedChannelAnd('forever');
    await assertFails(updateDoc(doc(asAlice(), 'users', ALICE), { channelMute: null }));
  });
  it('an admin can mute and unmute', async () => {
    await seedChannelAnd('none');
    await seed(async (db) => { await setDoc(doc(db, 'users', ADMIN), { role: 'admin', displayName: 'Admin' }); });
    await assertSucceeds(updateDoc(doc(asAdmin(), 'users', ALICE), { channelMute: { until: null } }));
    await assertFails(post());
  });
});

describe('user data isolation', () => {
  it('refuses reading another user\'s profile', async () => {
    await assertFails(getDoc(doc(asBob(), 'users', ALICE)));
  });

  it('allows reading your own, and allows an admin to read anyone', async () => {
    await assertSucceeds(getDoc(doc(asAlice(), 'users', ALICE)));
    await assertSucceeds(getDoc(doc(asAdmin(), 'users', ALICE)));
  });

  it('refuses deleting another user', async () => {
    await assertFails(deleteDoc(doc(asBob(), 'users', ALICE)));
  });

  it('scopes events to their owner', async () => {
    await seed(async (db) => {
      await setDoc(doc(db, 'events', 'e1'), { userId: ALICE, type: 'WORKOUT_COMPLETED', trainerId: null, payload: {}, createdAt: new Date() });
    });
    await assertSucceeds(getDoc(doc(asAlice(), 'events', 'e1')));
    await assertFails(getDoc(doc(asBob(), 'events', 'e1')));
  });

  it('refuses writing an event attributed to someone else', async () => {
    await assertFails(setDoc(doc(asBob(), 'events', 'e2'), {
      userId: ALICE, type: 'WORKOUT_COMPLETED', trainerId: null, payload: {}, createdAt: new Date(),
    }));
  });

  it('makes events immutable once written', async () => {
    await seed(async (db) => {
      await setDoc(doc(db, 'events', 'e3'), { userId: ALICE, type: 'WORKOUT_COMPLETED', trainerId: null, payload: {}, createdAt: new Date() });
    });
    await assertFails(updateDoc(doc(asAlice(), 'events', 'e3'), { payload: { calories: 99999 } }));
  });
});

// ── Wearable summaries (native apps) ────────────────────────────────────────

describe('healthDays — wearable summaries written by /api/health/sync', () => {
  const DAY = { userId: ALICE, date: '2026-11-01', steps: 8400, sleepMinutes: 412, source: 'healthconnect' };

  it('lets the owner read their own day and nobody else', async () => {
    await seed(async (db) => { await setDoc(doc(db, 'healthDays', `${ALICE}_2026-11-01`), DAY); });
    await assertSucceeds(getDoc(doc(asAlice(), 'healthDays', `${ALICE}_2026-11-01`)));
    await assertFails(getDoc(doc(asBob(), 'healthDays', `${ALICE}_2026-11-01`)));
    await assertFails(getDoc(doc(asAnon(), 'healthDays', `${ALICE}_2026-11-01`)));
  });

  it('refuses every client write, including the owner planting their own numbers', async () => {
    await assertFails(setDoc(doc(asAlice(), 'healthDays', `${ALICE}_2026-11-02`), { ...DAY, date: '2026-11-02', steps: 99999 }));
    await seed(async (db) => { await setDoc(doc(db, 'healthDays', `${ALICE}_2026-11-01`), DAY); });
    await assertFails(updateDoc(doc(asAlice(), 'healthDays', `${ALICE}_2026-11-01`), { steps: 1 }));
    await assertFails(deleteDoc(doc(asAlice(), 'healthDays', `${ALICE}_2026-11-01`)));
    await assertFails(setDoc(doc(asBob(), 'healthDays', `${BOB}_2026-11-01`), { ...DAY, userId: BOB }));
  });
});

// ── System configuration ────────────────────────────────────────────────────

describe('system/config', () => {
  it('refuses an anonymous write even with no installer marker', async () => {
    // Same deleted exemption as the admin-signup case above.
    await assertFails(setDoc(doc(asAnon(), 'system', 'config'), { appName: 'Pwned' }));
  });

  it('refuses a signed-in non-admin write', async () => {
    await assertFails(setDoc(doc(asAlice(), 'system', 'config'), { appName: 'Pwned' }));
  });

  it('allows an admin write', async () => {
    await assertSucceeds(setDoc(doc(asAdmin(), 'system', 'config'), { appName: 'Warfare' }, { merge: true }));
  });

  it('keeps secrets unreadable by regular users', async () => {
    await seed(async (db) => { await setDoc(doc(db, 'system', 'secrets'), { OPENAI_API_KEY: { ciphertext: 'x' } }); });
    await assertFails(getDoc(doc(asAlice(), 'system', 'secrets')));
  });

  it('refuses an admin write that stores a secret in the public config', async () => {
    await assertFails(setDoc(doc(asAdmin(), 'system', 'config'), { openAiKey: 'sk-x' }, { merge: true }));
    await assertFails(setDoc(doc(asAdmin(), 'system', 'config'), { stripeConfig: { secretKey: 'x' } }, { merge: true }));
  });

  it('lets an admin remove a legacy secret field', async () => {
    await seed(async (db) => { await setDoc(doc(db, 'system', 'config'), { appName: 'W', openAiKey: 'sk-x' }); });
    await assertSucceeds(updateDoc(doc(asAdmin(), 'system', 'config'), { openAiKey: deleteField() }));
  });

  it('keeps admin-only system docs away from members', async () => {
    await seed(async (db) => { await setDoc(doc(db, 'system', 'emailStats'), { sent: 1 }); });
    await assertFails(getDoc(doc(asAlice(), 'system', 'emailStats')));
    await assertSucceeds(getDoc(doc(asAdmin(), 'system', 'emailStats')));
  });
});

// ── Leaderboard ─────────────────────────────────────────────────────────────

describe('leaderboardPublic — retired, admin-only', () => {
  beforeEach(async () => {
    await seed(async (db) => {
      await setDoc(doc(db, 'leaderboardPublic', ALICE), { displayName: 'Alice', xp: 10 });
      await setDoc(doc(db, 'users', ALICE), { xp: 500 }, { merge: true });
    });
  });

  // The public leaderboard was removed from the product. Existing rows are
  // left in place (reversible, and account deletion still clears them via the
  // Admin SDK), but no client may write one — so it cannot quietly come back
  // to life as a rankable surface without a rules change.

  it('refuses a user writing their own row at all', async () => {
    await assertFails(setDoc(doc(asAlice(), 'leaderboardPublic', ALICE), { xp: 500 }, { merge: true }));
  });

  it('refuses writing to someone else\'s row', async () => {
    await assertFails(setDoc(doc(asBob(), 'leaderboardPublic', ALICE), { xp: 0 }, { merge: true }));
  });

  it('still allows an admin to write (account deletion, cleanup)', async () => {
    await assertSucceeds(setDoc(doc(asAdmin(), 'leaderboardPublic', ALICE), { xp: 0 }, { merge: true }));
  });
});

// ── XP bounds on the user document ──────────────────────────────────────────
// XP survives the leaderboard's removal as personal progression, and is still
// computed in the browser — so the per-write cap stays as a sanity bound.

describe('users/{uid} — xp growth', () => {
  beforeEach(async () => {
    await seed(async (db) => { await setDoc(doc(db, 'users', ALICE), { xp: 500 }, { merge: true }); });
  });

  const TODAY = Math.floor(Date.now() / 86_400_000);
  const gain = (from: number, by: number, dayTotal: number, day = TODAY) => ({ xp: from + by, xpDay: day, xpDayTotal: dayTotal });

  it('refuses inflating xp far beyond one workout', async () => {
    await assertFails(updateDoc(doc(asAlice(), 'users', ALICE), { xp: 9_999_999 }));
    await assertFails(updateDoc(doc(asAlice(), 'users', ALICE), gain(500, 1201, 1201)));
  });

  it('allows one workout of xp growth when the day counter is kept', async () => {
    await assertSucceeds(updateDoc(doc(asAlice(), 'users', ALICE), gain(500, 1100, 1100)));
  });

  it('refuses a gain that does not count itself against the day', async () => {
    await assertFails(updateDoc(doc(asAlice(), 'users', ALICE), { xp: 600 }));
    await assertFails(updateDoc(doc(asAlice(), 'users', ALICE), gain(500, 100, 50)));
    await assertFails(updateDoc(doc(asAlice(), 'users', ALICE), gain(500, 100, 100, TODAY + 5)));
    await assertFails(updateDoc(doc(asAlice(), 'users', ALICE), gain(500, 100, 100, TODAY - 5)));
  });

  it('stops repeated gains at the daily cap, and the counter cannot be wound back', async () => {
    let xp = 500, total = 0;
    for (let i = 0; i < 4; i++) { await assertSucceeds(updateDoc(doc(asAlice(), 'users', ALICE), gain(xp, 1100, total + 1100))); xp += 1100; total += 1100; }
    await assertFails(updateDoc(doc(asAlice(), 'users', ALICE), gain(xp, 100, total + 100)));   // 4,500 in a day
    await assertFails(updateDoc(doc(asAlice(), 'users', ALICE), { xpDayTotal: 0 }));              // reset without a gain
    await assertFails(updateDoc(doc(asAlice(), 'users', ALICE), { xpDay: TODAY - 1 }));
    await assertFails(updateDoc(doc(asAlice(), 'users', ALICE), gain(xp, 100, 100, TODAY - 1))); // an earlier day's fresh counter
    await assertSucceeds(updateDoc(doc(asAlice(), 'users', ALICE), { xp: xp - 300 }));           // xp may fall
  });

  it('holds the level to what the xp gives', async () => {
    await assertFails(updateDoc(doc(asAlice(), 'users', ALICE), { powerLevel: 999 }));
    await assertSucceeds(updateDoc(doc(asAlice(), 'users', ALICE), { ...gain(500, 100, 100), powerLevel: 7 }));
    await assertFails(updateDoc(doc(asAlice(), 'users', ALICE), { powerLevel: 8 }));
  });

  it('leaves writes that do not touch xp alone', async () => {
    await assertSucceeds(updateDoc(doc(asAlice(), 'users', ALICE), { displayName: 'Alice B' }));
  });
});

describe('users/{uid} — the one free try of a locked tool', () => {
  beforeEach(async () => {
    await seed(async (db) => { await setDoc(doc(db, 'users', ALICE), { aiTaste: { barcode: true } }, { merge: true }); });
  });

  it('lets a member mark another tool as tried', async () => {
    await assertSucceeds(setDoc(doc(asAlice(), 'users', ALICE), { aiTaste: { habits: true } }, { merge: true }));
  });

  it('lets a member re-mark a tool that is already spent', async () => {
    await assertSucceeds(setDoc(doc(asAlice(), 'users', ALICE), { aiTaste: { barcode: true } }, { merge: true }));
  });

  it('refuses resetting a spent try', async () => {
    await assertFails(setDoc(doc(asAlice(), 'users', ALICE), { aiTaste: { barcode: false } }, { merge: true }));
  });

  it('refuses deleting a spent try, or the whole record', async () => {
    await assertFails(updateDoc(doc(asAlice(), 'users', ALICE), { 'aiTaste.barcode': deleteField() }));
    await assertFails(updateDoc(doc(asAlice(), 'users', ALICE), { aiTaste: deleteField() }));
    await assertFails(updateDoc(doc(asAlice(), 'users', ALICE), { aiTaste: {} }));
  });

  it('leaves writes that do not touch it alone', async () => {
    await assertSucceeds(updateDoc(doc(asAlice(), 'users', ALICE), { displayName: 'Alice B' }));
  });
});

// ── Event payload bounds ────────────────────────────────────────────────────
// streak and totalWorkouts are recomputed from this ledger, so an unbounded
// payload meant those numbers were only as honest as the client chose to be.

describe('events — WORKOUT_COMPLETED payload bounds', () => {
  const evt = (payload: Record<string, unknown>) => ({
    type: 'WORKOUT_COMPLETED', userId: ALICE, trainerId: null, createdAt: new Date(), payload,
  });

  it('accepts a normal session', async () => {
    await assertSucceeds(setDoc(doc(asAlice(), 'events', 'e1'),
      evt({ duration: 62, exerciseCount: 6, totalWeightLifted: 4200, calories: 496, xpEarned: 810 })));
  });

  it('accepts a legacy import with no xpEarned at all', async () => {
    await assertSucceeds(setDoc(doc(asAlice(), 'events', 'e2'),
      evt({ workoutLogId: 'old1', duration: 45, exerciseCount: 4, totalWeightLifted: 0, calories: 360 })));
  });

  it('refuses an impossible duration', async () => {
    await assertFails(setDoc(doc(asAlice(), 'events', 'e3'), evt({ duration: 100_000 })));
  });

  it('refuses a fabricated xpEarned', async () => {
    await assertFails(setDoc(doc(asAlice(), 'events', 'e4'), evt({ duration: 60, xpEarned: 9_999_999 })));
  });

  it('refuses an absurd exercise count', async () => {
    await assertFails(setDoc(doc(asAlice(), 'events', 'e5'), evt({ duration: 60, exerciseCount: 50_000 })));
  });

  it('still accepts other event types unchanged', async () => {
    await assertSucceeds(setDoc(doc(asAlice(), 'events', 'e6'), {
      type: 'WATER_LOGGED', userId: ALICE, trainerId: null, createdAt: new Date(), payload: { amountMl: 500 },
    }));
  });
});

// ── Channels ────────────────────────────────────────────────────────────────

describe('channels', () => {
  beforeEach(async () => {
    await seed(async (db) => {
      await setDoc(doc(db, 'channels', 'c1'), { name: 'General', trainerId: null, postCount: 0 });
      await setDoc(doc(db, 'channels', 'c1', 'posts', 'p1'), { userId: ALICE, content: 'hi', likes: [], replyCount: 0, createdAt: new Date() });
    });
  });

  it('is readable by members but only writable by admins', async () => {
    await assertSucceeds(getDoc(doc(asAlice(), 'channels', 'c1')));
    await assertFails(setDoc(doc(asAlice(), 'channels', 'c1'), { name: 'Hijacked' }, { merge: true }));
    await assertSucceeds(setDoc(doc(asAdmin(), 'channels', 'c1'), { name: 'General 2' }, { merge: true }));
  });

  it('refuses posting under another member\'s name', async () => {
    await assertFails(setDoc(doc(asBob(), 'channels', 'c1', 'posts', 'p2'), {
      userId: ALICE, content: 'impersonated', likes: [], replyCount: 0, createdAt: new Date(),
    }));
  });

  it('refuses claiming the admin badge on a post', async () => {
    await assertFails(setDoc(doc(asBob(), 'channels', 'c1', 'posts', 'p3'), {
      userId: BOB, userIsAdmin: true, content: 'fake badge', likes: [], replyCount: 0, createdAt: new Date(),
    }));
  });

  it('bounds post content and refuses non-https media', async () => {
    const base = { userId: BOB, likes: [], replyCount: 0, createdAt: new Date() };
    // A real upload URL is fine.
    await assertSucceeds(setDoc(doc(asBob(), 'channels', 'c1', 'posts', 'p4'), {
      ...base, content: 'PR day', imageURL: 'https://pub-123.r2.dev/community/bob/x.jpg',
    }));
    // javascript: / data: schemes are refused outright.
    await assertFails(setDoc(doc(asBob(), 'channels', 'c1', 'posts', 'p5'), {
      ...base, content: 'x', imageURL: 'javascript:alert(1)',
    }));
    await assertFails(setDoc(doc(asBob(), 'channels', 'c1', 'posts', 'p6'), {
      ...base, content: 'x', imageURL: 'data:image/png;base64,AAAA',
    }));
    // Text is bounded — 5000 chars is a post, 50000 is storage abuse.
    await assertFails(setDoc(doc(asBob(), 'channels', 'c1', 'posts', 'p7'), {
      ...base, content: 'a'.repeat(50_000),
    }));
    // And content must actually be a string.
    await assertFails(setDoc(doc(asBob(), 'channels', 'c1', 'posts', 'p8'), {
      ...base, content: 12345,
    }));
  });

  it('lets the author edit their own post text, and nobody else', async () => {
    await assertSucceeds(updateDoc(doc(asAlice(), 'channels', 'c1', 'posts', 'p1'), {
      content: 'hi (fixed)', editedAt: new Date(),
    }));
    // Bob did not write it. An admin may DELETE it but never rewrite it.
    await assertFails(updateDoc(doc(asBob(), 'channels', 'c1', 'posts', 'p1'), {
      content: 'words Alice never wrote', editedAt: new Date(),
    }));
    await assertFails(updateDoc(doc(asAdmin(), 'channels', 'c1', 'posts', 'p1'), {
      content: 'words Alice never wrote', editedAt: new Date(),
    }));
  });

  it('refuses an edit that rewrites anything but the text', async () => {
    // The whole point of scoping the edit rule: the author may fix their
    // words, not grant themselves the admin badge, move the timestamp,
    // reassign authorship, swap the attached media or invent likes.
    await assertFails(updateDoc(doc(asAlice(), 'channels', 'c1', 'posts', 'p1'), {
      content: 'edited', userIsAdmin: true,
    }));
    await assertFails(updateDoc(doc(asAlice(), 'channels', 'c1', 'posts', 'p1'), {
      content: 'edited', createdAt: new Date(0),
    }));
    await assertFails(updateDoc(doc(asAlice(), 'channels', 'c1', 'posts', 'p1'), {
      content: 'edited', userId: BOB,
    }));
    await assertFails(updateDoc(doc(asAlice(), 'channels', 'c1', 'posts', 'p1'), {
      content: 'edited', imageURL: 'https://pub-123.r2.dev/community/alice/swapped.jpg',
    }));
    await assertFails(updateDoc(doc(asAlice(), 'channels', 'c1', 'posts', 'p1'), {
      content: 'edited', likes: [ALICE, BOB],
    }));
    // Empty and oversized text are refused, same bounds as creating one.
    await assertFails(updateDoc(doc(asAlice(), 'channels', 'c1', 'posts', 'p1'), { content: '' }));
    await assertFails(updateDoc(doc(asAlice(), 'channels', 'c1', 'posts', 'p1'), { content: 'a'.repeat(50_000) }));
  });

  it('lets anyone bump the reply counter by one, on anyone\'s post', async () => {
    // Bob replying to Alice's post. This used to fail silently and leave
    // the counter behind on every post but your own.
    await assertSucceeds(updateDoc(doc(asBob(), 'channels', 'c1', 'posts', 'p1'), { replyCount: 1 }));
    // But not to an arbitrary number.
    await assertFails(updateDoc(doc(asBob(), 'channels', 'c1', 'posts', 'p1'), { replyCount: 9999 }));
  });

  it('lets an admin pin any post, and a member none', async () => {
    await assertSucceeds(updateDoc(doc(asAdmin(), 'channels', 'c1', 'posts', 'p1'), { pinned: true }));
    await assertFails(updateDoc(doc(asBob(), 'channels', 'c1', 'posts', 'p1'), { pinned: true }));
  });

  it('still lets anyone like and unlike exactly themselves', async () => {
    await assertSucceeds(updateDoc(doc(asBob(), 'channels', 'c1', 'posts', 'p1'), { likes: [BOB] }));
    // Never on someone else's behalf.
    await assertFails(updateDoc(doc(asBob(), 'channels', 'c1', 'posts', 'p1'), { likes: [ALICE] }));
  });

  it('lets only an admin set an idea\'s status, to a known value', async () => {
    await assertSucceeds(updateDoc(doc(asAdmin(), 'channels', 'c1', 'posts', 'p1'), { status: 'planned' }));
    await assertSucceeds(updateDoc(doc(asAdmin(), 'channels', 'c1', 'posts', 'p1'), { status: deleteField() }));
    await assertFails(updateDoc(doc(asAdmin(), 'channels', 'c1', 'posts', 'p1'), { status: 'whatever' }));
    // The author cannot stamp their own idea, alone or beside a text edit.
    await assertFails(updateDoc(doc(asAlice(), 'channels', 'c1', 'posts', 'p1'), { status: 'shipped' }));
    await assertFails(updateDoc(doc(asAlice(), 'channels', 'c1', 'posts', 'p1'), { content: 'edited', status: 'shipped' }));
    await assertFails(updateDoc(doc(asBob(), 'channels', 'c1', 'posts', 'p1'), { status: 'shipped' }));
    // Nor file a new one already marked.
    await assertFails(setDoc(doc(asBob(), 'channels', 'c1', 'posts', 'p9'), {
      userId: BOB, content: 'dark mode', likes: [], replyCount: 0, createdAt: new Date(), status: 'shipped',
    }));
  });

  it('allows a genuine reply, including a threaded one', async () => {
    await assertSucceeds(setDoc(doc(asBob(), 'channels', 'c1', 'posts', 'p1', 'replies', 'r1'), {
      userId: BOB, userDisplayName: 'Bob', content: 'nice', likes: [], replyCount: 0, replyTo: 'p1', createdAt: new Date(),
    }));
    await assertSucceeds(setDoc(doc(asAlice(), 'channels', 'c1', 'posts', 'p1', 'replies', 'r2'), {
      userId: ALICE, userDisplayName: 'Alice', content: 'thanks', likes: [], replyCount: 0, replyTo: 'p1', parentReplyId: 'r1', createdAt: new Date(),
    }));
  });
});

// ── PR wall media ────────────────────────────────────────────────────────────

describe('prPosts media', () => {
  const base = { userId: BOB, moderationStatus: 'pending', likedBy: [], likeCount: 0, createdAt: new Date() };
  it('accepts https media of a known type', async () => {
    await assertSucceeds(setDoc(doc(asBob(), 'prPosts', 'pr-ok'), {
      ...base, mediaUrl: 'https://pub-123.r2.dev/prPosts/bob/lift.mp4', mediaType: 'video',
    }));
  });
  it('refuses a non-https mediaUrl and an unknown mediaType', async () => {
    await assertFails(setDoc(doc(asBob(), 'prPosts', 'pr-bad1'), { ...base, mediaUrl: 'javascript:alert(1)', mediaType: 'image' }));
    await assertFails(setDoc(doc(asBob(), 'prPosts', 'pr-bad2'), { ...base, mediaUrl: 'https://x.r2.dev/a.gif', mediaType: 'gif' }));
  });
});

describe('prPosts review switch', () => {
  const base = { userId: BOB, likedBy: [], likeCount: 0, createdAt: new Date(), verificationLevel: 'unverified' };
  it('lets a member post straight to the wall while review is off (the default)', async () => {
    await assertSucceeds(setDoc(doc(asBob(), 'prPosts', 'pr-live'), { ...base, moderationStatus: 'approved' }));
    await assertSucceeds(setDoc(doc(asBob(), 'prPosts', 'pr-pending'), { ...base, moderationStatus: 'pending' }));
  });
  it('forces pending once the admin switches review on', async () => {
    await seed(async (db) => { await setDoc(doc(db, 'system', 'config'), { prWallReview: true }, { merge: true }); });
    await assertFails(setDoc(doc(asBob(), 'prPosts', 'pr-live'), { ...base, moderationStatus: 'approved' }));
    await assertSucceeds(setDoc(doc(asBob(), 'prPosts', 'pr-pending'), { ...base, moderationStatus: 'pending' }));
  });
  it('never lets a member self-verify', async () => {
    await assertFails(setDoc(doc(asBob(), 'prPosts', 'pr-fake'), { ...base, moderationStatus: 'approved', verificationLevel: 'verified' }));
  });
});

// ── Anonymous access ────────────────────────────────────────────────────────

describe('unauthenticated access', () => {
  it('is refused across user data', async () => {
    await assertFails(getDoc(doc(asAnon(), 'users', ALICE)));
    await assertFails(setDoc(doc(asAnon(), 'users', 'anon'), { role: 'user' }));
    await assertFails(getDoc(doc(asAnon(), 'leaderboardPublic', ALICE)));
  });
});

// ── The plan paywall, enforced server-side ──────────────────────────────────
//
// The client decides what to SHOW; these rules decide what may actually be
// written. Before this, any active subscription satisfied the program gate,
// so a member on the entry plan could switch into any premium program by
// writing to Firestore directly and the tier existed only in the UI.

describe('program access by plan', () => {
  const CONQUER = ['nutrition-ai'];                   // no 'premium-programs'
  const VANGUARD = ['nutrition-ai', 'premium-programs'];

  const enrol = (programId: string) => ({
    activeProgram: {
      programId, programName: programId, enrolledAt: new Date(),
      completedWorkouts: 0, totalWorkouts: 36,
    },
  });

  /**
   * Alice, paying on `planId`, already training `on`, with the entitlement
   * map published exactly as saveMembershipPlans() writes it.
   */
  async function member(
    planId: string | undefined,
    entitlements: Record<string, string[]> | undefined,
    on = 'sas',
  ) {
    await seed(async (db) => {
      await setDoc(doc(db, 'users', ALICE), {
        role: 'user', displayName: 'Alice',
        membership: { status: 'active', ...(planId ? { planId } : {}) },
        ...enrol(on),
      });
      // Premium, and free of charge — so only the members-only gate is in play.
      await setDoc(doc(db, 'programs', 'sas'), { name: 'SAS', isPremium: true, price: 0 });
      await setDoc(doc(db, 'programs', 'alpha'), { name: 'Alpha Bulk', isPremium: true, price: 0 });
      await setDoc(doc(db, 'programs', 'free'), { name: 'Freebie', isPremium: false, price: 0 });
      if (entitlements) {
        await setDoc(doc(db, 'config', 'planEntitlements'), { membership: entitlements });
      }
      // Trial off, so nothing passes on the trial branch by accident.
      await setDoc(doc(db, 'config', 'membership'), { enabled: true, trialDays: 0 });
    });
  }

  it('entry plan: may keep training the program they were assigned', async () => {
    await member('conquer', { conquer: CONQUER });
    await assertSucceeds(updateDoc(doc(asAlice(), 'users', ALICE), {
      'activeProgram.completedWorkouts': 1,
      'activeProgram.lastCompletedDayIndex': 0,
    }));
  });

  it('entry plan: may NOT switch into another premium program', async () => {
    // The hole this closes. The app shows "Upgrade to unlock"; this is what
    // happens when someone skips the app and writes the document themselves.
    await member('conquer', { conquer: CONQUER });
    await assertFails(updateDoc(doc(asAlice(), 'users', ALICE), enrol('alpha')));
  });

  it('entry plan: may still switch to a non-premium program', async () => {
    await member('conquer', { conquer: CONQUER });
    await assertSucceeds(updateDoc(doc(asAlice(), 'users', ALICE), enrol('free')));
  });

  it('full plan: may switch into any premium program', async () => {
    await member('vanguard', { conquer: CONQUER, vanguard: VANGUARD });
    await assertSucceeds(updateDoc(doc(asAlice(), 'users', ALICE), enrol('alpha')));
  });

  it('a plan configured with no restrictions is unrestricted', async () => {
    await member('openplan', { openplan: [] });
    await assertSucceeds(updateDoc(doc(asAlice(), 'users', ALICE), enrol('alpha')));
  });

  it('fails OPEN when the map has not been published yet', async () => {
    // Nobody already paying may be locked out the moment this ships, before
    // the plans have been saved once.
    await member('conquer', undefined);
    await assertSucceeds(updateDoc(doc(asAlice(), 'users', ALICE), enrol('alpha')));
  });

  it('fails OPEN for a plan missing from the map', async () => {
    await member('renamed-plan', { conquer: CONQUER });
    await assertSucceeds(updateDoc(doc(asAlice(), 'users', ALICE), enrol('alpha')));
  });

  it('an admin comp with no plan id keeps full access', async () => {
    await member(undefined, { conquer: CONQUER });
    await assertSucceeds(updateDoc(doc(asAlice(), 'users', ALICE), enrol('alpha')));
  });

  it('a purchased program is allowed whatever the plan says', async () => {
    await seed(async (db) => {
      await setDoc(doc(db, 'users', ALICE), {
        role: 'user', displayName: 'Alice',
        membership: { status: 'active', planId: 'conquer' },
        purchasedProgramIds: ['alpha'],
        ...enrol('sas'),
      });
      await setDoc(doc(db, 'programs', 'alpha'), { name: 'Alpha Bulk', isPremium: true, price: 0 });
      await setDoc(doc(db, 'config', 'planEntitlements'), { membership: { conquer: CONQUER } });
      await setDoc(doc(db, 'config', 'membership'), { enabled: true, trialDays: 0 });
    });
    await assertSucceeds(updateDoc(doc(asAlice(), 'users', ALICE), enrol('alpha')));
  });

  it('a member cannot publish entitlements for themselves', async () => {
    // The map is only trustworthy because config is admin-write-only.
    await member('conquer', { conquer: CONQUER });
    await assertFails(setDoc(doc(asAlice(), 'config', 'planEntitlements'), {
      membership: { conquer: VANGUARD },
    }));
    await assertFails(updateDoc(doc(asAlice(), 'users', ALICE), {
      'membership.planId': 'vanguard',
    }));
  });
});

describe('support tickets', () => {
  /**
   * A new ticket and its first message are written in ONE batch, so that a
   * failure between them cannot leave a ticket with no message in it. Rules
   * evaluate each write in a batch against the state BEFORE the batch, so
   * when the message rule reached for its parent ticket to check
   * status != 'resolved', the ticket did not exist yet and the whole batch
   * was denied. Every support request from a member failed with "Could not
   * send your request", and nothing reached staff.
   */
  it('a member can open a ticket and post its first message in one batch', async () => {
    const db = asAlice();
    const ticket = doc(collection(db, 'supportTickets'));
    const batch = writeBatch(db as never);
    batch.set(ticket, {
      userId: ALICE, userDisplayName: 'Alice', userEmail: 'a@x.com',
      subject: 'Test', status: 'pending', lastMessage: 'This is a test',
      lastMessageAt: serverTimestamp(), createdAt: serverTimestamp(),
      unreadByUser: false, unreadByAdmin: true,
    });
    batch.set(doc(collection(db, 'supportTickets', ticket.id, 'messages')), {
      senderId: ALICE, senderName: 'Alice', content: 'This is a test',
      isFromAdmin: false, createdAt: serverTimestamp(),
    });
    await assertSucceeds(batch.commit());
  });

  it('a member cannot post into someone else\'s existing ticket', async () => {
    await seed(async (db) => {
      await setDoc(doc(db, 'supportTickets', 't1'), { userId: BOB, status: 'pending' });
    });
    await assertFails(setDoc(doc(asAlice(), 'supportTickets', 't1', 'messages', 'm1'), {
      senderId: ALICE, senderName: 'Alice', content: 'let me in', isFromAdmin: false,
    }));
  });

  it('nobody can post into a resolved ticket', async () => {
    await seed(async (db) => {
      await setDoc(doc(db, 'supportTickets', 't2'), { userId: ALICE, status: 'resolved' });
    });
    await assertFails(setDoc(doc(asAlice(), 'supportTickets', 't2', 'messages', 'm1'), {
      senderId: ALICE, senderName: 'Alice', content: 'reopen please', isFromAdmin: false,
    }));
  });

  it('a member cannot forge a message as staff', async () => {
    await seed(async (db) => {
      await setDoc(doc(db, 'supportTickets', 't3'), { userId: ALICE, status: 'pending' });
    });
    await assertFails(setDoc(doc(asAlice(), 'supportTickets', 't3', 'messages', 'm1'), {
      senderId: ALICE, senderName: 'Alice', content: 'official reply', isFromAdmin: true,
    }));
  });
});

describe('system/breathTracks — where the soundtrack list actually lives', () => {
  // The app reads and writes this document, not the breathTracks
  // collection: the system documents are covered by rules that are already
  // published, so the feature works without a separate rules deploy.
  const list = { tracks: [{ id: 't1', title: 'Breathwork Meditation', url: 'https://cdn.example.com/a.mp3', order: 1 }] };
  beforeEach(async () => { await seed(async (db) => { await setDoc(doc(db, 'system', 'breathTracks'), list); }); });

  it('signed-in members read it; only admins change it', async () => {
    await assertSucceeds(getDoc(doc(asAlice(), 'system', 'breathTracks')));
    await assertFails(getDoc(doc(asAnon(), 'system', 'breathTracks')));
    await assertFails(setDoc(doc(asAlice(), 'system', 'breathTracks'), { tracks: [] }));
    await assertSucceeds(setDoc(doc(asAdmin(), 'system', 'breathTracks'), { tracks: [] }, { merge: true }));
  });
});

describe('breathTracks — the breathing soundtrack library', () => {
  const track = { title: 'Breathwork Meditation', url: 'https://cdn.example.com/a.mp3', durationSeconds: 223, order: 1 };
  beforeEach(async () => { await seed(async (db) => { await setDoc(doc(db, 'breathTracks', 't1'), track); }); });

  it('members read the list; only admins add, rename or remove', async () => {
    await assertSucceeds(getDocs(collection(asAlice(), 'breathTracks')));
    await assertFails(getDocs(collection(asAnon(), 'breathTracks')));
    await assertFails(setDoc(doc(asAlice(), 'breathTracks', 't2'), track));
    await assertFails(updateDoc(doc(asAlice(), 'breathTracks', 't1'), { title: 'Mine now' }));
    await assertFails(deleteDoc(doc(asAlice(), 'breathTracks', 't1')));
    await assertSucceeds(setDoc(doc(asAdmin(), 'breathTracks', 't2'), track));
    await assertSucceeds(deleteDoc(doc(asAdmin(), 'breathTracks', 't1')));
  });
});

describe('challenges', () => {
  const live = { title: 'The 20 Ladder', brief: 'x', status: 'live', entryCount: 0, submissionCount: 0, verifiedCount: 0, media: [], resultType: 'time', difficulty: 'hard' };
  const entry = (uid: string) => ({ challengeId: 'ch1', userId: uid, displayName: 'Alice', status: 'entered', enteredAt: new Date() });
  const img = { url: 'https://cdn.example.com/p.jpg', type: 'image' };

  beforeEach(async () => {
    await seed(async (db) => {
      await setDoc(doc(db, 'challenges', 'ch1'), live);
      await setDoc(doc(db, 'challenges', 'draft1'), { ...live, status: 'draft' });
      await setDoc(doc(db, 'challenges', 'closed1'), { ...live, status: 'closed' });
    });
  });

  it('members read live and closed, not drafts; only admins write the brief', async () => {
    await assertSucceeds(getDoc(doc(asAlice(), 'challenges', 'ch1')));
    await assertSucceeds(getDoc(doc(asAlice(), 'challenges', 'closed1')));
    await assertFails(getDoc(doc(asAlice(), 'challenges', 'draft1')));
    await assertSucceeds(getDoc(doc(asAdmin(), 'challenges', 'draft1')));
    await assertFails(setDoc(doc(asAlice(), 'challenges', 'ch2'), live));
    await assertFails(updateDoc(doc(asAlice(), 'challenges', 'ch1'), { title: 'Hijacked' }));
    await assertSucceeds(updateDoc(doc(asAdmin(), 'challenges', 'ch1'), { title: 'Renamed' }));
  });

  it('the member list query works only when it asks for what members may read', async () => {
    // Rules are not filters: a query that could return a draft is refused
    // outright for a member, which is how a single forgotten draft blanked
    // the Challenges tab for everyone. The filtered query is what the app
    // now sends; the unfiltered one is what it used to send.
    await assertFails(getDocs(query(collection(asAlice(), 'challenges'), orderBy('createdAt', 'desc'))));
    await assertSucceeds(getDocs(query(collection(asAlice(), 'challenges'), where('status', 'in', ['live', 'closed']))));
    await assertSucceeds(getDocs(query(collection(asAdmin(), 'challenges'))));
  });

  it('entering: own uid as the doc id, status entered, only while live', async () => {
    await assertSucceeds(setDoc(doc(asAlice(), 'challenges', 'ch1', 'entries', ALICE), entry(ALICE)));
    // Under someone else's uid, or claiming a status past "entered".
    await assertFails(setDoc(doc(asAlice(), 'challenges', 'ch1', 'entries', BOB), entry(ALICE)));
    await assertFails(setDoc(doc(asBob(), 'challenges', 'ch1', 'entries', BOB), { ...entry(BOB), status: 'verified' }));
    // Closed and draft do not accept entries.
    await assertFails(setDoc(doc(asBob(), 'challenges', 'closed1', 'entries', BOB), { ...entry(BOB), challengeId: 'closed1' }));
    await assertFails(setDoc(doc(asBob(), 'challenges', 'draft1', 'entries', BOB), { ...entry(BOB), challengeId: 'draft1' }));
  });

  it('members bump entryCount and submissionCount by exactly one, nothing else', async () => {
    await assertSucceeds(updateDoc(doc(asAlice(), 'challenges', 'ch1'), { entryCount: 1 }));
    await assertFails(updateDoc(doc(asAlice(), 'challenges', 'ch1'), { entryCount: 5 }));
    await assertFails(updateDoc(doc(asAlice(), 'challenges', 'ch1'), { verifiedCount: 1 }));
    await assertFails(updateDoc(doc(asAlice(), 'challenges', 'ch1'), { entryCount: 2, title: 'x' }));
  });

  it('submitting: entered → submitted once with a bounded result and sane proof; verifying is admin-only', async () => {
    await seed(async (db) => { await setDoc(doc(db, 'challenges', 'ch1', 'entries', ALICE), entry(ALICE)); });
    const db = asAlice();
    const ref = doc(db, 'challenges', 'ch1', 'entries', ALICE);
    await assertFails(updateDoc(ref, { status: 'verified' }));
    await assertFails(updateDoc(ref, { status: 'submitted', result: 'a'.repeat(200), submittedAt: new Date() }));
    await assertFails(updateDoc(ref, { status: 'submitted', result: '14:32', proof: [{ url: 'javascript:alert(1)', type: 'image' }], submittedAt: new Date() }));
    await assertSucceeds(updateDoc(ref, { status: 'submitted', result: '14:32', resultValue: 872, proof: [img], submittedAt: new Date() }));
    // Second submission is refused: it is no longer 'entered'.
    await assertFails(updateDoc(ref, { status: 'submitted', result: '13:00', submittedAt: new Date() }));
    await assertSucceeds(updateDoc(doc(asAdmin(), 'challenges', 'ch1', 'entries', ALICE), { status: 'verified', reviewedAt: new Date() }));
  });

  it('feed: only entrants post, anyone likes their own uid, author or admin deletes', async () => {
    await seed(async (db) => { await setDoc(doc(db, 'challenges', 'ch1', 'entries', ALICE), entry(ALICE)); });
    const post = (uid: string) => ({ challengeId: 'ch1', userId: uid, userDisplayName: 'x', content: 'let’s go', likes: [], createdAt: new Date() });
    await assertSucceeds(setDoc(doc(asAlice(), 'challenges', 'ch1', 'posts', 'p1'), post(ALICE)));
    // Bob has not entered.
    await assertFails(setDoc(doc(asBob(), 'challenges', 'ch1', 'posts', 'p2'), post(BOB)));
    // Admins may post without entering.
    await assertSucceeds(setDoc(doc(asAdmin(), 'challenges', 'ch1', 'posts', 'p3'), { ...post(ADMIN), userIsAdmin: true }));
    // A submission card carries a bounded result.
    await assertFails(setDoc(doc(asAlice(), 'challenges', 'ch1', 'posts', 'p4'), { ...post(ALICE), submission: { result: 'a'.repeat(200) } }));
    await assertSucceeds(setDoc(doc(asAlice(), 'challenges', 'ch1', 'posts', 'p5'), { ...post(ALICE), submission: { result: '14:32' }, media: [img] }));
    // Likes: Bob may like without entering, exactly his own uid.
    await assertSucceeds(updateDoc(doc(asBob(), 'challenges', 'ch1', 'posts', 'p1'), { likes: [BOB] }));
    await assertFails(updateDoc(doc(asBob(), 'challenges', 'ch1', 'posts', 'p1'), { likes: [BOB, ALICE] }));
    await assertFails(updateDoc(doc(asBob(), 'challenges', 'ch1', 'posts', 'p1'), { content: 'edited' }));
    await assertFails(deleteDoc(doc(asBob(), 'challenges', 'ch1', 'posts', 'p1')));
    await assertSucceeds(deleteDoc(doc(asAlice(), 'challenges', 'ch1', 'posts', 'p1')));
    await assertSucceeds(deleteDoc(doc(asAdmin(), 'challenges', 'ch1', 'posts', 'p5')));
  });
});

describe('channel replies — editable and deletable', () => {
  /**
   * Replies were write-once (allow update, delete: if false), so a typo stood
   * forever and nobody — not even an admin — could remove one.
   */
  const seedThread = () => seed(async (db) => {
    await setDoc(doc(db, 'channels', 'c1'), { name: 'Start Here', allowUserPosts: true });
    await setDoc(doc(db, 'channels', 'c1', 'posts', 'p1'), { userId: BOB, content: 'welcome' });
    await setDoc(doc(db, 'channels', 'c1', 'posts', 'p1', 'replies', 'r1'), { userId: ALICE, content: 'hi', userIsAdmin: false });
  });

  it('refuses a channel post whose poster frame is not an https URL', async () => {
    await seed(async (db) => {
      await setDoc(doc(db, 'channels', 'c1'), { name: 'General', allowUserPosts: true });
    });
    const db = asAlice();
    await assertFails(setDoc(doc(db, 'channels', 'c1', 'posts', 'bad'), {
      userId: ALICE, content: 'clip', imageURL: 'https://cdn.example.com/a.mp4',
      mediaType: 'video', posterURL: 'javascript:alert(1)',
    }));
    await assertSucceeds(setDoc(doc(db, 'channels', 'c1', 'posts', 'good'), {
      userId: ALICE, content: 'clip', imageURL: 'https://cdn.example.com/a.mp4',
      mediaType: 'video', posterURL: 'https://cdn.example.com/a.jpg',
    }));
  });

  it('bounds a carousel to the channel\'s maxMediaPerPost and checks every item', async () => {
    await seed(async (db) => {
      await setDoc(doc(db, 'channels', 'one'), { name: 'General', allowUserPosts: true });
      await setDoc(doc(db, 'channels', 'five'), { name: 'Challenges', allowUserPosts: true, maxMediaPerPost: 5 });
    });
    const db = asAlice();
    const img = (n: number) => ({ url: `https://cdn.example.com/${n}.jpg`, type: 'image' });
    const post = (media: unknown[]) => ({ userId: ALICE, content: 'carousel', media });
    // No setting means one item, the way every channel behaved before.
    await assertSucceeds(setDoc(doc(db, 'channels', 'one', 'posts', 'a'), post([img(1)])));
    await assertFails(setDoc(doc(db, 'channels', 'one', 'posts', 'b'), post([img(1), img(2)])));
    // Five allowed: five is fine, six is not.
    await assertSucceeds(setDoc(doc(db, 'channels', 'five', 'posts', 'c'), post([1, 2, 3, 4, 5].map(img))));
    await assertFails(setDoc(doc(db, 'channels', 'five', 'posts', 'd'), post([1, 2, 3, 4, 5, 6].map(img))));
    // A bad item anywhere in the list, not just first, fails the write.
    await assertFails(setDoc(doc(db, 'channels', 'five', 'posts', 'e'), post([img(1), img(2), { url: 'javascript:alert(1)', type: 'image' }])));
    await assertFails(setDoc(doc(db, 'channels', 'five', 'posts', 'f'), post([img(1), { url: 'https://cdn.example.com/x.gif', type: 'gif' }])));
    await assertFails(setDoc(doc(db, 'channels', 'five', 'posts', 'g'), post([{ ...img(1), extra: 'nope' }])));
    // An empty list is not "no media"; leave the field off instead.
    await assertFails(setDoc(doc(db, 'channels', 'five', 'posts', 'h'), post([])));
  });

  it('the author can fix their own reply', async () => {
    await seedThread();
    await assertSucceeds(updateDoc(doc(asAlice(), 'channels', 'c1', 'posts', 'p1', 'replies', 'r1'), {
      content: 'hi, fixed', editedAt: new Date(),
    }));
  });

  it('nobody else can rewrite it — not another member, not an admin', async () => {
    await seedThread();
    await assertFails(updateDoc(doc(asBob(), 'channels', 'c1', 'posts', 'p1', 'replies', 'r1'), { content: 'words I never wrote' }));
    await assertFails(updateDoc(doc(asAdmin(), 'channels', 'c1', 'posts', 'p1', 'replies', 'r1'), { content: 'words I never wrote' }));
  });

  it('an edit cannot change who wrote it or forge the admin badge', async () => {
    await seedThread();
    await assertFails(updateDoc(doc(asAlice(), 'channels', 'c1', 'posts', 'p1', 'replies', 'r1'), { content: 'x', userId: BOB }));
    await assertFails(updateDoc(doc(asAlice(), 'channels', 'c1', 'posts', 'p1', 'replies', 'r1'), { content: 'x', userIsAdmin: true }));
  });

  it('the author and an admin can delete a reply, a bystander cannot', async () => {
    await seedThread();
    await assertFails(deleteDoc(doc(asBob(), 'channels', 'c1', 'posts', 'p1', 'replies', 'r1')));
    await assertSucceeds(deleteDoc(doc(asAlice(), 'channels', 'c1', 'posts', 'p1', 'replies', 'r1')));
    await seedThread();
    await assertSucceeds(deleteDoc(doc(asAdmin(), 'channels', 'c1', 'posts', 'p1', 'replies', 'r1')));
  });

  it('the author can delete their own post, which the menu already offered', async () => {
    await seed(async (db) => {
      await setDoc(doc(db, 'channels', 'c2'), { name: 'Wins', allowUserPosts: true });
      await setDoc(doc(db, 'channels', 'c2', 'posts', 'p9'), { userId: ALICE, content: 'mine' });
    });
    await assertFails(deleteDoc(doc(asBob(), 'channels', 'c2', 'posts', 'p9')));
    await assertSucceeds(deleteDoc(doc(asAlice(), 'channels', 'c2', 'posts', 'p9')));
  });
});


describe('reports and blocking (lib/moderation)', () => {
  const report = (reporterId: string, extra: Record<string, unknown> = {}) => ({
    target: { kind: 'channelPost', channelId: 'c1', postId: 'p1' }, reason: 'spam',
    reporterId, reportedUserId: BOB, reportedUserName: 'Bob', excerpt: 'buy now', status: 'open',
    createdAt: serverTimestamp(), ...extra,
  });

  it('a member can file a report as themselves', async () => {
    await assertSucceeds(setDoc(doc(asAlice(), 'reports', 'r1'), report(ALICE)));
  });
  it('a member cannot file a report in someone else\'s name', async () => {
    await assertFails(setDoc(doc(asAlice(), 'reports', 'r1'), report(BOB)));
  });
  it('a report must start open and carry only known fields', async () => {
    await assertFails(setDoc(doc(asAlice(), 'reports', 'r1'), report(ALICE, { status: 'resolved' })));
    await assertFails(setDoc(doc(asAlice(), 'reports', 'r1'), report(ALICE, { role: 'admin' })));
  });
  it('signed-out visitors cannot report', async () => {
    await assertFails(setDoc(doc(asAnon(), 'reports', 'r1'), report(ALICE)));
  });
  it('only admins can read and resolve reports', async () => {
    await seed(async (db) => { await setDoc(doc(db, 'reports', 'r1'), report(ALICE)); });
    await assertFails(getDoc(doc(asAlice(), 'reports', 'r1')));
    await assertFails(getDoc(doc(asBob(), 'reports', 'r1')));
    await assertFails(updateDoc(doc(asAlice(), 'reports', 'r1'), { status: 'dismissed' }));
    await assertSucceeds(getDoc(doc(asAdmin(), 'reports', 'r1')));
    await assertSucceeds(getDocs(query(collection(asAdmin(), 'reports'), where('status', '==', 'open'))));
    await assertSucceeds(updateDoc(doc(asAdmin(), 'reports', 'r1'), { status: 'resolved' }));
  });
  it('a member can block and unblock on their own profile only', async () => {
    await assertSucceeds(updateDoc(doc(asAlice(), 'users', ALICE), { blockedUserIds: [BOB], 'blockedNames.bob': 'Bob' }));
    await assertSucceeds(updateDoc(doc(asAlice(), 'users', ALICE), { blockedUserIds: [], 'blockedNames.bob': deleteField() }));
    await assertFails(updateDoc(doc(asAlice(), 'users', BOB), { blockedUserIds: [ALICE] }));
  });
});

// ── Accounts made inside the store apps ─────────────────────────────────────

describe('users/{uid} — store-app signups', () => {
  const prog = (i: number) => ({ activeProgram: { programId: 'free1', programName: 'Free', lastCompletedDayIndex: i } });

  beforeEach(async () => {
    await seed(async (db) => {
      await setDoc(doc(db, 'config', 'membership'), { enabled: true, trialDays: 7 });
    });
  });

  it('onboarding may set signupPlatform once, to ios or android only', async () => {
    await assertFails(updateDoc(doc(asAlice(), 'users', ALICE), { signupPlatform: 'web' }));
    await assertSucceeds(updateDoc(doc(asAlice(), 'users', ALICE), { signupPlatform: 'ios', onboardingComplete: true }));
  });

  it('cannot change or remove it afterwards', async () => {
    await seed(async (db) => { await updateDoc(doc(db, 'users', ALICE), { signupPlatform: 'ios' }); });
    await assertFails(updateDoc(doc(asAlice(), 'users', ALICE), { signupPlatform: 'android' }));
    await assertFails(updateDoc(doc(asAlice(), 'users', ALICE), { signupPlatform: deleteField() }));
    // Unrelated writes still go through.
    await assertSucceeds(updateDoc(doc(asAlice(), 'users', ALICE), { displayName: 'Alice B' }));
  });

  it('may be enrolled but cannot log program progress until a member', async () => {
    await seed(async (db) => { await updateDoc(doc(db, 'users', ALICE), { signupPlatform: 'ios' }); });
    await assertSucceeds(updateDoc(doc(asAlice(), 'users', ALICE), prog(-1)));
    await assertFails(updateDoc(doc(asAlice(), 'users', ALICE), prog(0)));
    await seed(async (db) => { await updateDoc(doc(db, 'users', ALICE), { membership: { status: 'active' } }); });
    await assertSucceeds(updateDoc(doc(asAlice(), 'users', ALICE), prog(0)));
  });

  it('an account made in the Android app is held the same way', async () => {
    await seed(async (db) => { await updateDoc(doc(db, 'users', ALICE), { signupPlatform: 'android' }); });
    await assertSucceeds(updateDoc(doc(asAlice(), 'users', ALICE), prog(-1)));
    await assertFails(updateDoc(doc(asAlice(), 'users', ALICE), prog(0)));
  });

  it('website accounts keep the free preview days', async () => {
    await assertSucceeds(updateDoc(doc(asBob(), 'users', BOB), prog(6)));
    await assertFails(updateDoc(doc(asBob(), 'users', BOB), prog(7)));
  });
});

// ── A member's own program ──────────────────────────────────────────────────

describe('programs — a program a member built is theirs alone', () => {
  beforeEach(async () => {
    await seed(async (db) => {
      await setDoc(doc(db, 'programs', 'mine'), { name: 'Alice AI plan', visibility: 'personal', isPublic: false, ownerId: ALICE });
      await setDoc(doc(db, 'programs', 'lib'), { name: 'Library', visibility: 'public', isPublic: true });
    });
  });
  it('its owner and staff can open it; another member cannot', async () => {
    await assertSucceeds(getDoc(doc(asAlice(), 'programs', 'mine')));
    await assertSucceeds(getDoc(doc(asAdmin(), 'programs', 'mine')));
    await assertFails(getDoc(doc(asBob(), 'programs', 'mine')));
  });
  it('pointing your active program at someone else\'s does not open it', async () => {
    await seed(async (db) => { await updateDoc(doc(db, 'users', BOB), { activeProgram: { programId: 'mine', programName: 'x' } }); });
    await assertFails(getDoc(doc(asBob(), 'programs', 'mine')));
  });
  it('library programs and missing ones read as before', async () => {
    await assertSucceeds(getDoc(doc(asBob(), 'programs', 'lib')));
    await assertSucceeds(getDoc(doc(asBob(), 'programs', 'nope')));
  });
});

// ── Tenants ─────────────────────────────────────────────────────────────────

describe('tenants — the owner\'s email and billing status are staff-only', () => {
  beforeEach(async () => {
    await seed(async (db) => {
      await setDoc(doc(db, 'tenants', ADMIN), { trainerId: ADMIN, name: 'Coach', email: 'coach@example.com', stripe: { subscriptionStatus: 'active' } });
      await setDoc(doc(db, 'tenants', 'coach2'), { trainerId: 'coach2', name: 'Other', email: 'other@example.com' });
      await setDoc(doc(db, 'users', 'coach2'), { role: 'trainer', displayName: 'Coach Two', trainerId: 'coach2' });
      await setDoc(doc(db, 'users', 'helper'), { role: 'trainer', displayName: 'Helper', trainerId: ADMIN });
      // A member attached to the admin: still not staff.
      await updateDoc(doc(db, 'users', ALICE), { trainerId: ADMIN });
    });
  });
  const as = (id: string) => env.authenticatedContext(id).firestore();
  it('an admin and the owning trainer can read it', async () => {
    await assertSucceeds(getDoc(doc(asAdmin(), 'tenants', ADMIN)));
    await assertSucceeds(getDoc(doc(as('coach2'), 'tenants', 'coach2')));
  });
  it('a trainer account attached to the tenant can read it, but not another tenant', async () => {
    await assertSucceeds(getDoc(doc(as('helper'), 'tenants', ADMIN)));
    await assertFails(getDoc(doc(as('helper'), 'tenants', 'coach2')));
  });
  it('a member cannot, even their own trainer\'s', async () => {
    await assertFails(getDoc(doc(asAlice(), 'tenants', ADMIN)));
    await assertFails(getDoc(doc(asBob(), 'tenants', ADMIN)));
    await assertFails(getDoc(doc(asAnon(), 'tenants', ADMIN)));
  });
  it('only an admin can write it', async () => {
    await assertFails(setDoc(doc(as('coach2'), 'tenants', 'coach2'), { name: 'x' }));
    await assertSucceeds(setDoc(doc(asAdmin(), 'tenants', ADMIN), { name: 'Coach' }, { merge: true }));
  });
});

describe('coachingApplications — a member cannot approve themselves', () => {
  const app = (extra: Record<string, unknown>) => ({ userId: ALICE, userName: 'Alice', userEmail: 'a@example.com', planId: 'p1', planName: '1:1', ...extra });
  it('a member can submit a pending application for themselves', async () => {
    await assertSucceeds(setDoc(doc(asAlice(), 'coachingApplications', 'a1'), app({ status: 'pending', createdAt: serverTimestamp() })));
  });
  it('but not one that is already approved, or carries a review', async () => {
    await assertFails(setDoc(doc(asAlice(), 'coachingApplications', 'a2'), app({ status: 'approved' })));
    await assertFails(setDoc(doc(asAlice(), 'coachingApplications', 'a3'), app({ status: 'pending', reviewedBy: ADMIN })));
    await assertFails(setDoc(doc(asAlice(), 'coachingApplications', 'a4'), app({ status: 'pending', userId: BOB })));
  });
  it('a member cannot change their application; the admin can approve it', async () => {
    await seed(async (db) => { await setDoc(doc(db, 'coachingApplications', 'a5'), app({ status: 'pending' })); });
    await assertFails(updateDoc(doc(asAlice(), 'coachingApplications', 'a5'), { status: 'approved' }));
    await assertSucceeds(updateDoc(doc(asAdmin(), 'coachingApplications', 'a5'), { status: 'approved', reviewedBy: ADMIN }));
  });
});

describe('admin decides who coaches whom', () => {
  beforeEach(async () => {
    await seed(async (db) => {
      await setDoc(doc(db, 'system', 'config'), { trainerId: ADMIN });
      await setDoc(doc(db, 'users', 'coach9'), { role: 'trainer', displayName: 'Coach', trainerId: ADMIN });
      await setDoc(doc(db, 'programs', 'priv1'), { name: 'Mine', visibility: 'personal', ownerId: ALICE, isPublic: false });
      await setDoc(doc(db, 'programs', 'one1'), { name: '1:1', visibility: 'coaching', isPublic: false });
    });
  });
  const newbie = (trainerId: unknown) => setDoc(doc(env.authenticatedContext('newbie2').firestore(), 'users', 'newbie2'), { role: 'user', displayName: 'New', trainerId });
  it('a new member is placed with the owner or with nobody', async () => {
    await assertSucceeds(newbie(ADMIN));
  });
  it('a new member with no coach is fine too', async () => {
    await assertSucceeds(newbie(null));
  });
  it('but cannot sign up straight onto a trainer\'s list', async () => {
    await assertFails(newbie('coach9'));
  });
  it('a trainer cannot open or list a member\'s private program, but can open a 1:1 one', async () => {
    const coach = env.authenticatedContext('coach9').firestore();
    await assertFails(getDoc(doc(coach, 'programs', 'priv1')));
    await assertSucceeds(getDoc(doc(coach, 'programs', 'one1')));
    await assertFails(getDocs(collection(coach, 'programs')));
  });
  it('the admin can open and list everything; the owner can open their own', async () => {
    await assertSucceeds(getDoc(doc(asAdmin(), 'programs', 'priv1')));
    await assertSucceeds(getDocs(collection(asAdmin(), 'programs')));
    await assertSucceeds(getDoc(doc(asAlice(), 'programs', 'priv1')));
  });
});
