'use client';
export const dynamic = 'force-dynamic';

import { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Plus, Camera, Barcode, Flame, Beef, Wheat, Droplets, Trash2, Settings, X, Check, ChevronLeft, ChevronRight, Sparkles, Pencil, Zap } from 'lucide-react';
import Link from 'next/link';
import { useAuth } from '@/contexts/AuthContext';
import { getTodayMeals, getTodayWaterLogs, deleteWaterLog, deleteMeal, updateUserGoals, getMealsForDate } from '@/lib/firestore';
import { HealthSources } from '@/components/nutrition/HealthSources';
import { logWaterAction, logMealAction } from '@/lib/actions';
import toast from 'react-hot-toast';
import { AdaptiveCaloriesCard } from '@/components/nutrition/AdaptiveCaloriesCard';
import { Header } from '@/components/layout/Header';
import { Card } from '@/components/ui/Card';
import { Ring } from '@/components/dashboard/Ring';
import { Medallion } from '@/components/dashboard/Medallion';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { Skeleton } from '@/components/ui/Skeleton';
import { Modal } from '@/components/ui/Modal';
import { AiDisclaimer } from '@/components/ui/AiDisclaimer';
import { TechField, TechBackdrop, techInputClass } from '@/components/ui/TechField';
import type { Meal, UserGoals } from '@/types';

const MEAL_TYPES = ['breakfast', 'lunch', 'dinner', 'snack'] as const;
const DEFAULT_GOALS: UserGoals = { calories: 2200, protein: 160, carbs: 250, fat: 70, water: 3000 };

interface WaterLog { id: string; amountMl: number; loggedAt: unknown }

