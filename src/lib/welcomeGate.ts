/**
 * Whether the welcome video still has the floor.
 *
 * The welcome video and the app tour both open the first time a new member
 * reaches Home. The tour used to look for an open dialog once, at the moment
 * it started; the video opens when membership and its settings arrive, which
 * after a purchase is often a second or two later, so the tour was already
 * running when the video appeared and the two sat on top of each other.
 *
 * WelcomeVideo reports its state here and the tour starts only on 'clear':
 *   checking  not known yet (profile or settings still loading)
 *   waiting   there is a video this account has not seen; access not here yet
 *   open      the video is on screen, or about to be
 *   clear     nothing to wait for: seen, dismissed, no video set, or staff
 */
export type WelcomeState = 'checking' | 'waiting' | 'open' | 'clear';

let state: WelcomeState = 'checking';
const listeners = new Set<() => void>();

export function welcomeState(): WelcomeState { return state; }

export function setWelcomeState(next: WelcomeState): void {
  if (next === state) return;
  state = next;
  listeners.forEach((fn) => fn());
}

export function onWelcomeState(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/** Pure: the state for what WelcomeVideo knows. */
export function welcomeStateFor(o: {
  signedIn: boolean; hasProfile: boolean; staff: boolean; seen: boolean; dismissed: boolean;
  settings: 'loading' | 'loaded' | 'failed'; hasVideo: boolean; entitled: boolean;
}): WelcomeState {
  if (!o.signedIn || !o.hasProfile) return 'checking';
  if (o.staff || o.seen || o.dismissed) return 'clear';
  if (o.settings === 'loading') return 'checking';
  // Settings could not be read: the video is left for the next visit, so nothing opens now.
  if (o.settings === 'failed' || !o.hasVideo) return 'clear';
  return o.entitled ? 'open' : 'waiting';
}
