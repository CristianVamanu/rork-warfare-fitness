'use client';
export const dynamic = 'force-dynamic';

import { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowLeft, Scan, Flame, Beef, Wheat, AlertCircle,
  Smartphone, RefreshCw, ZapOff, Info,
} from 'lucide-react';
import { ScreenTitle } from '@/components/ui/ScreenTitle';
import toast from 'react-hot-toast';
import { getIdToken } from 'firebase/auth';
import { useAuth } from '@/contexts/AuthContext';
import { logMealAction, consumeAiTaste } from '@/lib/actions';
import { useFeatureAccess } from '@/lib/useFeatureAccess';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Modal } from '@/components/ui/Modal';
import { PaywallGate } from '@/components/ui/PaywallGate';
import { localDateHeader } from '@/lib/utils';
import { nativeScanSupported, nativeScanBarcode, nativeCameraDenied } from '@/lib/native/barcode';
import type { NutritionAnalysis } from '@/types';

import { defaultMealTypeForNow, type MealType } from '@/lib/mealTypes';
import { MealTypePicker } from '@/components/nutrition/MealTypePicker';

interface NutrientLevels {
  fat?: 'low' | 'moderate' | 'high';
  'saturated-fat'?: 'low' | 'moderate' | 'high';
  sugars?: 'low' | 'moderate' | 'high';
  salt?: 'low' | 'moderate' | 'high';
}

/** How many consecutive frames must decode to the same code before it is trusted. */
const REQUIRED_AGREEING_FRAMES = 2;

type CameraState = 'idle' | 'initializing' | 'scanning' | 'denied' | 'error';

// ---------------------------------------------------------------------------
// Root cause of black screen (previous implementation):
//  1. Missing `autoPlay` attribute on <video> — React won't play without it
//  2. No barcode detection library — only a comment placeholder
//  3. iOS Safari: { facingMode: 'environment' } alone can throw OverconstrainedError;
//     needs a two-step fallback to plain { video: true }
//  4. `@zxing/browser` now handles all of the above cross-browser
// ---------------------------------------------------------------------------

