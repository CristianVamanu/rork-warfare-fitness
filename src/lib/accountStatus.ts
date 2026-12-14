import { subscriptionGrantsAccess } from '@/lib/membership';

/**
 * One line for the admin Clients tab saying where an account stands: paying,
 * on a trial, given access by an admin, stopped at checkout, or just an
 * account. Read from the user document only, so it is a best reading, not a
 * ledger: Stripe and the stores remain the record of what was charged.
 */
export type AccountStatusTone = 'good' | 'trial' | 'granted' | 'warn' | 'muted';
export interface AccountStatus { label: string; detail: string; tone: AccountStatusTone }

type Membership = {
  status?: string; expiresAt?: unknown; grantedBy?: string; planName?: string;
  stripeSubscriptionId?: string; cancelAtPeriodEnd?: boolean; source?: string; inStoreTrial?: boolean;
};
export interface AccountStatusInput {
  membership?: Membership | null;
  trialUsedAt?: unknown;
  checkoutIntent?: { planName?: string } | null;
  signupPlatform?: string;
}

const toDate = (v: unknown): Date | null => {
  if (!v) return null;
  const d = (v as { toDate?: () => Date })?.toDate?.() ?? new Date(v as string | number | Date);
  return d instanceof Date && !isNaN(d.getTime()) ? d : null;
};
const day = (d: Date | null) => (d ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
/** A first period this short after the trial began is the trial itself, not a paid month. */
const TRIAL_MAX_DAYS = 16;

export function accountStatus(u: AccountStatusInput): AccountStatus {
  const m = u.membership ?? {};
  const expires = toDate(m.expiresAt);
  const plan = m.planName ? `${m.planName} · ` : '';
  const fromStore = m.source === 'google_play' || m.source === 'app_store';
  const store = m.source === 'app_store' ? 'App Store' : 'Google Play';

  if (subscriptionGrantsAccess(m)) {
    if (m.grantedBy) return { label: 'Granted by admin', detail: `${plan}no payment`, tone: 'granted' };
    const ends = expires ? `${m.cancelAtPeriodEnd ? 'ends' : 'renews'} ${day(expires)}` : 'no end date';
    if (fromStore) return { label: m.inStoreTrial ? 'Store trial' : 'Paying', detail: `${plan}${store} · ${ends}`, tone: m.inStoreTrial ? 'trial' : 'good' };
    if (m.stripeSubscriptionId) {
      const began = toDate(u.trialUsedAt);
      const onTrial = !!began && !!expires && expires.getTime() - began.getTime() <= TRIAL_MAX_DAYS * 86_400_000;
      return onTrial
        ? { label: 'Trial, card entered', detail: `${plan}first charge ${day(expires)}`, tone: 'trial' }
        : { label: 'Paying', detail: `${plan}card · ${ends}`, tone: 'good' };
    }
    return { label: 'Active, no payment on record', detail: 'no card, store or admin grant found', tone: 'warn' };
  }
  if (m.stripeSubscriptionId || fromStore) {
    return { label: 'Lapsed', detail: `${plan}${expires ? `ended ${day(expires)}` : 'subscription ended'}`, tone: 'warn' };
  }
  if (u.checkoutIntent) return { label: 'Left at checkout', detail: u.checkoutIntent.planName ? `chose ${u.checkoutIntent.planName}, no card entered` : 'no card entered', tone: 'warn' };
  const app = u.signupPlatform === 'ios' ? 'iPhone app' : u.signupPlatform === 'android' ? 'Android app' : 'web';
  return { label: 'Account only', detail: `signed up on ${app}, never started a plan`, tone: 'muted' };
}
