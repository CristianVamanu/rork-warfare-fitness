import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { acceptRead, gtinCheckDigitOk, newCandidate } from './barcodeAccept';

describe('gtinCheckDigitOk', () => {
  it('accepts real retail codes', () => {
    expect(gtinCheckDigitOk('5449000000996')).toBe(true);   // EAN-13
    expect(gtinCheckDigitOk('036000291452')).toBe(true);    // UPC-A
    expect(gtinCheckDigitOk('96385074')).toBe(true);        // EAN-8
  });
  it('rejects a single wrong digit, a wrong length and non-digits', () => {
    expect(gtinCheckDigitOk('5449000000997')).toBe(false);
    expect(gtinCheckDigitOk('5449000000')).toBe(false);
    expect(gtinCheckDigitOk('54490000009a6')).toBe(false);
  });
});

describe('acceptRead', () => {
  it('needs the same number from two different sizes', () => {
    const c = newCandidate();
    expect(acceptRead(c, '5449000000996', 'full')).toBeNull();
    expect(acceptRead(c, '5449000000996', 'full')).toBeNull();          // the same size again proves nothing
    expect(acceptRead(c, '5449000000996', 'large')).toBe('5449000000996');
  });
  it('never accepts the misread seen in testing, which only ever appeared at one size', () => {
    const c = newCandidate();
    for (let i = 0; i < 5; i++) expect(acceptRead(c, '0966666022940', 'full')).toBeNull();
    expect(acceptRead(c, '5449000000996', 'large')).toBeNull();         // a different number starts again
    expect(acceptRead(c, '5449000000996', 'full')).toBe('5449000000996');
  });
  it('throws away reads whose check digit fails, and codes that are not product numbers', () => {
    const c = newCandidate();
    expect(acceptRead(c, '5449000000997', 'full')).toBeNull();
    expect(acceptRead(c, '5449000000997', 'large')).toBeNull();
    expect(acceptRead(newCandidate(), 'ABC-123', 'full')).toBeNull();
    expect(acceptRead(newCandidate(), '123', 'full')).toBeNull();
  });
  it('accepts short codes with no check we can run (Code 128, Code 39) once two sizes agree', () => {
    const d = newCandidate();
    expect(acceptRead(d, '1234567', 'full')).toBeNull();
    expect(acceptRead(d, '1234567', 'large')).toBe('1234567');
  });
});

describe('the scanner engine file served to phones', () => {
  it('is the same file as the installed zxing-wasm package', () => {
    const served = readFileSync('public/wasm/zxing_reader.wasm'), pkg = readFileSync('node_modules/zxing-wasm/dist/reader/zxing_reader.wasm');
    expect(served.equals(pkg)).toBe(true);
  });
});
