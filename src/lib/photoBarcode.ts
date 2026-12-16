/**
 * Finds a retail barcode in an uploaded photo, on the server.
 *
 * When a member photographs a pack with its barcode in view, the product can
 * be looked up directly, which is quicker and more exact than asking the AI
 * model to estimate it. The photo is read twice, at full and at half size, and
 * a number counts only when both agree and its check digit passes: a single
 * read can come back as a valid-looking wrong number (see barcodeAccept).
 *
 * Takes tens of milliseconds. Any failure returns null and the caller carries
 * on with the model, so this can only ever make an analysis faster.
 */
import { readFile } from 'fs/promises';
import path from 'path';
import { gtinCheckDigitOk } from '@/lib/barcodeAccept';

type Reader = typeof import('zxing-wasm/reader');
let engine: Promise<Reader | null> | null = null;

function load(): Promise<Reader | null> {
  if (!engine) {
    engine = (async () => {
      try {
        const [m, wasmBinary] = await Promise.all([import('zxing-wasm/reader'), readFile(path.join(process.cwd(), 'public', 'wasm', 'zxing_reader.wasm'))]);
        await m.prepareZXingModule({ overrides: { wasmBinary: wasmBinary.buffer.slice(wasmBinary.byteOffset, wasmBinary.byteOffset + wasmBinary.byteLength) as ArrayBuffer }, fireImmediately: true });
        return m;
      } catch (e) {
        console.warn('[photoBarcode] engine unavailable:', (e as Error)?.message);
        return null;
      }
    })();
  }
  return engine;
}

export async function barcodeInPhoto(image: Uint8Array): Promise<string | null> {
  try {
    const m = await load();
    if (!m) return null;
    const base = { formats: ['EAN-13', 'EAN-8', 'UPC-A'] as ('EAN-13' | 'EAN-8' | 'UPC-A')[], tryHarder: true, tryRotate: true, tryInvert: false, maxNumberOfSymbols: 1 };
    const [full] = await m.readBarcodes(image, { ...base, tryDownscale: false });
    if (!full?.isValid || !gtinCheckDigitOk(full.text)) return null;
    const [half] = await m.readBarcodes(image, { ...base, tryDownscale: true, downscaleThreshold: 100, downscaleFactor: 2 });
    return half?.isValid && half.text === full.text ? full.text : null;
  } catch { return null; }
}
