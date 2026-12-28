'use client';
export const dynamic = 'force-dynamic';

import { useState, useRef, useCallback, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowLeft, Camera, Upload, Flame, Beef, Wheat, AlertCircle, AlertTriangle, ScanBarcode } from 'lucide-react';
import { ScreenTitle } from '@/components/ui/ScreenTitle';
import toast from 'react-hot-toast';
import { getIdToken } from 'firebase/auth';
import { useAuth } from '@/contexts/AuthContext';
import { getTodayMeals, getUserGoals } from '@/lib/firestore';
import { logMealAction, consumeAiTaste } from '@/lib/actions';
import { useFeatureAccess } from '@/lib/useFeatureAccess';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { PaywallGate } from '@/components/ui/PaywallGate';
import { localDateHeader } from '@/lib/utils';
import type { NutritionAnalysis, UserGoals, Meal } from '@/types';

import { defaultMealTypeForNow, type MealType } from '@/lib/mealTypes';
import { MealTypePicker } from '@/components/nutrition/MealTypePicker';
import { AiDisclaimer } from '@/components/ui/AiDisclaimer';

const DEFAULT_GOALS: UserGoals = { calories: 2200, protein: 160, carbs: 250, fat: 70, water: 3000 };

/**
 * Downscales a data-URL image to at most maxDimension on its longest side and
 * re-encodes as JPEG. Camera photos can be 3-10MB — base64-encoded, that
 * comfortably exceeds Vercel's ~4.5MB serverless request body limit and gets
 * rejected as "entity too large" before it ever reaches our API route.
 * OpenAI's vision "low detail" mode only uses ~512px of the image anyway, so
 * this loses no real analysis quality.
 */
/**
 * Fast path: let the browser's image decoder downscale while it decodes.
 * `resizeImage` below reads the whole data URL into an <img>, which on an
 * Android phone means decoding a 12–50 MP JPEG at full size into memory before
 * a single pixel is drawn — the multi-second pause between the shutter and the
 * preview. `createImageBitmap` with a target size decodes straight to the small
 * bitmap and honours EXIF orientation, so it is both quicker and upright.
 * Returns null wherever it is unsupported so the caller can fall back.
 */
async function resizeFile(file: File, maxDimension: number, quality: number): Promise<string | null> {
  if (typeof createImageBitmap !== 'function') return null;
  try {
    // One decode only. The earlier version decoded the full photo first to
    // read its size, which on a 50 MP phone camera was the multi-second pause
    // this function exists to remove. Giving only resizeWidth keeps the aspect
    // ratio and lets the decoder downscale while decoding; a portrait photo
    // ends up 1024 wide and a little taller, which is fine for analysis.
    const bitmap = await createImageBitmap(file, {
      resizeWidth: maxDimension,
      resizeQuality: 'medium',
      imageOrientation: 'from-image',
    });
    // WebKit ignores the resize options and hands back the full-size bitmap;
    // a canvas that large can exceed iOS limits and toDataURL returns the
    // useless 'data:,'. Any sign of that and the <img> path below takes over.
    if (bitmap.width > maxDimension * 1.01) { bitmap.close(); return null; }
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) { bitmap.close(); return null; }
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    const out = canvas.toDataURL('image/jpeg', quality);
    return out.startsWith('data:image/jpeg') && out.length > 100 ? out : null;
  } catch {
    return null;
  }
}

function resizeImage(dataUrl: string, maxDimension: number, quality: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    img.onload = () => {
      let { width, height } = img;
      if (width > maxDimension || height > maxDimension) {
        if (width > height) {
          height = Math.round((height * maxDimension) / width);
          width = maxDimension;
        } else {
          width = Math.round((width * maxDimension) / height);
          height = maxDimension;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) { reject(new Error('Canvas not supported')); return; }
      ctx.drawImage(img, 0, 0, width, height);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => reject(new Error('Failed to load image'));
    img.src = dataUrl;
  });
}

export default function AnalyzeFoodPage() {
  return (
    <Suspense fallback={null}>
      <AnalyzeFoodPageInner />
    </Suspense>
  );
}

function AnalyzeFoodPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const { tasteAvailable } = useFeatureAccess('nutrition-ai');
  const fileRef = useRef<HTMLInputElement>(null);
  const galleryFileRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [result, setResult] = useState<NutritionAnalysis | null>(null);
  const [took, setTook] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  // Fall back to the time of day rather than a hardcoded 'lunch' — food
  // photographed at 8pm is not lunch.
  const initialMealType = (searchParams.get('mealType') as MealType | null) ?? defaultMealTypeForNow();
  const [mealType, setMealType] = useState<MealType>(initialMealType);
  const [todayCalories, setTodayCalories] = useState(0);
  const [goals, setGoals] = useState<UserGoals>(DEFAULT_GOALS);
  const [remaining, setRemaining] = useState<number | null>(null);
  // The model estimates calories/macros for the whole portion shown in the
  // photo, with no way to correct it when the guess is off (e.g. "I only
  // ate half of what's on the plate," or the AI mis-estimated a larger
  // portion than what's actually there). This scales its raw estimate
  // before it's shown or logged.
  const [portionPct, setPortionPct] = useState(100);

  useEffect(() => {
    if (!user) return;
    Promise.all([getTodayMeals(user.uid), getUserGoals(user.uid)]).then(([meals, g]) => {
      const total = (meals as Meal[]).reduce((s, m) => s + m.calories, 0);
      setTodayCalories(total);
      setGoals(g);
    });
    getIdToken(user)
      .then((token) => fetch('/api/ai/analyze-food', { headers: { Authorization: `Bearer ${token}`, ...localDateHeader() } }))
      .then((res) => res.json())
      .then((data: { remaining?: number }) => { if (typeof data.remaining === 'number') setRemaining(data.remaining); })
      .catch(() => {});
  }, [user]);

  // Defined before handleFile (and wrapped in useCallback with real deps)
  // on purpose — handleFile's own useCallback closes over this function,
  // and an empty dependency array previously froze that closure at
  // first-render, back when `user` (from useAuth(), which resolves
  // asynchronously) was still null. Every photo picked afterward — on a
  // hard refresh or direct navigation to this page — called that frozen
  // closure's copy of analyzeImage, which still saw user=null and just
  // showed "Not signed in" forever, never actually analyzing anything.
  const analyzeImage = useCallback(async (base64Image: string, prepMs = 0) => {
    if (!user) { toast.error('Not signed in'); return; }
    setAnalyzing(true);
    setResult(null);
    setTook(null);
    const started = performance.now();
    try {
      const token = await getIdToken(user);
      // The server gives up after about 65 seconds at worst. If no answer has
      // come back by 75, stop waiting and say so, rather than spin forever.
      const res = await fetch('/api/ai/analyze-food', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'x-wf-prep-ms': String(Math.round(prepMs)), ...localDateHeader() },
        body: JSON.stringify({ base64Image }),
        signal: AbortSignal.timeout(75_000),
      });
      const text = await res.text();
      const data = text ? JSON.parse(text) : {};
      if (typeof data.remaining === 'number') setRemaining(data.remaining);
      if (!res.ok) throw new Error(data.error || text || `HTTP ${res.status}`);
      setResult(data);
      // From choosing the photo to having the answer, for the line under the result.
      setTook((prepMs + performance.now() - started) / 1000);
      console.info('[food scan]', { prepMs: Math.round(prepMs), requestMs: Math.round(performance.now() - started), server: res.headers.get('Server-Timing') });
      setPortionPct(100);
      if (tasteAvailable) consumeAiTaste(user.uid, 'nutrition-ai').catch(console.error);
    } catch (err: unknown) {
      const timedOut = (err as Error)?.name === 'TimeoutError' || (err as Error)?.name === 'AbortError';
      const msg = timedOut ? 'That took too long. Your scan was not used. Please try again.' : (err as Error)?.message || String(err);
      toast.error(msg, { duration: 8000 });
    } finally {
      setAnalyzing(false);
    }
  }, [user, tasteAvailable]);

  const handleFile = useCallback(async (file: File) => {
    // Show something the instant the camera hands the photo back; the resize
    // and upload follow. The gap used to be a blank box.
    setPreparing(true);
    const t0 = performance.now();
    const fast = await resizeFile(file, 1024, 0.75);
    if (fast) {
      setPreview(fast);
      setPreparing(false);
      analyzeImage(fast.split(',')[1], performance.now() - t0);
      return;
    }
    const reader = new FileReader();
    reader.onload = async (e) => {
      const original = e.target?.result as string;
      try {
        const resized = await resizeImage(original, 1024, 0.75);
        setPreview(resized);
        analyzeImage(resized.split(',')[1], performance.now() - t0);
      } catch {
        // Fallback to the original if resizing fails for any reason
        setPreview(original);
        analyzeImage(original.split(',')[1], performance.now() - t0);
      } finally {
        setPreparing(false);
      }
    };
    reader.readAsDataURL(file);
  }, [analyzeImage]);

  const portionScale = portionPct / 100;
  const scaledResult = result ? {
    ...result,
    calories: Math.round(result.calories * portionScale),
    protein: Math.round(result.protein * portionScale * 10) / 10,
    carbs: Math.round(result.carbs * portionScale * 10) / 10,
    fat: Math.round(result.fat * portionScale * 10) / 10,
  } : null;

  const addToLog = async () => {
    if (!scaledResult || !user) return;
    const projectedCalories = todayCalories + scaledResult.calories;
    if (projectedCalories > goals.calories) {
      const over = projectedCalories - goals.calories;
      const ok = window.confirm(
        `This meal will put you ${over} kcal over your daily goal of ${goals.calories} kcal.\n\nTotal would be ${projectedCalories} kcal. Add anyway?`
      );
      if (!ok) return;
    }
    setSaving(true);
    try {
      await logMealAction(user.uid, { ...scaledResult, mealType });
      toast.success(`${scaledResult.name} added to ${mealType}`);
      router.back();
    } catch (err: unknown) {
      const e = err as Error & { code?: string };
      const display = e?.code ? `${e.code}: ${e.message}` : (e?.message || String(err));
      toast.error(`Failed to save meal: ${display}`, { duration: 8000 });
      setSaving(false);
    }
  };

  const caloriesAfter = scaledResult ? todayCalories + scaledResult.calories : todayCalories;
  const willExceed = scaledResult && caloriesAfter > goals.calories;

  return (
    <PaywallGate feature="nutrition-ai">
    <div>
      <div className="sticky top-0 z-30 bg-background/80 backdrop-blur-xl border-b border-white/8">
        <div className="flex items-center gap-3 px-4 py-3">
          <button onClick={() => router.back()} className="p-2 rounded-xl text-text-secondary hover:text-white hover:bg-white/5">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <ScreenTitle>AI Food Analyzer</ScreenTitle>
        </div>
      </div>

      <div className="px-4 py-6 space-y-5 max-w-lg md:max-w-2xl lg:max-w-4xl mx-auto">
        {remaining !== null && (
          <p className={`text-xs font-semibold text-center ${remaining === 0 ? 'text-red-400' : 'text-text-tertiary'}`}>
            {remaining === 0 ? 'No scans left today — try again tomorrow' : `${remaining} scan${remaining === 1 ? '' : 's'} left today`}
          </p>
        )}
        {/* Upload Area */}
        <div className="wf-rise">
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleFile(file);
              e.target.value = ''; // allow re-selecting the same file/retaking the same shot
            }}
          />
          <input
            ref={galleryFileRef}
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleFile(file);
              e.target.value = '';
            }}
          />

          {preparing && !preview ? (
            <div className="w-full aspect-square rounded-2xl bg-surface-elevated flex items-center justify-center">
              <div className="text-center">
                <div className="w-10 h-10 border-2 border-accent border-t-transparent rounded-full animate-spin mx-auto mb-2" />
                <p className="text-sm text-white font-medium">Preparing photo…</p>
              </div>
            </div>
          ) : preview ? (
            <div className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={preview} alt="Food" className="w-full aspect-square object-cover rounded-2xl" />
              {analyzing && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/60 rounded-2xl">
                  <div className="text-center">
                    <div className="w-10 h-10 border-2 border-accent border-t-transparent rounded-full animate-spin mx-auto mb-2" />
                    <p className="text-sm text-white font-medium">Analyzing...</p>
                    <p className="text-xs text-text-secondary mt-1">AI is reading your food</p>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <button
              onClick={() => fileRef.current?.click()}
              disabled={remaining === 0}
              className="w-full aspect-square border-2 border-dashed border-white/20 rounded-2xl flex flex-col items-center justify-center gap-4 hover:border-accent/50 transition-colors group disabled:opacity-40 disabled:pointer-events-none"
            >
              <div className="p-5 rounded-full bg-accent-muted group-hover:bg-accent/20 transition-colors">
                <Camera className="w-10 h-10 text-accent" />
              </div>
              <div className="text-center">
                <p className="text-white font-medium">Take a photo or upload</p>
                <p className="text-text-secondary text-sm mt-1">AI will identify the food and macros</p>
              </div>
            </button>
          )}
        </div>

        {/* Action Buttons */}
        <div className="grid grid-cols-2 gap-3">
          <Button variant="secondary" disabled={remaining === 0} onClick={() => fileRef.current?.click()}>
            <Camera className="w-4 h-4" /> Camera
          </Button>
          <Button variant="secondary" disabled={remaining === 0} onClick={() => galleryFileRef.current?.click()}>
            <Upload className="w-4 h-4" /> Upload
          </Button>
        </div>

        {/* Result Card */}
        <AnimatePresence>
          {result && scaledResult && (
            <div className="wf-rise">
              <Card className="p-5 space-y-4">
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="text-lg font-black text-white">{scaledResult.name}</h3>
                    {took !== null && <p data-testid="scan-time" className="text-[11px] text-text-tertiary">Analysed in {took.toFixed(1)} s</p>}
                    <p className="text-2xl font-black text-accent mt-1">
                      {scaledResult.calories} kcal
                      {/* A vision model guessing portion and ingredients from one
                          photo is an estimate, and was presented with the same
                          visual weight as a barcode lookup. Say so, next to the
                          number it qualifies, and point at the portion slider —
                          the correction the user actually has. */}
                      <span className="ml-2 align-middle text-[10px] font-semibold uppercase tracking-wider text-text-tertiary border border-white/10 rounded px-1.5 py-0.5">AI estimate</span>
                    </p>
                    {result.portion && (
                      <p className="text-xs text-white/80 mt-1">
                        For: <span className="font-semibold">{result.portion}</span>
                        {portionPct !== 100 && <span className="text-text-secondary"> × {portionPct}%</span>}
                      </p>
                    )}
                    <p className="text-xs text-text-secondary mt-0.5">
                      Today: {todayCalories} → {caloriesAfter} / {goals.calories} kcal
                    </p>
                  </div>
                  <div className={`p-2 rounded-xl ${willExceed ? 'bg-red-400/10' : 'bg-green-400/10'}`}>
                    <span className="text-xl">{willExceed ? '⚠️' : '✅'}</span>
                  </div>
                </div>

                {/* Portion adjuster — the AI estimates the whole photographed
                    portion with no way to correct it (e.g. only half the
                    plate was actually eaten). 100% = AI's raw estimate. */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <p className="text-xs text-text-secondary">Portion actually eaten</p>
                    <span className="text-xs font-bold text-white">{portionPct}%</span>
                  </div>
                  <div className="flex gap-1.5">
                    {[50, 75, 100, 150, 200].map((pct) => (
                      <button
                        key={pct}
                        onClick={() => setPortionPct(pct)}
                        className={`flex-1 py-1.5 text-xs rounded-lg font-medium transition-colors ${
                          portionPct === pct ? 'bg-accent text-black' : 'bg-surface-elevated text-text-secondary'
                        }`}
                      >
                        {pct}%
                      </button>
                    ))}
                  </div>
                </div>

                {result.packaged && (
                  <button
                    type="button"
                    onClick={() => router.push('/nutrition/barcode')}
                    className="w-full flex items-center gap-2 bg-accent-muted rounded-xl p-3 text-left"
                  >
                    <ScanBarcode className="w-4 h-4 text-accent flex-shrink-0" />
                    <p className="text-xs text-text-secondary">
                      Packaged product? <span className="text-accent font-semibold">Scan the barcode</span> for the label&apos;s exact values.
                    </p>
                  </button>
                )}

                {willExceed && (
                  <div className="flex items-center gap-2 bg-red-400/10 rounded-xl p-3">
                    <AlertTriangle className="w-4 h-4 text-red-400 flex-shrink-0" />
                    <p className="text-xs text-red-400">
                      Adding this meal will exceed your daily calorie goal by {caloriesAfter - goals.calories} kcal.
                    </p>
                  </div>
                )}

                <div className="grid grid-cols-3 gap-3">
                  {[
                    { icon: Beef, label: 'Protein', value: scaledResult.protein, unit: 'g', color: 'text-red-400', bg: 'bg-red-400/10' },
                    { icon: Wheat, label: 'Carbs', value: scaledResult.carbs, unit: 'g', color: 'text-yellow-400', bg: 'bg-yellow-400/10' },
                    { icon: Flame, label: 'Fat', value: scaledResult.fat, unit: 'g', color: 'text-orange-400', bg: 'bg-orange-400/10' },
                  ].map(({ icon: Icon, label, value, unit, color, bg }) => (
                    <div key={label} className={`p-3 ${bg} rounded-xl text-center`}>
                      <Icon className={`w-4 h-4 ${color} mx-auto mb-1`} />
                      <p className="text-sm font-bold text-white">{value}{unit}</p>
                      <p className="text-[10px] text-text-secondary">{label}</p>
                    </div>
                  ))}
                </div>

                <MealTypePicker value={mealType} onChange={setMealType} />

                <Button fullWidth size="lg" loading={saving} onClick={addToLog}>
                  Add to {mealType.charAt(0).toUpperCase() + mealType.slice(1)}
                </Button>
                <AiDisclaimer />
              </Card>
            </div>
          )}
        </AnimatePresence>

        {/* Info */}
        {!preview && (
          <Card glass className="p-4 flex items-start gap-3">
            <AlertCircle className="w-4 h-4 text-accent flex-shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-medium text-white">Powered by Warfare Fitness</p>
              <p className="text-xs text-text-secondary mt-1">
                Take a clear photo of your meal for the most accurate nutritional analysis.
                Works best with whole plates and distinct food items.
              </p>
            </div>
          </Card>
        )}
      </div>
    </div>
    </PaywallGate>
  );
}
