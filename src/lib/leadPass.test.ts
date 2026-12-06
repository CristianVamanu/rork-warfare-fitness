import { describe, it, expect } from 'vitest';
import { runLeadPass, type LeadSequence } from './leadPass';

interface Lead { id: string; source?: string }
const SOURCES = ['standards', 'onboarding', 'free-plan', 'other', undefined];
const leads: Lead[] = Array.from({ length: 1234 }, (_, i) => ({ id: `l${String(i).padStart(4, '0')}`, source: SOURCES[i % SOURCES.length] }));

/** Pages through the leads as the route's eachDoc does, counting pages and documents handed out, and how many are held at once. */
function paged(all: Lead[], pageSize = 500) {
  const stats = { pages: 0, docs: 0 };
  async function* iter() {
    for (let i = 0; i < all.length; i += pageSize) { stats.pages++; for (const d of all.slice(i, i + pageSize)) { stats.docs++; yield d; } }
  }
  return { iter, stats };
}
const seqs = (calls: Record<string, string[]>, failOn?: { source: string; id: string }): LeadSequence<Lead>[] =>
  ['standards', 'onboarding', 'free-plan'].map((source) => ({
    source, label: `${source} failed`,
    run: async (d) => { if (failOn && failOn.source === source && failOn.id === d.id) throw new Error('boom'); (calls[source] ??= []).push(d.id); },
  }));

/** The old code: one full read per sequence, each in its own try/catch, each skipping other sources. */
async function oldThreeLoops(all: Lead[], sequences: LeadSequence<Lead>[]) {
  const p = paged(all); let reads = 0;
  for (const s of sequences) {
    try { for await (const d of p.iter()) { reads++; if (d.source !== s.source) continue; await s.run(d); } } catch { /* logged, next sequence */ }
  }
  return { reads, stats: p.stats };
}

describe('one pass over the leads', () => {
  it('reads each lead once (was three times) and still pages', async () => {
    const calls: Record<string, string[]> = {}; const p = paged(leads);
    const r = await runLeadPass(p.iter(), (d) => d.source, seqs(calls), () => {});
    expect(r.read).toBe(1234);
    expect(p.stats).toEqual({ pages: 3, docs: 1234 });
    const old = await oldThreeLoops(leads, seqs({}));
    expect(old.reads).toBe(3 * 1234);
  });

  it('every sequence handles exactly the leads it handled before, each once', async () => {
    const now: Record<string, string[]> = {}, before: Record<string, string[]> = {};
    await runLeadPass(paged(leads).iter(), (d) => d.source, seqs(now), () => {});
    await oldThreeLoops(leads, seqs(before));
    expect(now).toEqual(before);
    for (const s of ['standards', 'onboarding', 'free-plan']) {
      expect(now[s]).toEqual(leads.filter((l) => l.source === s).map((l) => l.id));
      expect(new Set(now[s]).size).toBe(now[s].length);
    }
  });

  it('a sequence that throws stops for the rest of the run, as its own loop did; the others are unaffected', async () => {
    const failOn = { source: 'onboarding', id: leads.filter((l) => l.source === 'onboarding')[40].id };
    const now: Record<string, string[]> = {}, before: Record<string, string[]> = {}; const logged: string[] = [];
    const r = await runLeadPass(paged(leads).iter(), (d) => d.source, seqs(now, failOn), (label) => logged.push(label));
    await oldThreeLoops(leads, seqs(before, failOn));
    expect(now).toEqual(before);
    expect(now.onboarding).toHaveLength(40);
    expect(now.standards).toHaveLength(leads.filter((l) => l.source === 'standards').length);
    expect(logged).toEqual(['onboarding failed']);
    expect(r.failed).toEqual(['onboarding']);
  });

  it('a switched-off sequence is not run, and with none enabled the leads are not read at all', async () => {
    const calls: Record<string, string[]> = {};
    await runLeadPass(paged(leads).iter(), (d) => d.source, seqs(calls).filter((s) => s.source !== 'standards'), () => {});
    expect(calls.standards).toBeUndefined();
    expect(calls.onboarding!.length).toBeGreaterThan(0);
    const p = paged(leads);
    const r = await runLeadPass(p.iter(), (d) => d.source, [], () => {});
    expect(r.read).toBe(0);
    expect(p.stats.docs).toBe(0);
  });

  it('holds one lead at a time: nothing is collected into a list', async () => {
    let alive = 0, peak = 0;
    async function* iter() { for (const d of leads) { alive++; peak = Math.max(peak, alive); yield d; alive--; } }
    await runLeadPass(iter(), (d) => d.source, seqs({}), () => {});
    expect(peak).toBe(1);
  });

  it('a failure reading the leads reaches the caller, which logs it', async () => {
    async function* broken(): AsyncGenerator<Lead> { yield leads[0]; throw new Error('index missing'); }
    await expect(runLeadPass(broken(), (d) => d.source, seqs({}), () => {})).rejects.toThrow('index missing');
  });
});