function formatDate(d: Date): string {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const yesterday = new Date(today); yesterday.setDate(yesterday.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function NutritionPageInner() {
  const { user, profile, loading: authLoading } = useAuth();
  const [showPlanModal, setShowPlanModal] = useState(false);
  const [meals, setMeals] = useState<Meal[]>([]);
  const [waterLogs, setWaterLogs] = useState<WaterLog[]>([]);
  // Seeded from the profile AuthContext already holds — it keeps a live
  // onSnapshot on users/{uid}, so the goals are in memory before this screen
  // mounts. Reading the same document again over the network just to learn
  // what we already know delayed the targets behind a round trip, and did it
  // again on every date change.
  const [goals, setGoals] = useState<UserGoals>(profile?.goals ?? DEFAULT_GOALS);
  const [loading, setLoading] = useState(true);
  const [showGoalsModal, setShowGoalsModal] = useState(false);
  const [editGoals, setEditGoals] = useState<UserGoals>(DEFAULT_GOALS);
  const [savingGoals, setSavingGoals] = useState(false);
  const [customWaterMl, setCustomWaterMl] = useState('');
  const [showWaterHistory, setShowWaterHistory] = useState(false);
  const [selectedDate, setSelectedDate] = useState<Date>(() => {
    const d = new Date(); d.setHours(0, 0, 0, 0); return d;
  });
  const [manualEntry, setManualEntry] = useState<{ editingId: string | null; mealType: Meal['mealType']; name: string; calories: string; protein: string; carbs: string; fat: string } | null>(null);
  const [savingManualEntry, setSavingManualEntry] = useState(false);

  const isToday = selectedDate.toDateString() === new Date().toDateString();
  const waterMl = waterLogs.reduce((sum, w) => sum + w.amountMl, 0);

  const shiftDate = (delta: number) => {
    setSelectedDate((prev) => {
      const d = new Date(prev);
      d.setDate(d.getDate() + delta);
      return d;
    });
  };

  const refresh = useCallback(async () => {
    if (!user) return;
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const isCurrentDay = selectedDate.toDateString() === today.toDateString();
    const localDateStr = new Date().toLocaleDateString('sv-SE');
    const [m, wLogs] = await Promise.all([
      isCurrentDay ? getTodayMeals(user.uid, localDateStr) : getMealsForDate(user.uid, selectedDate),
      isCurrentDay ? getTodayWaterLogs(user.uid, localDateStr) : Promise.resolve([] as WaterLog[]),
    ]);
    setMeals(m as Meal[]);
    setWaterLogs(wLogs);
  }, [user, selectedDate]);

  useEffect(() => {
    // Previously bailed out (without ever clearing `loading`) whenever this
    // effect ran before `user` had resolved yet — if auth took a moment,
    // the skeleton loaders under the scanner buttons would spin forever
    // instead of just waiting for the next re-run. Now it explicitly stops
    // waiting once auth itself has settled with no user, instead of only
    // relying on a second `user`-truthy re-run that might not come.
    if (!user) {
      if (!authLoading) setLoading(false);
      return;
    }
    refresh().finally(() => setLoading(false));
  }, [user, authLoading, refresh]);

  useEffect(() => {
    if (profile?.goals) setGoals(profile.goals);
  }, [profile?.goals]);

  // The Hydration links (/nutrition#water) land on the water card once the page has drawn.
  useEffect(() => {
    if (loading || window.location.hash !== '#water') return;
    document.getElementById('water')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [loading]);

  useEffect(() => {
    const onFocus = () => { if (!loading) refresh().catch(console.error); };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [refresh, loading]);


  // Rounded once here (to 1 decimal for macros, whole kcal for calories)
  // rather than at each render site — summing many meals' decimal grams
  // (e.g. AI-estimated 24.4g + 24.4g + ...) accumulates plain binary
  // floating-point error, showing as "24.400000000000002g" if left raw.
  const rawTotals = meals.reduce(
    (acc, m) => ({
      calories: acc.calories + (m.calories || 0),
      protein: acc.protein + (m.protein || 0),
      carbs: acc.carbs + (m.carbs || 0),
      fat: acc.fat + (m.fat || 0),
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 }
  );
  const totals = {
    calories: Math.round(rawTotals.calories),
    protein: Math.round(rawTotals.protein * 10) / 10,
    carbs: Math.round(rawTotals.carbs * 10) / 10,
    fat: Math.round(rawTotals.fat * 10) / 10,
  };

  const addWater = async (ml: number) => {
    if (!user) return;
    // Optimistic update — show immediately, revert on failure
    const tempId = `temp-${Date.now()}`;
    setWaterLogs((prev) => [...prev, { id: tempId, amountMl: ml, loggedAt: new Date() }]);
    try {
      await logWaterAction(user.uid, ml);
      toast.success(`+${ml}ml logged`);
      // Background sync to replace temp entry with real Firestore doc
      getTodayWaterLogs(user.uid, new Date().toLocaleDateString('sv-SE')).then(setWaterLogs).catch(console.error);
    } catch (err: unknown) {
      setWaterLogs((prev) => prev.filter((w) => w.id !== tempId));
      const e = err as Error & { code?: string };
      const isPermission = e?.code === 'permission-denied';
      toast.error(isPermission ? 'Save failed: check Firestore rules' : (e?.message || 'Failed to log water'));
    }
  };

  const handleCustomWater = async () => {
    const ml = parseInt(customWaterMl);
    if (!ml || ml <= 0 || ml > 5000) { toast.error('Enter a valid amount (1–5000 ml)'); return; }
    await addWater(ml);
    setCustomWaterMl('');
  };

  const removeWaterLog = async (id: string, amountMl: number) => {
    try {
      await deleteWaterLog(id);
      setWaterLogs((prev) => prev.filter((w) => w.id !== id));
      toast.success(`-${amountMl}ml removed`);
    } catch (err: unknown) {
      toast.error((err as Error)?.message || 'Failed to remove water log');
    }
  };

  const openManualAdd = (mealType: Meal['mealType']) => {
    setManualEntry({ editingId: null, mealType, name: '', calories: '', protein: '', carbs: '', fat: '' });
  };

  const openManualEdit = (meal: Meal) => {
    setManualEntry({
      editingId: meal.id,
      mealType: meal.mealType,
      name: meal.name,
      calories: String(meal.calories),
      protein: String(meal.protein),
      carbs: String(meal.carbs),
      fat: String(meal.fat),
    });
  };

  const saveManualEntry = async () => {
    if (!user || !manualEntry || !manualEntry.name.trim()) return;
    setSavingManualEntry(true);
    try {
      const mealData = {
        name: manualEntry.name.trim(),
        calories: Number(manualEntry.calories) || 0,
        protein: Number(manualEntry.protein) || 0,
        carbs: Number(manualEntry.carbs) || 0,
        fat: Number(manualEntry.fat) || 0,
        mealType: manualEntry.mealType,
      };
      // Editing rewrites the underlying event rather than mutating it in
      // place — events are an append-only log everywhere else in this app
      // (see events.ts), so an edit is modeled as relog-then-delete against
      // the same date instead of carving out a one-off mutable exception.
      //
      // Order matters: this used to delete FIRST, so if the re-log then
      // failed (flaky connection — createEvent gives up after one retry),
      // the meal was gone entirely with only a toast to show for it, and
      // the user's totalMealsLogged was left one short. Writing the
      // replacement first means the worst case is a duplicate the user can
      // see and delete, not silent data loss.
      //
      // isToday's actual "now" gets a live server timestamp (so it sorts
      // correctly against anything logged moments before/after); a past
      // date is pinned to noon that day so it can never drift across a
      // day boundary from timezone rounding.
      const loggedAt = isToday ? undefined : new Date(selectedDate.getFullYear(), selectedDate.getMonth(), selectedDate.getDate(), 12);
      await logMealAction(user.uid, mealData, loggedAt);
      if (manualEntry.editingId) {
        await deleteMeal(manualEntry.editingId, user.uid);
      }
      toast.success(manualEntry.editingId ? 'Meal updated' : 'Meal logged');
      setManualEntry(null);
      await refresh();
    } catch (err) {
      toast.error((err as Error)?.message || 'Failed to save meal');
    } finally {
      setSavingManualEntry(false);
    }
  };

  const removeMeal = async (meal: Meal) => {
    if (!user) return;
    if (!window.confirm(`Remove "${meal.name}"?`)) return;
    try {
      await deleteMeal(meal.id, user.uid);
      setMeals((prev) => prev.filter((m) => m.id !== meal.id));
      toast.success('Meal removed');
    } catch (err: unknown) {
      toast.error((err as Error)?.message || 'Failed to remove meal');
    }
  };

  const saveGoals = async () => {
    if (!user) return;
    setSavingGoals(true);
    try {
      await updateUserGoals(user.uid, editGoals);
      setGoals(editGoals);
      setShowGoalsModal(false);
      toast.success('Goals updated');
    } catch (err: unknown) {
      toast.error((err as Error)?.message || 'Failed to save goals');
    } finally {
      setSavingGoals(false);
    }
  };

  const mealsByType = MEAL_TYPES.reduce((acc, type) => {
    acc[type] = meals.filter((m) => m.mealType === type);
    return acc;
  }, {} as Record<string, Meal[]>);

  const calPct = goals.calories > 0 ? totals.calories / goals.calories : 0;
  const overBy = totals.calories - goals.calories;

  return (
    <div className="relative">
      <div className="relative">
      <Header title="Nutrition" rightElement={
        <button onClick={() => { setEditGoals(goals); setShowGoalsModal(true); }} className="p-2 text-text-secondary hover:text-white" aria-label="Daily goals">
          <Settings className="w-5 h-5" />
        </button>
      } />

      <div className="px-4 py-4 space-y-4">
        {/* Date navigator — a pill, not a bar under the header */}
        <div className="flex items-center justify-between">
          <button
            onClick={() => shiftDate(-1)}
            aria-label="Previous day"
            className="w-9 h-9 rounded-full bg-surface border border-white/8 text-text-secondary hover:text-white flex items-center justify-center transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <div className="text-center">
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-text-tertiary">{isToday ? 'Today' : 'Day'}</p>
            <p className="text-sm font-extrabold text-white">{formatDate(selectedDate)}</p>
          </div>
          <button
            onClick={() => shiftDate(1)}
            disabled={isToday}
            aria-label="Next day"
            className="w-9 h-9 rounded-full bg-surface border border-white/8 text-text-secondary hover:text-white flex items-center justify-center transition-colors disabled:opacity-30"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {/* Coach-assigned nutrition plan */}
        {profile?.assignedNutritionPlan && (
          <div className="wf-rise">
            <button onClick={() => setShowPlanModal(true)} className="w-full text-left">
              <Card glass className="p-4 flex items-center gap-3.5 card-float border-accent/30">
                <Medallion><Beef className="w-6 h-6" strokeWidth={2} /></Medallion>
                {/* Says what is inside. The card read "Your plan · 2,361 kcal"
                    with a chevron, and members reasonably took that as the
                    whole thing — the meals and the coach's notes sat one tap
                    away with nothing to suggest they existed. */}
                <div className="flex-1 min-w-0">
                  <span className="text-[10px] font-bold text-accent uppercase tracking-wide">Plan from your coach</span>
                  <p className="text-[15px] font-extrabold text-white leading-tight">{profile.assignedNutritionPlan.calories} kcal a day</p>
                  <p className="text-[11px] text-text-tertiary mt-0.5 tabular-nums">
                    {profile.assignedNutritionPlan.protein}g protein · {profile.assignedNutritionPlan.carbs}g carbs · {profile.assignedNutritionPlan.fat}g fat
                  </p>
                  <p className="text-[11px] font-semibold text-accent mt-1.5">
                    {profile.assignedNutritionPlan.meals?.length
                      ? `See your ${profile.assignedNutritionPlan.meals.length} meal${profile.assignedNutritionPlan.meals.length === 1 ? '' : 's'} and what to eat`
                      : 'See the plan'}
                    {profile.assignedNutritionPlan.coachNotes ? ' · coach notes' : ''}
                  </p>
                </div>
                <ChevronRight className="w-4 h-4 text-accent flex-shrink-0" />
              </Card>
            </button>
          </div>
        )}

        {/* Calories + macros — the hero */}
        <div className="wf-rise">
          <Card glass className="p-5 border-accent/30 shadow-glow-sm">
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-accent">Calories</p>
                {/* A zero here is not "no calories yet", it is "we have not
                    looked". The two are indistinguishable on screen, so the
                    hero used to state a confident 0 of your target for as long
                    as the read took. A placeholder says the honest thing. */}
                {loading ? (
                  <>
                    <Skeleton className="h-[34px] w-28 mt-1.5" />
                    <Skeleton className="h-[12px] w-40 mt-2.5" />
                  </>
                ) : (
                  <>
                    <p className="text-[34px] font-black text-white leading-none tracking-tight tabular-nums mt-1.5">
                      {totals.calories.toLocaleString()}
                    </p>
                    <p className="text-[12px] text-text-secondary mt-1.5 tabular-nums">
                      {overBy > 0
                        ? <span className="text-danger">{overBy.toLocaleString()} over your {goals.calories.toLocaleString()} target</span>
                        : `${Math.max(0, -overBy).toLocaleString()} left of ${goals.calories.toLocaleString()}`}
                    </p>
                  </>
                )}
              </div>
              <Ring value={loading ? 0 : calPct} size={84} stroke={8} color={overBy > 0 ? '#EF4444' : 'var(--accent)'}>
                {loading
                  ? <span className="text-[17px] font-black text-text-tertiary tabular-nums">·</span>
                  : <span className="text-[17px] font-black text-white tabular-nums">{Math.round(calPct * 100)}<span className="text-[10px] font-bold text-text-secondary">%</span></span>}
              </Ring>
            </div>

            <div className="grid grid-cols-3 gap-2.5 mt-5 pt-4 border-t border-white/8">
              {[
                { label: 'Protein', value: totals.protein, goal: goals.protein, color: '#EF4444' },
                { label: 'Carbs', value: totals.carbs, goal: goals.carbs, color: 'var(--accent)' },
                { label: 'Fat', value: totals.fat, goal: goals.fat, color: 'var(--accent)' },
              ].map(({ label, value, goal, color }) => (
                <div key={label} className="flex flex-col items-center text-center gap-1.5">
                  <Ring value={goal > 0 ? value / goal : 0} size={52} stroke={5} color={color}>
                    <span className="text-[12px] font-black text-white tabular-nums">{value}<span className="text-[9px] font-bold text-text-secondary">g</span></span>
                  </Ring>
                  <p className="text-[10px] font-bold uppercase tracking-wide text-text-tertiary">{label}</p>
                  <p className="text-[10px] text-text-tertiary -mt-1 tabular-nums">of {goal}g</p>
                </div>
              ))}
            </div>
          </Card>
        </div>

        {/* Water — today only for logging, history for any day */}
        <div id="water" className="wf-rise scroll-mt-24" style={{ animationDelay: `${0.05}s` }}>
          <Card glass className="p-4">
            <div className="flex items-center gap-4">
              <Ring value={goals.water > 0 ? waterMl / goals.water : 0} size={56} stroke={6} color="#3B82F6">
                <Droplets className="w-5 h-5 text-blue-400" strokeWidth={2} />
              </Ring>
              <div className="flex-1 min-w-0">
                <span className="text-[10px] font-semibold text-text-tertiary uppercase tracking-[0.24em]">Hydration</span>
                <p className="text-[22px] font-black text-white leading-none tabular-nums mt-0.5">
                  {(waterMl / 1000).toFixed(2)}<span className="text-sm font-bold text-text-secondary">L</span>
                  <span className="text-[12px] font-medium text-text-tertiary"> of {goals.water / 1000}L</span>
                </p>
              </div>
              {waterLogs.length > 0 && (
                <button onClick={() => setShowWaterHistory(!showWaterHistory)} className="text-xs font-semibold text-blue-400">
                  {showWaterHistory ? 'Hide' : 'History'}
                </button>
              )}
            </div>
            {isToday && (
              <div className="grid grid-cols-4 gap-2 mt-4">
                {[250, 500, 750, 1000].map((ml) => (
                  <button
                    key={ml}
                    onClick={() => addWater(ml)}
                    className="h-10 rounded-xl text-xs font-bold text-blue-200 bg-blue-400/10 border border-blue-400/20 hover:bg-blue-400/20 hover:border-blue-300/40 hover:shadow-[0_0_18px_rgba(96,165,250,0.25)] active:scale-[0.97] transition-all tabular-nums"
                  >
                    +{ml >= 1000 ? `${ml / 1000}L` : `${ml}ml`}
                  </button>
                ))}
              </div>
            )}
            {isToday && (
              <div className="flex gap-2 mt-2 items-stretch">
                <label className="flex-1 min-w-0 flex items-center gap-2 rounded-xl border border-white/10 bg-black/25 px-3 focus-within:border-blue-400/60 focus-within:shadow-[0_0_0_1px_rgba(96,165,250,0.35),0_0_20px_rgba(96,165,250,0.15)] transition-all">
                  <span className="text-[10px] font-semibold tracking-[0.24em] text-text-tertiary uppercase">Custom</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    placeholder="0"
                    value={customWaterMl}
                    onChange={(e) => setCustomWaterMl(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleCustomWater()}
                    className="flex-1 min-w-0 h-10 bg-transparent text-white text-sm text-right outline-none placeholder:text-text-tertiary/60 tabular-nums"
                  />
                  <span className="text-[11px] font-bold text-text-tertiary">ml</span>
                </label>
                <button onClick={handleCustomWater} aria-label="Add custom amount" className="w-10 flex-shrink-0 rounded-xl bg-blue-400/15 border border-blue-400/25 text-blue-200 flex items-center justify-center hover:bg-blue-400/25 hover:shadow-[0_0_18px_rgba(96,165,250,0.3)] active:scale-95 transition-all">
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            )}
            <AnimatePresence>
              {showWaterHistory && (
                <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="mt-3 space-y-1.5 overflow-hidden">
                  {waterLogs.map((w) => (
                    <div key={w.id} className="flex items-center justify-between bg-surface-elevated rounded-xl px-3 py-2">
                      <span className="text-sm text-white tabular-nums">+{w.amountMl} ml</span>
                      <button onClick={() => removeWaterLog(w.id, w.amountMl)} aria-label="Remove" className="text-text-tertiary hover:text-danger transition-colors">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </Card>
        </div>

        {/* Log something — today only */}
        {isToday && (
          <div className="grid grid-cols-3 gap-2.5">
            {[
              { href: '/nutrition/analyze', icon: Camera, label: 'Photo scan', sub: 'AI', tone: 'bg-green-400/15 text-green-300 border-green-400/25 shadow-[0_0_20px_rgba(74,222,128,0.18)]' },
              { href: '/nutrition/barcode', icon: Barcode, label: 'Barcode', sub: 'Scan', tone: 'bg-purple-400/15 text-purple-300 border-purple-400/25 shadow-[0_0_20px_rgba(192,132,252,0.18)]' },
              { href: '/nutrition/meal-planner', icon: Sparkles, label: 'Meal ideas', sub: 'AI', tone: 'bg-accent/15 text-accent border-accent/30 shadow-[0_0_20px_rgb(var(--accent-rgb)/0.22)]' },
            ].map(({ href, icon: Icon, label, sub, tone }) => (
              <Link key={href} href={href} className="block">
                <Card glass className="relative h-[92px] flex flex-col items-center justify-center gap-2 card-float overflow-hidden">
                  <span className="absolute top-2 right-2.5 text-[9px] font-semibold tracking-[0.22em] text-text-tertiary uppercase">{sub}</span>
                  <span className={`w-10 h-10 rounded-2xl border flex items-center justify-center ${tone}`}>
                    <Icon className="w-5 h-5" strokeWidth={1.75} />
                  </span>
                  <span className="text-[11px] font-semibold text-white">{label}</span>
                </Card>
              </Link>
            ))}
          </div>
        )}

        {/* Meals by type */}
        {loading ? (
          <div className="space-y-2">
            <Skeleton className="h-20 rounded-2xl" />
            <Skeleton className="h-20 rounded-2xl" />
          </div>
        ) : (
          <div className="space-y-4">
            {MEAL_TYPES.map((type) => (
              <div key={type} className="wf-rise">
                <div className="flex items-center gap-3 px-0.5 mb-2">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.24em] text-text-tertiary">{type}</p>
                  <span className="flex-1 h-px bg-gradient-to-r from-white/10 to-transparent" />
                  <span className={`text-[11px] font-bold tabular-nums px-2 py-0.5 rounded-md border ${mealsByType[type].length ? 'text-accent border-accent/25 bg-accent/10' : 'text-text-tertiary border-white/8'}`}>
                    {mealsByType[type].reduce((s, m) => s + (m.calories || 0), 0)} kcal
                  </span>
                </div>
                {mealsByType[type].length === 0 ? (
                  <div className="grid grid-cols-2 gap-2">
                    {isToday && (
                      <Link href={`/nutrition/analyze?mealType=${type}`}>
                        <div className="h-12 rounded-xl border border-dashed border-white/15 bg-black/20 px-3 flex items-center gap-2.5 text-text-secondary hover:border-green-400/40 hover:text-white hover:shadow-[0_0_18px_rgba(74,222,128,0.12)] transition-all cursor-pointer">
                          <span className="w-7 h-7 rounded-lg bg-green-400/12 text-green-300 flex items-center justify-center"><Camera className="w-3.5 h-3.5" strokeWidth={1.75} /></span>
                          <span className="text-xs font-semibold">Photo scan</span>
                        </div>
                      </Link>
                    )}
                    <button onClick={() => openManualAdd(type)} className={isToday ? '' : 'col-span-2'}>
                      <div className="h-12 rounded-xl border border-dashed border-white/15 bg-black/20 px-3 flex items-center gap-2.5 text-text-secondary hover:border-accent/40 hover:text-white hover:shadow-[0_0_18px_rgb(var(--accent-rgb)/0.14)] transition-all cursor-pointer">
                        <span className="w-7 h-7 rounded-lg bg-accent/12 text-accent flex items-center justify-center"><Plus className="w-3.5 h-3.5" strokeWidth={2} /></span>
                        <span className="text-xs font-semibold">Add manually</span>
                      </div>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {mealsByType[type].map((meal) => (
                      <Card glass key={meal.id} className="p-3 flex items-center justify-between gap-3 border-l-2 border-l-accent/60">
                        <button onClick={() => openManualEdit(meal)} className="text-left flex-1 min-w-0">
                          <p className="text-sm font-semibold text-white truncate">{meal.name}</p>
                          <p className="mt-1 flex items-center gap-1.5 text-[10px] font-bold tabular-nums">
                            <span className="px-1.5 py-0.5 rounded-md bg-red-400/10 text-red-300">P {meal.protein}</span>
                            <span className="px-1.5 py-0.5 rounded-md bg-accent/10 text-accent">C {meal.carbs}</span>
                            <span className="px-1.5 py-0.5 rounded-md bg-orange-400/10 text-orange-300">F {meal.fat}</span>
                          </p>
                        </button>
                        <div className="flex items-center gap-1.5 flex-shrink-0">
                          <Badge variant="muted">{meal.calories} kcal</Badge>
                          <button onClick={() => openManualEdit(meal)} aria-label="Edit" className="text-text-tertiary hover:text-white transition-colors p-1.5">
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button onClick={() => removeMeal(meal)} aria-label="Delete" className="text-text-tertiary hover:text-danger transition-colors p-1.5">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </Card>
                    ))}
                    <button onClick={() => openManualAdd(type)} className="w-full">
                      <div className="h-10 rounded-xl border border-dashed border-white/12 flex items-center justify-center gap-1.5 text-text-tertiary hover:border-accent/40 hover:text-white transition-all cursor-pointer">
                        <Plus className="w-3.5 h-3.5" />
                        <span className="text-xs font-semibold">Add another {type}</span>
                      </div>
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
        {/* Real maintenance from your own logs, with a one-tap target. */}
        <AdaptiveCaloriesCard />
        <HealthSources />
      </div>

      {/* Manual meal entry / edit — works for the currently selected date,
          including past days, unlike the AI scanner/barcode/planner tools
          above which only ever log against "now". */}
      <Modal
        open={!!manualEntry}
        onClose={() => setManualEntry(null)}
        className="max-w-md"
        footer={manualEntry && (
          <div className="flex items-center gap-2">
            <Button variant="secondary" onClick={() => setManualEntry(null)}>
              <X className="w-4 h-4" /> Cancel
            </Button>
            <Button className="flex-1" loading={savingManualEntry} disabled={!manualEntry.name.trim()} onClick={saveManualEntry}>
              <Zap className="w-4 h-4" /> {manualEntry.editingId ? 'Save changes' : 'Log it'}
            </Button>
          </div>
        )}
      >
        {manualEntry && (() => {
          const n = (v: string) => Math.max(0, Number(v) || 0);
          const fromMacros = Math.round(n(manualEntry.protein) * 4 + n(manualEntry.carbs) * 4 + n(manualEntry.fat) * 9);
          const kcal = n(manualEntry.calories);
          return (
            <div className="-m-5 p-5 relative overflow-hidden rounded-2xl">
              <TechBackdrop />
              <div className="relative space-y-3.5">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl border border-accent/30 bg-accent/10 flex items-center justify-center shadow-[0_0_24px_rgb(var(--accent-rgb)/0.25)]">
                    <Flame className="w-5 h-5 text-accent" strokeWidth={1.75} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-[10px] font-semibold tracking-[0.28em] text-accent/90 uppercase">{manualEntry.editingId ? 'Edit entry' : `Log ${manualEntry.mealType}`}</p>
                    <p className="text-base font-black text-white leading-tight">{isToday ? 'Today' : formatDate(selectedDate)}</p>
                  </div>
                </div>

                <TechField label="Meal">
                  <input
                    type="text"
                    value={manualEntry.name}
                    onChange={(e) => setManualEntry((m) => m && { ...m, name: e.target.value })}
                    placeholder="Grilled chicken & rice"
                    maxLength={80}
                    autoFocus={!manualEntry.editingId}
                    className={`${techInputClass} text-[15px] font-semibold`}
                  />
                </TechField>

                <TechField label="Calories" hint="kcal">
                  <input
                    type="number" inputMode="numeric" min={0} placeholder="0"
                    value={manualEntry.calories}
                    onChange={(e) => setManualEntry((m) => m && { ...m, calories: e.target.value })}
                    className={`${techInputClass} text-3xl font-black`}
                  />
                </TechField>

                <div className="grid grid-cols-3 gap-2.5">
                  {([
                    { key: 'protein', label: 'Protein', tone: 'text-red-300' },
                    { key: 'carbs', label: 'Carbs', tone: 'text-accent' },
                    { key: 'fat', label: 'Fat', tone: 'text-orange-300' },
                  ] as const).map(({ key, label, tone }) => (
                    <TechField key={key} label={label} hint="g">
                      <input
                        type="number" inputMode="numeric" min={0} placeholder="0"
                        value={manualEntry[key]}
                        onChange={(e) => setManualEntry((m) => m && { ...m, [key]: e.target.value })}
                        className={`${techInputClass} text-xl font-black ${tone}`}
                      />
                    </TechField>
                  ))}
                </div>

                <div className="flex items-center justify-between rounded-xl border border-white/10 bg-black/30 px-3.5 py-2.5">
                  <div>
                    <p className="text-[10px] font-semibold tracking-[0.24em] text-text-tertiary uppercase">From macros</p>
                    <p className="text-[10px] text-text-tertiary">4 · 4 · 9 kcal per g</p>
                  </div>
                  <div className="text-right">
                    <p className="text-xl font-black tabular-nums text-white">{fromMacros}<span className="text-[10px] font-bold text-text-secondary ml-1">kcal</span></p>
                    {kcal > 0 && fromMacros > 0 && Math.abs(kcal - fromMacros) > Math.max(60, kcal * 0.15) && (
                      <button
                        type="button"
                        onClick={() => setManualEntry((m) => m && { ...m, calories: String(fromMacros) })}
                        className="text-[10px] font-semibold text-accent hover:underline"
                      >
                        Use this
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* Goals Modal */}
      <Modal open={showGoalsModal} onClose={() => setShowGoalsModal(false)} title="Daily Goals">
        <div className="space-y-4 p-4">
          {([
            { key: 'calories', label: 'Calories', unit: 'kcal', min: 500, max: 10000 },
            { key: 'protein', label: 'Protein', unit: 'g', min: 10, max: 500 },
            { key: 'carbs', label: 'Carbohydrates', unit: 'g', min: 10, max: 1000 },
            { key: 'fat', label: 'Fat', unit: 'g', min: 10, max: 500 },
            { key: 'water', label: 'Water', unit: 'ml', min: 500, max: 10000 },
          ] as Array<{ key: keyof UserGoals; label: string; unit: string; min: number; max: number }>).map(({ key, label, unit, min, max }) => (
            <div key={key}>
              <label className="text-xs text-text-secondary block mb-1.5">{label} ({unit})</label>
              {/* A cleared field renders empty, not "0". As a controlled
                  number it snapped back to 0 the moment the box was emptied,
                  so typing 3000 produced 03000 — the zero could never be
                  deleted. Zero is treated as "nothing entered" and saveGoals
                  already clamps to the min. */}
              <input
                type="number"
                inputMode="numeric"
                min={min}
                max={max}
                value={editGoals[key] === 0 ? '' : editGoals[key]}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => setEditGoals((g) => ({ ...g, [key]: e.target.value === '' ? 0 : (parseInt(e.target.value, 10) || 0) }))}
                className="w-full bg-surface-elevated text-white px-3 py-2.5 rounded-xl border border-white/10 focus:outline-none focus:border-accent text-sm"
              />
            </div>
          ))}
          <div className="flex gap-3 pt-2">
            <Button variant="secondary" fullWidth onClick={() => setShowGoalsModal(false)}>
              <X className="w-4 h-4" /> Cancel
            </Button>
            <Button fullWidth loading={savingGoals} onClick={saveGoals}>
              <Check className="w-4 h-4" /> Save
            </Button>
          </div>
        </div>
      </Modal>

      {profile?.assignedNutritionPlan && (
        <Modal open={showPlanModal} onClose={() => setShowPlanModal(false)} title="Your Nutrition Plan">
          <div className="space-y-4">
            <div className="grid grid-cols-4 gap-2 text-center">
              {([
                { key: 'calories', label: 'kcal' },
                { key: 'protein', label: 'protein' },
                { key: 'carbs', label: 'carbs' },
                { key: 'fat', label: 'fat' },
              ] as const).map(({ key, label }) => (
                <div key={key} className="p-2 bg-surface-elevated rounded-xl">
                  <p className="text-lg font-black text-white">{profile.assignedNutritionPlan![key]}</p>
                  <p className="text-[10px] text-text-tertiary">{label}</p>
                </div>
              ))}
            </div>

            <div className="space-y-3">
              {profile.assignedNutritionPlan.meals.map((meal, i) => (
                <Card key={i} className="p-3">
                  <div className="flex items-center justify-between mb-1.5">
                    <p className="text-sm font-bold text-white">{meal.name}</p>
                    {meal.calories ? <span className="text-xs text-text-tertiary">{meal.calories}kcal</span> : null}
                  </div>
                  <ul className="space-y-1">
                    {meal.items.map((item, j) => (
                      <li key={j} className="text-xs text-text-secondary">• {item}</li>
                    ))}
                  </ul>
                </Card>
              ))}
            </div>

            {profile.assignedNutritionPlan.coachNotes && (
              <div className="p-3 bg-accent/5 border border-accent/20 rounded-xl">
                <p className="text-xs text-text-secondary">{profile.assignedNutritionPlan.coachNotes}</p>
              </div>
            )}
          </div>
        </Modal>
      )}
      <div className="px-5 pb-6"><AiDisclaimer /></div>
      </div>
    </div>
  );
}

export default function NutritionPage() {
  return <NutritionPageInner />;
}
