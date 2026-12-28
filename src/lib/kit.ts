import { demoKit } from '@/lib/demo3d/find';

export type Kit = 'kettlebell' | 'dumbbell' | 'barbell' | 'cable' | 'machine' | 'band' | 'straps' | 'body';

/** The equipment an exercise is done with, from its matched demo, else from its name. */
export function kitOf(name: string): Kit {
  // The name first: "Kettlebell Row" stays a kettlebell whatever its demo lists.
  for (const text of [name, ...demoKit(name)]) {
    const t = text.toLowerCase();
    if (/kettlebell/.test(t)) return 'kettlebell';
    if (/dumbbell/.test(t)) return 'dumbbell';
    if (/smith|\bmachine/.test(t)) return 'machine';
    if (/barbell|ez.?bar|trap bar|landmine|olympic/.test(t)) return 'barbell';
    if (/cable|pulldown|pushdown|rope (?:push|ext|curl|face)/.test(t)) return 'cable';
    if (/\bband/.test(t)) return 'band';
    if (/suspension|\btrx/.test(t)) return 'straps';
    if (/leg press|sled|pec deck/.test(t)) return 'machine';
  }
  return 'body';
}

/** Lifts loaded with plates on a bar, the ones the plate calculator is for. */
export const usesPlates = (name: string) => kitOf(name) === 'barbell' || [name, ...demoKit(name)].some((t) => /smith/i.test(t));
