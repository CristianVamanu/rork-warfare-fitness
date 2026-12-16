/**
 * The in-page barcode scanner, used where the phone's own scanner is not
 * available: browsers, the installed web app, and the iPhone app's web view.
 *
 * It reads the camera several times a second with ZXing's C++ engine compiled
 * to WebAssembly, which is far quicker and steadier on 1D retail barcodes than
 * the JavaScript port used before. Each pass looks at a band across the middle
 * of the picture (where the guide box is), at full sharpness; every fourth
 * pass looks at the whole frame, turned codes included. A number is accepted
 * once it has been read at two different sizes.
 *
 * The engine file is served from this site (/wasm), not a CDN.
 */
import { acceptRead, newCandidate } from '@/lib/barcodeAccept';

type Reader = typeof import('zxing-wasm/reader');
let engine: Promise<Reader | null> | null = null;

/** Loads the engine once. Resolves null where WebAssembly cannot run, so the caller can fall back. */
export function loadBarcodeEngine(): Promise<Reader | null> {
  if (!engine) {
    engine = (async () => {
      try {
        if (typeof WebAssembly === 'undefined') return null;
        const m = await import('zxing-wasm/reader');
        await m.prepareZXingModule({ overrides: { locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? '/wasm/zxing_reader.wasm' : prefix + path) }, fireImmediately: true });
        return m;
      } catch (e) {
        console.warn('[Barcode] fast engine unavailable:', (e as Error)?.message);
        engine = null;
        return null;
      }
    })();
  }
  return engine;
}

export interface ScanControls { stop(): void }

const FORMATS = ['EAN-13', 'EAN-8', 'UPC-A', 'UPC-E', 'Code128', 'Code39'] as const;
const PAUSE_MS = 60;

export async function startWebBarcodeScan(reader: Reader, video: HTMLVideoElement, onCode: (code: string) => void): Promise<ScanControls> {
  // `ideal` everywhere: the browser picks the main rear lens and never throws
  // for a size it cannot give. Full HD keeps the bars of a small code several
  // pixels wide at arm's length.
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 }, ...({ focusMode: 'continuous' } as Record<string, unknown>) },
  });
  let stopped = false, timer: ReturnType<typeof setTimeout> | null = null;
  const stop = () => {
    stopped = true; if (timer) clearTimeout(timer);
    stream.getTracks().forEach((t) => t.stop());
    try { video.srcObject = null; } catch { /* noop */ }
  };
  try {
    video.srcObject = stream; video.setAttribute('playsinline', 'true'); video.muted = true;
    await video.play();
    // A little zoom lets the phone stay far enough back to focus, where the camera allows it.
    const track = stream.getVideoTracks()[0];
    const caps = (track.getCapabilities?.() ?? {}) as { zoom?: { min: number; max: number } };
    if (caps.zoom && caps.zoom.max >= 1.5) track.applyConstraints({ advanced: [{ zoom: Math.min(2, caps.zoom.max) } as MediaTrackConstraintSet] }).catch(() => {});
  } catch (e) { stop(); throw e; }

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const candidate = newCandidate();
  let pass = 0;

  const tick = async () => {
    if (stopped) return;
    const vw = video.videoWidth, vh = video.videoHeight;
    if (ctx && vw && vh) {
      // Passes run band, band, band, whole frame. Each kind alternates between the two sizes.
      const whole = pass % 4 === 3, large = whole ? pass % 8 === 7 : (pass % 4) % 2 === 1 || pass % 8 === 6; pass++;
      // The band: 86% of the width, 46% of the height, centred.
      const sw = whole ? vw : Math.round(vw * 0.86), sh = whole ? vh : Math.round(vh * 0.46);
      const sx = (vw - sw) / 2, sy = (vh - sh) / 2;
      // Two sizes in turn: a true code reads the same at both, a misread does not (see barcodeAccept).
      // The second size is larger, not smaller, so thin bars are never thrown away.
      const scale = Math.min(1, 1280 / Math.max(sw, sh)) * (large ? 1.25 : 1);
      canvas.width = Math.round(sw * scale); canvas.height = Math.round(sh * scale);
      ctx.drawImage(video, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
      try {
        const found = await reader.readBarcodes(ctx.getImageData(0, 0, canvas.width, canvas.height), {
          formats: [...FORMATS], tryHarder: true, tryRotate: whole, tryInvert: false, tryDownscale: true, maxNumberOfSymbols: 1,
        });
        const hit = found.find((r) => r.isValid && r.text);
        if (hit && !stopped) {
          const code = acceptRead(candidate, hit.text, large ? 'large' : 'full');
          if (code) { stop(); onCode(code); return; }
        }
      } catch (e) { console.warn('[Barcode] read failed:', (e as Error)?.message); }
    }
    timer = setTimeout(tick, PAUSE_MS);
  };
  timer = setTimeout(tick, PAUSE_MS);
  return { stop };
}
