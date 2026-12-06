'use client';

import React, { createContext, useContext, useEffect, useState, useRef } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { doc, setDoc, updateDoc, serverTimestamp, onSnapshot, runTransaction, getDoc, getDocFromServer, disableNetwork, enableNetwork } from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';
import { getUserDoc, resolveTrainerId } from '@/lib/firestore';
import { isPendingSignup, awaitSignupInFlight } from '@/lib/auth';
import { reportIssue } from '@/lib/reportIssue';
import { getTenant } from '@/lib/tenants';
import { checkAndRunMigration } from '@/lib/migration';
import type { UserProfile, Tenant } from '@/types';
import { storeSignupMarker } from '@/lib/native/billing';
import { hasActiveSubscription } from '@/lib/membership';
import { confirmedMembership, onConfirmedMembership, clearConfirmedMembership, withConfirmed, type Confirmed } from '@/lib/confirmedMembership';

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  tenant: Tenant | null;
  trainerId: string | null;
  loading: boolean;
  /**
   * True while `profile` has only been read from the on-device Firestore
   * cache and the server has not yet confirmed it. With persistence on, the
   * listener's first event is the cached copy from the previous visit —
   * which, for someone who has just paid, still says "no membership". Any
   * gate that turns on membership must treat that copy as provisional.
   */
  profileFromCache: boolean;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  profile: null,
  tenant: null,
  trainerId: null,
  loading: true,
  profileFromCache: true,
  refreshProfile: async () => {},
});

// Create a default user doc when one is missing (e.g. OAuth sign-in,
// or a user whose Firestore doc was never written due to rules errors).
//
// This used to read-then-write as two separate calls (getUserDoc, then a
// merge setDoc). A transient false negative on the read — observed after
// clearing browser storage, where the very first Firestore read can race
// with Auth's ID token propagating — made it treat an EXISTING doc as
// missing and overwrite role/createdAt/onboardingComplete/stats via merge,
// silently demoting an admin account back to 'user'. A transaction makes
// the check-and-create atomic against Firestore's own view of the
// document, not a separate client-side read that can go stale.
async function ensureUserDoc(firebaseUser: User): Promise<void> {
  const ref = doc(db, 'users', firebaseUser.uid);

  // Make sure a usable ID token exists before touching Firestore at all.
  //
  // onAuthStateChanged fires as soon as a session is RESTORED, which is not
  // the same as the token being valid — on a restore from cold, or after a
  // long background, the cached token can be expired with the refresh still
  // in flight. Firestore then sends the request with no usable credential
  // and the rules see request.auth == null, which comes back as "Missing or
  // insufficient permissions" even though nothing is wrong with the rules or
  // the account. Awaiting the token makes the SDK finish the refresh first.
  try {
    await firebaseUser.getIdToken();
  } catch { /* offline, most likely — the operations below will say so */ }

  // Plain read first, and in the overwhelmingly common case that is the whole
  // function. A transaction that reads a document and returns without writing
  // still commits a `verify` write pinned to the updateTime it read — so
  // during signup, where onboarding is writing to this very document at the
  // same time, the pin was stale by the time it committed and Firestore
  // rejected it with failed-precondition, twice, on every single signup. The
  // SDK retried and the outcome was always correct, but it was two failed
  // commits and two console errors for a question a single read answers.
  // From the SERVER, never the local cache. The session start also writes
  // lastLoginAt to this document, and for an account with no profile that
  // pending write is a one-field local copy: a cache read saw it, reported
  // "exists", and this function returned without creating anything. The
  // server then refused the one-field write, and the account was left with
  // no profile for good — the exact case this safety net is for.
  try {
    if ((await getDocFromServer(ref)).exists()) return;
  } catch { /* fall through — the transaction below is the real guarantee */ }

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (snap.exists()) return;

    // Resolved via the SAME shared helper signUp() uses (src/lib/auth.ts),
    // not a separate copy of the same logic — this function and signUp()
    // both race to create the same fresh user doc right after
    // createUserWithEmailAndPassword (onAuthStateChanged fires immediately,
    // so this can run concurrently with signUp()'s own explicit doc write).
    // Firestore's security rules forbid trainerId from ever being CHANGED
    // on an update (by design — it's how a client could otherwise grant
    // itself access to another trainer's tenant). If the two writers
    // resolved trainerId differently (or one omitted it), whichever write
    // landed second — now an update, since the doc exists — would get
    // rejected as an unauthorized "change". A shared resolver guarantees
    // agreement instead of relying on two copies staying in sync by hand.
    //
    // Called here, inside the transaction after the existence check, not
    // before it — this is the ensureUserDoc() safety-net path that also
    // runs on every ordinary login/session-restore for already-onboarded
    // users, where snap.exists() is true and trainerId is never used;
    // resolving it up front would cost every login an extra Firestore read
    // (up to the full 3s timeout on a slow network) for a value that gets
    // thrown away immediately.
    const trainerId = await resolveTrainerId();

    console.info('[Auth] Creating missing Firestore doc for', firebaseUser.uid);
    tx.set(ref, {
      id: firebaseUser.uid,
      displayName: firebaseUser.displayName ?? firebaseUser.email?.split('@')[0] ?? 'User',
      email: firebaseUser.email ?? '',
      photoURL: firebaseUser.photoURL ?? null,
      weightUnit: 'kg',
      role: 'user',
      trainerId,
      onboardingComplete: false,
      // Only for an account made in the last few minutes: this also repairs
      // a missing doc for an old account, which must keep what it had.
      ...(Date.now() - new Date(firebaseUser.metadata.creationTime ?? 0).getTime() < 10 * 60_000 ? storeSignupMarker() : {}),
      createdAt: serverTimestamp(),
      lastActive: serverTimestamp(),
      stats: {
        streak: 0,
        // 1, not 0 — matches signUp()'s seed in auth.ts and xpToPowerLevel(0).
        powerLevel: 1,
        totalWorkouts: 0,
        totalWeightLifted: 0,
      },
    });
  });
}

