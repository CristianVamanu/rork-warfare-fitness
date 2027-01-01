/**
 * What a finished checkout is reported as to Meta and GA4.
 *
 * Every completed checkout used to be reported as a Purchase with no amount.
 * Most first checkouts only start a trial, so ads looked like they were
 * selling when nothing had been charged yet, and Meta was taught to find
 * people who start trials while being told they were buyers. A trial is now
 * StartTrial and a real charge is Purchase, each with what was paid today.
 *
 * Reporting only: nothing here decides access, price or billing.
 */

import { trackEvent } from '@/lib/analytics';
import type { PurchaseKind } from '@/lib/purchaseNotice';

export interface Sale {
  trial: boolean;
  /** Charged today, in whole units (19.99). Absent when not known. */
  value?: number;
  currency?: string;
}

// Stripe sends these in whole units already; everything else is in cents.
const ZERO_DECIMAL = new Set(['BIF', 'CLP', 'DJF', 'GNF', 'JPY', 'KMF', 'KRW', 'MGA', 'PYG', 'RWF', 'UGX', 'VND', 'VUV', 'XAF', 'XOF', 'XPF']);

/** Trial is read from our own metadata, never from the amount: a paid trial charges a small fee today and is still a trial. */
export function saleFromSession(s: { amount_total?: number | null; currency?: string | null; metadata?: Record<string, string> | null }): Sale {
  const trial = s.metadata?.trialUsed === 'true';
  if (typeof s.amount_total !== 'number' || !s.currency) return { trial };
  const currency = s.currency.toUpperCase();
  return { trial, value: ZERO_DECIMAL.has(currency) ? s.amount_total : s.amount_total / 100, currency };
}

/** The event for a sale. Unknown details fall back to a plain Purchase, as before. */
export function saleEvent(sale: Sale | null): { name: 'StartTrial' | 'Purchase'; params?: { value: number; currency: string } } {
  const params = sale && typeof sale.value === 'number' && sale.currency ? { value: sale.value, currency: sale.currency } : undefined;
  return { name: sale?.trial ? 'StartTrial' : 'Purchase', ...(params ? { params } : {}) };
}

const key = (kind: PurchaseKind) => `wf:sale:${kind}`;

/** Kept for this tab only, until the page that thanks the member reports it. */
export function rememberSale(kind: PurchaseKind, sale: Sale): void {
  try { sessionStorage.setItem(key(kind), JSON.stringify(sale)); } catch { /* reported without details */ }
}

export function reportSale(kind: PurchaseKind): void {
  let sale: Sale | null = null;
  try {
    const raw = sessionStorage.getItem(key(kind));
    if (raw) { sale = JSON.parse(raw) as Sale; sessionStorage.removeItem(key(kind)); }
  } catch { sale = null; }
  const e = saleEvent(sale);
  trackEvent(e.name, e.params);
}
