/**
 * One pass over the marketing leads for every lead sequence.
 *
 * The hourly job used to read all opted-in leads three times, once per
 * sequence, although each sequence only acts on leads from its own source
 * (standards test, quiz, free plan). This walks them once and hands each
 * lead to the sequence for its source.
 *
 * Kept exactly as before:
 *  - leads arrive a page at a time from the caller's iterator and are
 *    handled one by one; they are never collected into a list;
 *  - a sequence that throws stops for the rest of this run and is logged,
 *    as its own loop used to, while the other sequences carry on;
 *  - a lead is handled by at most one sequence, once.
 */
export interface LeadSequence<D> {
  /** The lead `source` this sequence acts on. */
  source: string;
  /** Used in the failure log line. */
  label: string;
  run: (lead: D) => Promise<void>;
}

export interface LeadPassResult { read: number; handled: Record<string, number>; failed: string[] }

export async function runLeadPass<D>(
  leads: AsyncIterable<D>,
  sourceOf: (lead: D) => unknown,
  sequences: LeadSequence<D>[],
  onFailure: (label: string, err: unknown) => void,
): Promise<LeadPassResult> {
  const bySource = new Map(sequences.map((s) => [s.source, s]));
  const failed = new Set<string>();
  const result: LeadPassResult = { read: 0, handled: Object.fromEntries(sequences.map((s) => [s.source, 0])), failed: [] };
  if (!sequences.length) return result; // nothing enabled: the leads are not read at all
  for await (const lead of leads) {
    result.read++;
    const seq = bySource.get(String(sourceOf(lead)));
    if (!seq || failed.has(seq.source)) continue;
    try {
      await seq.run(lead);
      result.handled[seq.source]++;
    } catch (err) {
      failed.add(seq.source);
      onFailure(seq.label, err);
    }
  }
  result.failed = [...failed];
  return result;
}