export default function BarcodePage() {
  const router = useRouter();
  const { user } = useAuth();
  const { tasteAvailable } = useFeatureAccess('barcode');
  const videoRef = useRef<HTMLVideoElement>(null);
  const readerRef = useRef<any>(null);
  const controlsRef = useRef<any>(null); // IScannerControls — .stop() actually releases the camera stream
  const scannedRef = useRef(false); // debounce: prevent multiple triggers
  // Last decoded candidate and how many consecutive frames agreed on it.
  // ZXing reports a result per frame and will happily decode a blurry or
  // half-occluded frame into a valid-looking but WRONG number — CODE_128 and
  // CODE_39 carry no mandatory check digit at all. Accepting the first
  // decode meant that misread went to OpenFoodFacts, came back "Product not
  // found", and the user rescanned the same item and got it. Two frames must
  // now agree before a code is accepted, which costs a fraction of a second
  // and removes the whole class of phantom not-founds.
  const candidateRef = useRef<{ code: string; hits: number }>({ code: '', hits: 0 });

  const [cameraState, setCameraState] = useState<CameraState>('idle');
  const [cameraError, setCameraError] = useState<string>('');
  const [manualCode, setManualCode] = useState('');
  const [result, setResult] = useState<NutritionAnalysis | null>(null);
  const [productName, setProductName] = useState('');
  const [nutriScoreGrade, setNutriScoreGrade] = useState<string | null>(null);
  const [novaGroup, setNovaGroup] = useState<number | null>(null);
  const [ecoScoreGrade, setEcoScoreGrade] = useState<string | null>(null);
  const [additives, setAdditives] = useState<string[]>([]);
  const [nutrientLevels, setNutrientLevels] = useState<NutrientLevels | null>(null);
  const [labels, setLabels] = useState<string[]>([]);
  const [showScoreDetail, setShowScoreDetail] = useState(false);
  // Everything the details panel is capable of showing. Kept beside the state
  // it reads so a new section added to that panel is visibly missing here.
  const hasProductDetail = !!(
    nutriScoreGrade || novaGroup || ecoScoreGrade
    || additives.length > 0 || labels.length > 0
    || (nutrientLevels && Object.keys(nutrientLevels).length > 0)
  );
  // Was hardcoded to 'snack' — a scanned ready meal at 7pm is dinner.
  const [mealType, setMealType] = useState<MealType>('snack');
  useEffect(() => { setMealType(defaultMealTypeForNow()); }, []);
  // OpenFoodFacts always returns values per 100g — logging that raw meant
  // scanning a whole box of cereal and hitting "Add to Log" always recorded
  // exactly 100g's worth, with no way to say "I actually ate 250g of this."
  const [servingGrams, setServingGrams] = useState(100);
  // One serving as printed on the pack, when the database has it.
  const [packServing, setPackServing] = useState<number | null>(null);
  // The product is in the database but its nutrition table is empty.
  const [noNutrition, setNoNutrition] = useState(false);
  const [saving, setSaving] = useState(false);
  const [searching, setSearching] = useState(false);
  const [remaining, setRemaining] = useState<number | null>(null);

  useEffect(() => {
    if (!user) return;
    getIdToken(user)
      .then((token) => fetch('/api/nutrition/barcode/usage', { headers: { Authorization: `Bearer ${token}`, ...localDateHeader() } }))
      .then((res) => res.json())
      .then((data: { remaining?: number }) => { if (typeof data.remaining === 'number') setRemaining(data.remaining); })
      .catch(() => {});
  }, [user]);

  // No cameraState dependency here on purpose: this is called from inside the
  // decodeFromVideoDevice callback, a closure frozen at scanner-start time by
  // startScanner's empty-deps useCallback. A cameraState-gated check here
  // would compare against the stale value from that render and silently skip
  // setCameraState('idle') on a successful scan — the scanner UI would keep
  // showing "scanning" forever even though decoding had already stopped.
  const stopScanner = useCallback(() => {
    // BrowserCodeReader has no reset() method — the object that actually
    // controls (and can release) the camera stream is the `controls` value
    // decodeFromVideoDevice() resolves with, not the reader instance itself.
    try { controlsRef.current?.stop(); } catch { /* noop */ }
    controlsRef.current = null;
    readerRef.current = null;
    scannedRef.current = false;
    candidateRef.current = { code: '', hits: 0 };
    setCameraState('idle');
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      try { controlsRef.current?.stop(); } catch { /* noop */ }
    };
  }, []);

  const lookupBarcodeRef = useRef<(code: string) => void>(() => {});

  const startScanner = useCallback(async () => {
    if (!videoRef.current) return;
    setCameraState('initializing');
    setCameraError('');
    scannedRef.current = false;
    candidateRef.current = { code: '', hits: 0 };

    // Inside the iOS/Android app: Google's native scanner (autofocus, auto
    // zoom, its own full-screen UI). The web-view camera below could not lock
    // onto a product barcode on Android. A null result means cancelled or
    // unavailable; the page simply returns to idle.
    if (await nativeScanSupported()) {
      try {
        const code = await nativeScanBarcode((pct) => setCameraError(`Downloading scanner… ${pct}%`));
        setCameraState('idle');
        setCameraError('');
        if (code) { scannedRef.current = true; lookupBarcodeRef.current(code); }
        else if (await nativeCameraDenied()) {
          // The system scanner closes without a word when camera access is
          // off, which looked like the button doing nothing.
          setCameraState('denied');
          setCameraError('Camera access is off for Warfare Fitness. Turn it on in your phone settings, or type the barcode number below.');
        }
      } catch (e) {
        setCameraState('error');
        setCameraError((e as Error)?.message || 'Scanner failed to open. Use manual entry below.');
      }
      return;
    }

    try {
      // The fast scanner first (WebAssembly engine, several reads a second).
      // Where that engine cannot load, the older JavaScript reader below runs.
      const fast = await import('@/lib/webBarcodeScanner');
      const engine = await fast.loadBarcodeEngine();
      if (engine) {
        setCameraState('scanning');
        controlsRef.current = await fast.startWebBarcodeScan(engine, videoRef.current, (code) => {
          if (scannedRef.current) return;
          scannedRef.current = true;
          stopScanner();
          lookupBarcodeRef.current(code);
        });
        return;
      }

      // Dynamic import keeps ZXing out of the server bundle
      const { BrowserMultiFormatReader } = await import('@zxing/browser');
      const { NotFoundException } = await import('@zxing/library');
      const { DecodeHintType, BarcodeFormat } = await import('@zxing/library');

      const hints = new Map();
      // Product barcode formats only — QR_CODE/DATA_MATRIX commonly encode
      // arbitrary URLs/text, not product identifiers, and a stray QR scan
      // would pass a URL-shaped string through as a "barcode", breaking the
      // OpenFoodFacts lookup request downstream.
      hints.set(DecodeHintType.POSSIBLE_FORMATS, [
        BarcodeFormat.EAN_13,
        BarcodeFormat.EAN_8,
        BarcodeFormat.UPC_A,
        BarcodeFormat.UPC_E,
        BarcodeFormat.CODE_128,
        BarcodeFormat.CODE_39,
      ]);
      hints.set(DecodeHintType.TRY_HARDER, true);

      const reader = new BrowserMultiFormatReader(hints);
      readerRef.current = reader;

      // Ask for the rear camera by facing mode rather than picking a device by
      // its label. Android phones expose several rear cameras (main, ultra-wide,
      // macro, depth) and a label match such as /back|0/ landed on whichever
      // came first — often a lens that cannot focus on a barcode a few inches
      // away, so the scanner sat on "searching" forever. `ideal` constraints
      // let the browser choose the main rear lens, and fall back to any camera
      // (laptops, iOS edge cases) instead of throwing OverconstrainedError.
      // The 1280×720 request matters too: the default 640×480 stream leaves
      // EAN bars only a couple of pixels wide at arm's length.
      const constraints: MediaStreamConstraints = {
        audio: false,
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
          // Continuous autofocus is not in the TS lib's MediaTrackConstraints
          // yet; Chrome on Android honours it, others ignore it.
          ...({ focusMode: 'continuous' } as Record<string, unknown>),
        },
      };

      setCameraState('scanning');

      controlsRef.current = await reader.decodeFromConstraints(
        constraints,
        videoRef.current,
        (scanResult, err) => {
          if (scanResult && !scannedRef.current) {
            const code = scanResult.getText();
            const prev = candidateRef.current;
            const hits = prev.code === code ? prev.hits + 1 : 1;
            candidateRef.current = { code, hits };
            // Wait for a second frame to agree. A misread is essentially
            // never reproduced identically on the very next frame, while a
            // real barcode decodes the same way every time it is in view.
            if (hits < REQUIRED_AGREEING_FRAMES) return;
            scannedRef.current = true;
            stopScanner();
            lookupBarcodeRef.current(code);
          }
          if (err && !(err instanceof NotFoundException)) {
            // NotFoundException fires on every frame with no barcode — ignore it
            console.warn('[Barcode] Scan error:', err?.message ?? err);
          }
        }
      );
    } catch (err: unknown) {
      const e = err as Error & { name?: string };
      console.error('[Barcode] Camera failed:', e?.name, e?.message);
      readerRef.current = null;

      if (e?.name === 'NotAllowedError' || e?.message?.includes('Permission')) {
        setCameraState('denied');
        setCameraError('Camera permission denied. Please allow camera access and try again.');
      } else if (e?.name === 'NotFoundError' || e?.name === 'DevicesNotFoundError') {
        setCameraState('error');
        setCameraError('No camera found on this device.');
      } else if (e?.name === 'OverconstrainedError') {
        // iOS Safari sometimes rejects environment facingMode — retry with default
        console.warn('[Barcode] OverconstrainedError — retrying without facingMode constraint');
        setCameraState('idle');
        // Small delay then retry; ZXing will pick the default camera
        setTimeout(startScanner, 500);
      } else {
        setCameraState('error');
        setCameraError(e?.message || 'Failed to start camera. Use manual entry below.');
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const lookupBarcode = async (code: string) => {
    const trimmed = code.trim();
    if (!trimmed) return;
    if (remaining === 0) {
      toast.error('No scans left today — try again tomorrow');
      return;
    }
    // Product barcodes are numeric (EAN-8/13, UPC-A/E, sometimes padded Code128).
    // Anything else (e.g. a stray QR/URL scan) can't be a valid product code.
    if (!/^\d{6,14}$/.test(trimmed)) {
      toast.error('That doesn\'t look like a product barcode. Try scanning again or enter the numbers manually.');
      return;
    }
    setSearching(true);
    // Clearing the previous product too — every OTHER field was reset here
    // but `result`/`productName` weren't, so scanning a product that
    // OpenFoodFacts doesn't have left the PREVIOUS product's full nutrition
    // card and "Add to Log" button on screen behind the error toast. Tapping
    // it then logged the old product while the user believed they were
    // logging the new one.
    setResult(null);
    setProductName('');
    setNutriScoreGrade(null);
    setNovaGroup(null);
    setEcoScoreGrade(null);
    setAdditives([]);
    setNutrientLevels(null);
    setLabels([]);
    setServingGrams(100);
    setPackServing(null);
    setNoNutrition(false);
    try {
      if (!user) throw new Error('Not signed in');
      const token = await getIdToken(user);
      const res = await fetch(`/api/nutrition/barcode?code=${encodeURIComponent(trimmed)}`, {
        headers: { Authorization: `Bearer ${token}`, ...localDateHeader() },
      });
      const data = await res.json();
      if (typeof data.remaining === 'number') setRemaining(data.remaining);
      if (!res.ok) throw new Error(data.error || 'Product not found');
      setResult(data.nutrition);
      if (tasteAvailable) consumeAiTaste(user.uid, 'barcode').catch(console.error);
      setProductName(data.name || data.nutrition?.name || 'Product');
      setNutriScoreGrade(data.nutriScoreGrade ?? null);
      setNovaGroup(data.novaGroup ?? null);
      setEcoScoreGrade(data.ecoScoreGrade ?? null);
      setAdditives(data.additives ?? []);
      setNutrientLevels(data.nutrientLevels ?? null);
      setLabels(data.labels ?? []);
      setNoNutrition(!!data.noNutrition);
      if (typeof data.servingGrams === 'number' && data.servingGrams > 0) {
        setPackServing(data.servingGrams);
        setServingGrams(data.servingGrams);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Product not found. Try another barcode or enter manually.');
    } finally {
      setSearching(false);
    }
  };

  // The scanner callbacks are created once and would otherwise keep calling
  // the first render's copy of lookupBarcode: scans-left unknown, taste state
  // stale. They call through this ref, which always holds the current one.
  lookupBarcodeRef.current = lookupBarcode;

  // OpenFoodFacts figures are always per 100g — scale by the serving size
  // the user actually entered before it's shown or logged.
  const servingScale = servingGrams / 100;
  const scaledCalories = result ? Math.round(result.calories * servingScale) : 0;
  const scaledProtein = result ? Math.round(result.protein * servingScale * 10) / 10 : 0;
  const scaledCarbs = result ? Math.round(result.carbs * servingScale * 10) / 10 : 0;
  const scaledFat = result ? Math.round(result.fat * servingScale * 10) / 10 : 0;

  const addToLog = async () => {
    if (!result || !user) return;
    setSaving(true);
    try {
      await logMealAction(user.uid, {
        name: productName || result.name,
        calories: scaledCalories,
        protein: scaledProtein,
        carbs: scaledCarbs,
        fat: scaledFat,
        mealType,
      });
      toast.success('Added to log!');
      router.replace('/nutrition');
    } catch (err: unknown) {
      const e = err as Error & { code?: string };
      const display = e?.code ? `${e.code}: ${e.message}` : (e?.message || 'Save failed');
      toast.error(display, { duration: 8000 });
      setSaving(false);
    }
  };

  return (
    <PaywallGate feature="barcode">
    <div>
      <div className="sticky top-0 z-30 bg-background/80 backdrop-blur-xl border-b border-white/8">
        <div className="flex items-center gap-3 px-4 py-3">
          <button
            onClick={() => { stopScanner(); router.back(); }}
            className="p-2 rounded-xl text-text-secondary hover:text-white hover:bg-white/5"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <ScreenTitle>Barcode Scanner</ScreenTitle>
        </div>
      </div>

      <div className="px-4 py-6 space-y-5 max-w-lg md:max-w-2xl lg:max-w-4xl mx-auto">
        {remaining !== null && (
          <p className={`text-xs font-semibold text-center ${remaining === 0 ? 'text-red-400' : 'text-text-tertiary'}`}>
            {remaining === 0 ? 'No scans left today — try again tomorrow' : `${remaining} scan${remaining === 1 ? '' : 's'} left today`}
          </p>
        )}
        {/* Camera Viewfinder */}
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}>
          <div className="wf-dark relative aspect-square bg-black rounded-2xl overflow-hidden">

            {/* VIDEO — always in DOM when scanning so ZXing can attach to it */}
            {/* autoPlay is required in React; playsInline prevents fullscreen on iOS */}
            <video
              ref={videoRef}
              className={`w-full h-full object-cover ${
                cameraState === 'scanning' ? 'block' : 'hidden'
              }`}
              autoPlay
              playsInline
              muted
            />

            {/* Scanning overlay */}
            {cameraState === 'scanning' && (
              <>
                {/* Dark vignette outside scan zone */}
                <div className="absolute inset-0 pointer-events-none"
                  style={{ background: 'radial-gradient(ellipse 55% 30% at 50% 50%, transparent 80%, rgba(0,0,0,0.55) 100%)' }}
                />
                {/* Corner frame */}
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <div className="relative w-2/3 aspect-[3/2]">
                    <div className="absolute top-0 left-0 w-7 h-7 border-t-[3px] border-l-[3px] border-accent rounded-tl-lg" />
                    <div className="absolute top-0 right-0 w-7 h-7 border-t-[3px] border-r-[3px] border-accent rounded-tr-lg" />
                    <div className="absolute bottom-0 left-0 w-7 h-7 border-b-[3px] border-l-[3px] border-accent rounded-bl-lg" />
                    <div className="absolute bottom-0 right-0 w-7 h-7 border-b-[3px] border-r-[3px] border-accent rounded-br-lg" />
                    {/* Scan line */}
                    <motion.div
                      animate={{ top: ['10%', '80%', '10%'] }}
                      transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
                      className="absolute inset-x-0 h-0.5 bg-accent/80"
                      style={{ position: 'absolute' }}
                    />
                  </div>
                </div>
                {/* Label */}
                <p className="absolute bottom-4 inset-x-0 text-center text-xs text-white/70">
                  Align barcode within the frame
                </p>
                {/* Stop button */}
                <button
                  onClick={stopScanner}
                  className="absolute top-3 right-3 px-3 py-1.5 bg-black/60 backdrop-blur rounded-lg text-xs text-white flex items-center gap-1.5"
                >
                  <ZapOff className="w-3.5 h-3.5" /> Stop
                </button>
              </>
            )}

            {/* Initializing state */}
            {cameraState === 'initializing' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black">
                <div className="w-8 h-8 border-2 border-accent border-t-transparent rounded-full animate-spin" />
                <p className="text-xs text-white/70">{cameraError || 'Starting camera…'}</p>
              </div>
            )}

            {/* Idle / start state */}
            {cameraState === 'idle' && (
              <div className="w-full h-full flex flex-col items-center justify-center gap-4">
                <div className="p-5 bg-accent-muted rounded-full">
                  <Scan className="w-10 h-10 text-accent" />
                </div>
                <button
                  onClick={startScanner}
                  className="px-4 py-2 bg-accent text-black rounded-xl text-sm font-bold"
                >
                  Start Camera
                </button>
              </div>
            )}

            {/* Permission denied */}
            {cameraState === 'denied' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 bg-black text-center">
                <Smartphone className="w-10 h-10 text-text-tertiary" />
                <p className="text-white text-sm font-medium">Camera Permission Denied</p>
                <p className="text-text-secondary text-xs">{cameraError}</p>
                <p className="text-text-tertiary text-xs">Use manual barcode entry below.</p>
              </div>
            )}

            {/* Generic error */}
            {cameraState === 'error' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 bg-black text-center">
                <AlertCircle className="w-10 h-10 text-danger" />
                <p className="text-white text-sm font-medium">Camera Error</p>
                <p className="text-text-secondary text-xs">{cameraError}</p>
                <button
                  onClick={() => { setCameraState('idle'); setCameraError(''); }}
                  className="flex items-center gap-1.5 px-3 py-2 bg-surface-elevated text-white rounded-xl text-xs mt-1"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Try Again
                </button>
              </div>
            )}
          </div>
        </motion.div>

        {/* Searching indicator */}
        {searching && (
          <div className="flex items-center justify-center gap-2 py-2">
            <div className="w-4 h-4 border-2 border-accent border-t-transparent rounded-full animate-spin" />
            <p className="text-sm text-text-secondary">Looking up product…</p>
          </div>
        )}

        {/* Manual Entry */}
        <Card className="p-4">
          <p className="text-xs text-text-secondary mb-2">Or enter barcode manually:</p>
          <div className="flex gap-2">
            <input
              type="text"
              inputMode="numeric"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="e.g. 5000112546415"
              className="flex-1 bg-surface-elevated border border-white/10 rounded-xl px-3 py-2.5 text-sm text-white placeholder:text-text-tertiary focus:outline-none focus:ring-2 focus:ring-accent/40"
              onKeyDown={(e) => e.key === 'Enter' && lookupBarcode(manualCode)}
            />
            <Button loading={searching} disabled={remaining === 0} onClick={() => lookupBarcode(manualCode)} size="sm">
              Search
            </Button>
          </div>
        </Card>

        {/* Result */}
        <AnimatePresence>
          {result && (
            <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
              <Card className="p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-black text-white">{productName || result.name}</h3>
                    <p className="text-2xl font-black text-accent mt-1">{scaledCalories} kcal</p>
                    <p className="text-xs text-text-secondary mt-0.5">for {servingGrams}g ({result.calories} kcal per 100g)</p>
                  </div>
                  {/* The panel behind this button holds six things: Nutri-Score,
                      NOVA, Eco-Score, nutrient levels, additives and labels.
                      The button used to appear only for the first two, so a
                      product carrying additives but no score — common, since
                      OpenFoodFacts is crowd-filled and scores are computed only
                      when enough is known — had no way in at all. Anything the
                      panel can show now opens it. */}
                  {hasProductDetail && (
                    <button
                      onClick={() => setShowScoreDetail(true)}
                      aria-label="Product details, including additives"
                      className="flex flex-col items-end gap-1.5 flex-shrink-0"
                    >
                      {nutriScoreGrade && <NutriScoreBadge grade={nutriScoreGrade} />}
                      {novaGroup && <NovaBadge group={novaGroup} />}
                      {nutriScoreGrade || novaGroup ? (
                        <span className="text-[9px] text-accent underline">Tap for details</span>
                      ) : (
                        // With no badge above it, a lone line of small text does
                        // not read as something you can press.
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent bg-accent/10 border border-accent/25 rounded-lg px-2.5 py-1.5">
                          <Info className="w-3.5 h-3.5" />
                          {additives.length > 0 ? `${additives.length} additive${additives.length === 1 ? '' : 's'}` : 'Details'}
                        </span>
                      )}
                    </button>
                  )}
                </div>

                {/* Serving size — OpenFoodFacts only ever gives per-100g
                    figures; without this, logging a whole package always
                    recorded exactly 100g's worth regardless of how much was
                    actually eaten. */}
                {noNutrition && (
                  <div className="flex items-start gap-2 rounded-xl border border-yellow-400/30 bg-yellow-400/10 px-3 py-2.5">
                    <AlertCircle className="w-4 h-4 text-yellow-400 flex-shrink-0 mt-0.5" />
                    <p className="text-xs text-text-secondary">This product is in the database but its nutrition values have not been filled in. Take a photo of it with the AI Food Analyzer, or add it by hand.</p>
                  </div>
                )}
                <div>
                  <p className="text-xs text-text-secondary mb-1.5">Amount eaten</p>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      inputMode="decimal"
                      min={1}
                      value={servingGrams}
                      onChange={(e) => setServingGrams(Math.max(0, Number(e.target.value) || 0))}
                      className="w-24 bg-surface-elevated border border-white/10 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-accent/40"
                    />
                    <span className="text-sm text-text-secondary">grams</span>
                    <div className="flex gap-1.5 ml-auto">
                      {[...new Set([...(packServing ? [packServing] : []), 100, 200, 300])].slice(0, 4).map((g) => (
                        <button
                          key={g}
                          onClick={() => setServingGrams(g)}
                          className={`px-2.5 py-1.5 text-xs rounded-lg font-medium transition-colors ${
                            servingGrams === g ? 'bg-accent text-black' : 'bg-surface-elevated text-text-secondary'
                          }`}
                        >
                          {g === packServing ? `1 serving (${g}g)` : `${g}g`}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  {[
                    { icon: Beef, label: 'Protein', value: scaledProtein, color: 'text-red-400', bg: 'bg-red-400/10' },
                    { icon: Wheat, label: 'Carbs', value: scaledCarbs, color: 'text-yellow-400', bg: 'bg-yellow-400/10' },
                    { icon: Flame, label: 'Fat', value: scaledFat, color: 'text-orange-400', bg: 'bg-orange-400/10' },
                  ].map(({ icon: Icon, label, value, color, bg }) => (
                    <div key={label} className={`p-3 ${bg} rounded-xl text-center`}>
                      <Icon className={`w-4 h-4 ${color} mx-auto mb-1`} />
                      <p className="text-sm font-bold text-white">{value}g</p>
                      <p className="text-[10px] text-text-secondary">{label}</p>
                    </div>
                  ))}
                </div>

                <MealTypePicker value={mealType} onChange={setMealType} />

                <Button fullWidth size="lg" loading={saving} disabled={servingGrams <= 0 || noNutrition} onClick={addToLog}>
                  Add to Log
                </Button>
              </Card>
            </motion.div>
          )}
        </AnimatePresence>

        <Card glass className="p-4 flex items-start gap-3">
          <AlertCircle className="w-4 h-4 text-accent flex-shrink-0 mt-0.5" />
          <p className="text-xs text-text-secondary">
            Powered by OpenFoodFacts (3M+ products). Scans EAN-13, EAN-8, UPC-A, UPC-E, Code128 product barcodes. Values are per 100g.
            Additives, Nutri-Score, NOVA processing grade, Eco-Score and nutrient levels each appear when
            OpenFoodFacts holds them for that product. It is filled in by volunteers, so a less common item
            may carry none of them.
          </p>
        </Card>
      </div>

      <Modal open={showScoreDetail} onClose={() => setShowScoreDetail(false)} title={productName || 'Health Score'}>
        <div className="space-y-4">
          {nutriScoreGrade && (
            <div className="flex items-center gap-3 p-3 bg-surface-elevated rounded-xl">
              <div className={`w-12 h-12 rounded-xl flex items-center justify-center text-xl font-black flex-shrink-0 ${NUTRISCORE_COLORS[nutriScoreGrade] ?? 'bg-surface text-white'}`}>
                {nutriScoreGrade.toUpperCase()}
              </div>
              <div>
                <p className="text-sm font-bold text-white">Nutri-Score {nutriScoreGrade.toUpperCase()}</p>
                <p className="text-xs text-text-secondary">
                  Overall nutritional quality, based on calories, sugar, saturated fat, salt vs. fiber and protein.
                </p>
              </div>
            </div>
          )}

          {novaGroup && NOVA_LABELS[novaGroup] && (
            <div className="flex items-center gap-3 p-3 bg-surface-elevated rounded-xl">
              <div className={`w-12 h-12 rounded-xl bg-surface flex items-center justify-center text-xl font-black flex-shrink-0 ${NOVA_LABELS[novaGroup].color}`}>
                {novaGroup}
              </div>
              <div>
                <p className="text-sm font-bold text-white">NOVA {novaGroup} — {NOVA_LABELS[novaGroup].label}</p>
                <p className="text-xs text-text-secondary">{NOVA_DESCRIPTIONS[novaGroup]}</p>
              </div>
            </div>
          )}

          {ecoScoreGrade && (
            <div className="flex items-center gap-3 p-3 bg-surface-elevated rounded-xl">
              <div className={`w-12 h-12 rounded-xl flex items-center justify-center text-xl font-black flex-shrink-0 ${NUTRISCORE_COLORS[ecoScoreGrade] ?? 'bg-surface text-white'}`}>
                {ecoScoreGrade.toUpperCase()}
              </div>
              <div>
                <p className="text-sm font-bold text-white">Eco-Score {ecoScoreGrade.toUpperCase()}</p>
                <p className="text-xs text-text-secondary">Estimated environmental impact of this product.</p>
              </div>
            </div>
          )}

          {nutrientLevels && Object.keys(nutrientLevels).length > 0 && (
            <div>
              <p className="text-xs font-medium text-text-secondary mb-2">Nutrient Levels (per 100g)</p>
              <div className="grid grid-cols-2 gap-2">
                {(Object.entries(nutrientLevels) as [keyof NutrientLevels, string][]).map(([key, level]) => (
                  <div key={key} className="p-2.5 bg-surface-elevated rounded-lg flex items-center justify-between">
                    <span className="text-xs text-text-secondary capitalize">{key.replace('-', ' ')}</span>
                    <span className={`text-xs font-bold ${
                      level === 'low' ? 'text-green-400' : level === 'moderate' ? 'text-yellow-400' : 'text-red-400'
                    }`}>
                      {level}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {additives.length > 0 && (
            <div>
              <p className="text-xs font-medium text-text-secondary mb-2">Additives ({additives.length})</p>
              <div className="flex flex-wrap gap-1.5">
                {additives.map((a) => (
                  <span key={a} className="text-[10px] px-2 py-1 bg-surface-elevated rounded-md text-text-secondary">{a}</span>
                ))}
              </div>
            </div>
          )}

          {labels.length > 0 && (
            <div>
              <p className="text-xs font-medium text-text-secondary mb-2">Labels</p>
              <div className="flex flex-wrap gap-1.5">
                {labels.map((l) => (
                  <span key={l} className="text-[10px] px-2 py-1 bg-accent/10 border border-accent/20 rounded-md text-accent">{l}</span>
                ))}
              </div>
            </div>
          )}

          <p className="text-[10px] text-text-tertiary pt-2 border-t border-white/8">
            Data from OpenFoodFacts, a free open database. Scores reflect the product as sold, not how you prepare or portion it.
          </p>
        </div>
      </Modal>
    </div>
    </PaywallGate>
  );
}

const NUTRISCORE_COLORS: Record<string, string> = {
  a: 'bg-green-500 text-black',
  b: 'bg-lime-400 text-black',
  c: 'bg-yellow-400 text-black',
  d: 'bg-orange-500 text-black',
  e: 'bg-red-500 text-white',
};

function NutriScoreBadge({ grade }: { grade: string }) {
  return (
    <div className="flex items-center gap-1.5">
      <div className={`w-7 h-7 rounded-lg flex items-center justify-center text-sm font-black ${NUTRISCORE_COLORS[grade] ?? 'bg-surface-elevated text-white'}`}>
        {grade.toUpperCase()}
      </div>
      <span className="text-[10px] text-text-tertiary">Nutri-Score</span>
    </div>
  );
}

const NOVA_LABELS: Record<number, { label: string; color: string }> = {
  1: { label: 'Unprocessed', color: 'text-green-400' },
  2: { label: 'Processed culinary', color: 'text-lime-400' },
  3: { label: 'Processed', color: 'text-orange-400' },
  4: { label: 'Ultra-processed', color: 'text-red-400' },
};

const NOVA_DESCRIPTIONS: Record<number, string> = {
  1: 'Unprocessed or minimally processed foods — no or minimal alteration from their natural state.',
  2: 'Processed culinary ingredients — oils, butter, sugar, salt, used to prepare food at home.',
  3: 'Processed foods — canned, bottled, or baked with added salt, sugar, or oil.',
  4: 'Ultra-processed foods — industrial formulations with additives rarely used in home cooking.',
};

function NovaBadge({ group }: { group: number }) {
  const info = NOVA_LABELS[group];
  if (!info) return null;
  return (
    <div className="flex items-center gap-1.5">
      <div className={`w-7 h-7 rounded-lg bg-surface-elevated flex items-center justify-center text-sm font-black ${info.color}`}>
        {group}
      </div>
      <span className="text-[10px] text-text-tertiary">{info.label}</span>
    </div>
  );
}
