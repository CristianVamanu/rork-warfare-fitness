/**
 * Applying to coach here. A member fills in a short form; the admin reviews
 * it and, on approval, the account becomes a trainer. Pure checks only.
 */
export interface TrainerApplicationInput { experience: string; qualifications: string; specialties: string; why: string; link?: string }
export type TrainerApplicationStatus = 'pending' | 'approved' | 'rejected';

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export function cleanTrainerApplication(b: Record<string, unknown>): TrainerApplicationInput | string {
  const experience = text(b.experience, 1500), qualifications = text(b.qualifications, 800), specialties = text(b.specialties, 300), why = text(b.why, 1500);
  let link = text(b.link, 200);
  if (experience.length < 20) return 'Tell us a bit more about your coaching experience';
  if (qualifications.length < 3) return 'List your qualifications, or write "none yet"';
  if (why.length < 20) return 'Tell us why you want to coach here';
  if (link && !/^https?:\/\//i.test(link)) link = 'https://' + link;
  if (link && !/^https:\/\/[^\s/]+\.[^\s]+$/i.test(link.replace(/^http:/i, 'https:'))) return 'That link does not look right';
  return { experience, qualifications, specialties, why, ...(link ? { link: link.replace(/^http:/i, 'https:') } : {}) };
}

/** Whether this account may send an application now, or the reason it may not. */
export function mayApply(role: unknown, existing: TrainerApplicationStatus | null): true | string {
  if (role === 'trainer' || role === 'admin') return 'You are already on the coaching team.';
  if (existing === 'pending') return 'Your application is already with us.';
  if (existing === 'approved') return 'Your application was approved.';
  return true;   // none yet, or an earlier one was turned down: they may apply again
}
