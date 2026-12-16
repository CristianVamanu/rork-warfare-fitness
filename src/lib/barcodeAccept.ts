/**
 * Decides when a decoded barcode can be trusted: the same number must be read
 * from the picture at two different sizes.
 *
 * A check digit alone is not enough. In testing, a small, slightly tilted
 * EAN-13 was read as a different 13-digit number whose check digit happened to
 * pass (one wrong read in ten does), and it was read that way every time at
 * that size. Resized, the same picture gave no read at all. So the scanner
 * alternates between two sizes and a number counts only once both have
 * produced it. The cost is one extra read, a fraction of a second.
 */
export function gtinCheckDigitOk(code: string): boolean {
  if (!/^(\d{8}|\d{12}|\d{13})$/.test(code)) return false;
  const digits = code.split('').map(Number);
  const check = digits.pop()!;
  // Counting from the right of the remaining digits, weights go 3, 1, 3, 1…
  const sum = digits.reverse().reduce((s, d, i) => s + d * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

export interface Candidate { code: string; sizes: string[] }
export const newCandidate = (): Candidate => ({ code: '', sizes: [] });

/**
 * Feed each decoded read in with the size it was read at; returns the code once
 * two different sizes agree, else null. `prev` is updated in place.
 */
export function acceptRead(prev: Candidate, text: string, size: string): string | null {
  const code = text.trim();
  const reset = () => { prev.code = ''; prev.sizes = []; return null; };
  // Product codes are digits only; anything else is a stray label or shipping code.
  if (!/^\d{6,14}$/.test(code)) return reset();
  // A 12 or 13 digit read whose check digit fails is a misread: it does not count.
  if ((code.length === 13 || code.length === 12) && !gtinCheckDigitOk(code)) return reset();
  if (prev.code !== code) { prev.code = code; prev.sizes = []; }
  if (!prev.sizes.includes(size)) prev.sizes.push(size);
  return prev.sizes.length >= 2 ? code : null;
}