/**
 * ensureUserDoc, plus one retry on a permission error with a forced token
 * refresh in between.
 *
 * A token can still be rejected after the await above — it can expire in the
 * milliseconds between being fetched and the request landing, and Safari on
 * iOS suspends background tabs hard enough that a restored session comes
 * back with a token the server has already stopped accepting. Both surface
 * identically, as permission-denied.
 *
 * getIdToken(true) forces a round trip to Firebase Auth for a genuinely
 * new token rather than returning the cached one, so the retry is attempted
 * with a different credential than the one that just failed — otherwise it
 * would fail the same way and only make noise twice.
 *
 * One retry, not a loop: if a fresh token is also refused, the cause is not
 * the token and repeating cannot fix it.
 */
async function ensureUserDocWithRetry(firebaseUser: User): Promise<void> {
  try {
    await ensureUserDoc(firebaseUser);
  } catch (err) {
    if ((err as { code?: string })?.code !== 'permission-denied') throw err;
    console.warn('[Auth] ensureUserDoc denied — refreshing the token and retrying once.');
    await firebaseUser.getIdToken(true);
    await ensureUserDoc(firebaseUser);
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [loading, setLoading] = useState(true);
  const [profileFromCache, setProfileFromCache] = useState(true);
  const profileUnsubRef = useRef<(() => void) | null>(null);

  const subscribeToProfile = (firebaseUser: User, authErrorRetries = 0) => {
    const uid = firebaseUser.uid;

    // Cancel any previous listener
    profileUnsubRef.current?.();
    // Only a fresh sign-in starts from "unconfirmed"; the permission-denied
    // retries below re-enter here for the same user and must not reset it.
    if (authErrorRetries === 0) setProfileFromCache(true);

    // Right after onAuthStateChanged fires with a new user (especially when
    // switching accounts in the same session), the Firestore SDK's underlying
    // connection needs a brief moment to actually attach the new ID token —
    // requests issued in that window can fail with permission-denied even
    // though the user IS properly signed in. Forcing a fresh token closes most
    // of that gap.
    //
    // Started here, but deliberately NOT awaited before subscribing. Awaiting
    // it put a network round trip to Google in front of the profile listener,
    // and the app layout renders a full-page spinner until the profile
    // arrives — so every launch, for every member, held the entire app behind
    // a token refresh that is unnecessary in the common case, because a
    // returning session already has a valid token attached from last time.
    //
    // The race it guards against is still covered: the listener's error
    // handler retries on permission-denied, and by the time the first retry
    // fires this refresh has long since landed.
    void firebaseUser.getIdToken(true).catch(() => {});
    awaitSignupInFlight().then(() => {
      // signUp() just wrote (or is actively writing) this exact doc itself
      // — running the transactional check-and-create here too is not just
      // redundant, it's the actual race that was surfacing as a permission
      // error on new-user onboarding (this transaction's write racing
      // signUp()'s own write to the same doc). Skipping it here closes
      // that window entirely instead of relying on the transaction to lose
      // the race gracefully.
      // awaitSignupInFlight() above means signUp() has already written this
      // document (or failed trying), so there is no write left to race. The
      // safety net runs either way now: ensureUserDoc returns early when the
      // document is there, and is the only thing that can create it when
      // signUp's own write did not land.
      // Not awaited. This is a safety net for the one case where a user doc
      // is missing, and it was sitting on the critical path of every single
      // app open: a Firestore transaction, and then a write, before the
      // listener that produces the profile was even attached. The profile
      // gates the whole app, so every launch paid for two extra round trips
      // to confirm something that is true for every existing account.
      //
      // Running it alongside the listener is correct in both cases. When the
      // document exists the listener serves it immediately, from the
      // persistent local cache if there is one, and this no-ops. When it does
      // not, the listener simply sees nothing yet and fires again the moment
      // this creates it.
      if (!isPendingSignup(uid)) {
        void ensureUserDocWithRetry(firebaseUser).catch(async (err) => {
          console.error('[Auth] ensureUserDoc failed:', err);
          // Failing is not the same as the account being broken. Closing the
          // tab mid-flight, a dropped connection, an expired token, or
          // signUp()'s own write landing first all reject this transaction
          // while leaving a perfectly good profile behind — and the alert
          // said "this account has no profile and never will" for every one
          // of them. Look before shouting: if the document is there, the
          // safety net did not need to do anything and there is nothing to
          // report.
          const code = (err as { code?: string })?.code ?? 'unknown';
          const ref = doc(db, 'users', firebaseUser.uid);
          // Still this person's session? A refusal after they signed out (or
          // were signed out) says nothing about their account.
          const stillHere = () => auth.currentUser?.uid === firebaseUser.uid;
          if (!stillHere()) return;
          // A token can take a few seconds to be accepted after sign-in; the
          // profile listener waits up to about twenty for the same reason.
          // Try again on that scale before calling the account broken.
          for (const wait of [1500, 4000, 8000]) {
            await new Promise((r) => setTimeout(r, wait));
            if (!stillHere()) return;
            try {
              await firebaseUser.getIdToken(true);
              await ensureUserDoc(firebaseUser);
              console.info('[Auth] ensureUserDoc succeeded on a later attempt — not reported.');
              return;
            } catch { /* next attempt */ }
          }
          if (!stillHere()) return;
          // What the server says now, so the report states what is known:
          // "has no profile" only when that was actually seen.
          let state: 'exists' | 'missing' | 'unreadable' = 'unreadable';
          try { state = (await getDocFromServer(ref)).exists() ? 'exists' : 'missing'; } catch { /* unreadable */ }
          if (state === 'exists') {
            console.info('[Auth] ensureUserDoc failed but the profile exists — transient, not reported.');
            return;
          }
          // Carry the Firebase error code in the message itself. The daily
          // digest lists messages only, so without it every one of these
          // arrives looking identical and says nothing about the cause.
          reportIssue(state === 'missing'
            ? `ensureUserDoc failed (${code}) — account has no profile document`
            : `ensureUserDoc failed (${code}) — profile could not be read or created after retries`, err);
        });
      }
      Promise.resolve()
        .then(() => {
          // Record login time on every session start — ensureUserDoc only sets
          // this once (at account creation, via its merge-and-return-early
          // guard), so it doesn't reflect actual last-login without this.
          // updateDoc, not a merging setDoc: on an account with no profile a
          // merge creates a one-field local copy of the document (see
          // ensureUserDoc); an update of a missing document does nothing.
          updateDoc(doc(db, 'users', uid), { lastLoginAt: serverTimestamp() }).catch(() => {});
          // includeMetadataChanges: when the server copy matches the cached
          // one byte for byte, Firestore fires no second data event — so
          // without this the "server has confirmed it" signal would never
          // arrive for the common case and the guard below would wait out
          // its full grace period on every launch.
          const unsub = onSnapshot(
            doc(db, 'users', uid),
            { includeMetadataChanges: true },
            (snap) => {
              // One-way latch per sign-in: once the server has confirmed
              // the profile, a later cache-only event (the stream blipping
              // when a phone switches network or comes back from the
              // background) must not flip the app back to a loading hold.
              if (!snap.metadata.fromCache) setProfileFromCache(false);
              if (!snap.exists()) return;
              const p = snap.data() as UserProfile;
              setProfile(p);
              // Only the admin area uses the tenant document, and the rules
              // only let staff read it — a member asking would be refused.
              if (p.trainerId && (p.role === 'admin' || p.role === 'trainer')) {
                getTenant(p.trainerId).then(setTenant).catch(console.error);
              }
            },
            (err) => {
              console.error('[Auth] profile listener error:', err);
              // Self-heal from the token-propagation race above instead of
              // leaving the user stuck on placeholder data until they
              // manually refresh. One retry at 1.5s was not enough: on a
              // brand-new signup the live log showed both the first attempt
              // and the single retry denied, and the doc write itself only
              // acknowledged after that — so the listener was dead by the
              // time the profile existed, and the member never got past
              // onboarding. Back off up to five times (about 20s in total),
              // which outlasts any token attach seen so far.
              if (authErrorRetries < 5 && err.code === 'permission-denied') {
                // First retry is quick — it exists to cover the token attach,
                // which resolves in a few hundred milliseconds — then backs
                // off for the genuinely slow cases.
                const delay = authErrorRetries === 0 ? 400 : 1500 * authErrorRetries;
                setTimeout(() => subscribeToProfile(firebaseUser, authErrorRetries + 1), delay);
                return;
              }
              // Out of retries. The member is signed in with no profile, which
              // means a blank or stuck app for them. This is the report that
              // was missing when new signups were failing silently.
              // Message kept constant so the Errors tab groups every
              // occurrence together; the varying detail goes in the payload,
              // which is not part of the fingerprint.
              reportIssue(
                'Profile listener gave up — member signed in with no profile',
                `code=${err.code} retries=${authErrorRetries}\n${err.stack ?? err.message}`,
              );
            },
          );
          profileUnsubRef.current = unsub;

          // Non-blocking stats migration — moved inside this same
          // getIdToken(true) chain (it used to fire immediately, outside
          // it) so its own Firestore reads get the same token-propagation
          // protection as everything else here, instead of racing ahead of
          // the connection's auth handshake on a brand-new sign-in.
          checkAndRunMigration(uid).catch(console.error);
        });
    });
  };

  const refreshProfile = async () => {
    if (user) {
      const data = await getUserDoc(user.uid);
      if (data) setProfile(data as UserProfile);
    }
  };

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      // A synchronous, pre-paint-readable record that this device has a
      // session. Firebase keeps the real session in IndexedDB, which the
      // inline script in layout.tsx cannot read before first paint; this
      // flag is what lets the landing show the brand splash to a returning
      // member instead of flashing the marketing page at them. Cleared on
      // sign-out so a shared device does not keep hiding the landing.
      try {
        if (firebaseUser) localStorage.setItem('wf:session', '1');
        else localStorage.removeItem('wf:session');
      } catch { /* private mode — the landing just renders normally */ }
      if (firebaseUser) {
        subscribeToProfile(firebaseUser);
      } else {
        profileUnsubRef.current?.();
        profileUnsubRef.current = null;
        setProfile(null);
        clearConfirmedMembership();
        setProfileFromCache(true);
        setTenant(null);
      }
      setLoading(false);
    });
    return () => {
      unsub();
      profileUnsubRef.current?.();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const trainerId = profile?.trainerId ?? null;

  // A membership the server has just confirmed (lib/confirmedMembership) is
  // used at once, without waiting for the profile listener to deliver the
  // same change. The listener is then made to reconnect, because the usual
  // reason it is behind is a connection the phone left dead.
  const [confirmed, setConfirmed] = useState<Confirmed | null>(() => confirmedMembership());
  useEffect(() => onConfirmedMembership(() => setConfirmed(confirmedMembership())), []);
  const liveGrants = hasActiveSubscription(profile);
  const shownProfile = withConfirmed(profile, user?.uid, confirmed, liveGrants);
  useEffect(() => {
    if (!confirmed) return;
    if (!user || confirmed.uid !== user.uid) { clearConfirmedMembership(); return; }
    if (liveGrants) {
      // The listener has caught up. If it took long, say so: that is the
      // "paid, but access took a minute" case, and this is its measurement.
      const lag = Date.now() - confirmed.at;
      if (lag > 8000) reportIssue(`Profile listener was ${Math.round(lag / 1000)}s behind the server after a payment`, `field=${confirmed.field} source=${confirmed.record.source ?? ''} store=${confirmed.record.store ?? ''}`);
      clearConfirmedMembership();
      return;
    }
    // Two seconds is ample for a healthy connection. Past that, drop it and
    // open a new one; pending writes are kept and listeners resume.
    const t = setTimeout(() => { void disableNetwork(db).then(() => enableNetwork(db)).catch(() => {}); }, 2000);
    return () => clearTimeout(t);
  }, [confirmed, liveGrants, user]);

  return (
    <AuthContext.Provider value={{ user, profile: shownProfile, tenant, trainerId, loading, profileFromCache, refreshProfile }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
