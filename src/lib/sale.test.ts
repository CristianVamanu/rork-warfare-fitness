import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { saleFromSession, saleEvent, rememberSale, reportSale } from './sale';
import { trackEvent } from './analytics';

describe('what a checkout is reported as', () => {
  it('a free trial is a trial, not a sale', () => {
    const s = saleFromSession({ amount_total: 0, currency: 'gbp', metadata: { trialUsed: 'true' } });
    expect(saleEvent(s)).toEqual({ name: 'StartTrial', params: { value: 0, currency: 'GBP' } });
  });
  it('a paid trial is still a trial, worth only its fee', () => {
    const s = saleFromSession({ amount_total: 100, currency: 'usd', metadata: { trialUsed: 'true' } });
    expect(saleEvent(s)).toEqual({ name: 'StartTrial', params: { value: 1, currency: 'USD' } });
  });
  it('a real charge is a purchase with the amount paid', () => {
    const s = saleFromSession({ amount_total: 1999, currency: 'gbp', metadata: {} });
    expect(saleEvent(s)).toEqual({ name: 'Purchase', params: { value: 19.99, currency: 'GBP' } });
  });
  it('does not divide currencies that have no cents', () => {
    expect(saleFromSession({ amount_total: 3000, currency: 'jpy' }).value).toBe(3000);
  });
  it('sends no invented amount when it is unknown', () => {
    expect(saleEvent(null)).toEqual({ name: 'Purchase' });
    expect(saleEvent({ trial: true })).toEqual({ name: 'StartTrial' });
  });
});

describe('reporting in the browser', () => {
  const store = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); } }; };
  let fbq: ReturnType<typeof vi.fn>; let win: Record<string, unknown>; let beacons: string[];
  beforeEach(() => {
    vi.useFakeTimers(); fbq = vi.fn(); beacons = [];
    win = { location: { search: '' } };
    vi.stubGlobal('window', win); vi.stubGlobal('sessionStorage', store()); vi.stubGlobal('localStorage', store());
    vi.stubGlobal('navigator', { sendBeacon: () => false });
    vi.stubGlobal('fetch', vi.fn(async (_u: string, o: { body: string }) => { beacons.push(JSON.parse(o.body).step); return {}; }));
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('reports the remembered sale once, and our own funnel still counts it', () => {
    win.fbq = fbq;
    rememberSale('1', { trial: true, value: 0, currency: 'GBP' });
    reportSale('1');
    expect(fbq.mock.calls).toEqual([['track', 'StartTrial', { value: 0, currency: 'GBP' }]]);
    expect(beacons).toContain('paid');
    expect(sessionStorage.getItem('wf:sale:1')).toBeNull();
  });
  it('waits for a pixel that loads late, and sends once', () => {
    localStorage.setItem('cookieConsent', 'accepted');
    trackEvent('InitiateCheckout');
    vi.advanceTimersByTime(600); win.fbq = fbq; vi.advanceTimersByTime(20000);
    expect(fbq).toHaveBeenCalledTimes(1);
  });
  it('keeps nothing for someone who rejected cookies', () => {
    localStorage.setItem('cookieConsent', 'rejected');
    trackEvent('InitiateCheckout');
    win.fbq = fbq; vi.advanceTimersByTime(20000);
    expect(fbq).not.toHaveBeenCalled();
  });
});
