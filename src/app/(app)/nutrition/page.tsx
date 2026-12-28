'use client';
export const dynamic = 'force-dynamic';

import { useState, useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Plus, Camera, Barcode, Flame, Beef, Wheat, Droplet, Trash2, Settings, X, Check, ChevronLeft, ChevronRight, ChevronDown, Sparkles, Pencil, Zap, Brain, Activity, CalendarDays, BicepsFlexed, Salad, Utensils, Soup, Apple } from 'lucide-react';
import Link from 'next/link';
import { useAuth } from '@/contexts/AuthContext';
import { getTodayMeals, getTodayWaterLogs, deleteWaterLog, deleteMeal, updateUserGoals, getMealsForDate, getWaterLogsForDate } from '@/lib/firestore';
import { HealthSources } from '@/components/nutrition/HealthSources';
import { logWaterAction, logMealAction } from '@/lib/actions';
import toast from 'react-hot-toast';
import { AdaptiveCaloriesCard } from '@/components/nutrition/AdaptiveCaloriesCard';
import { Header } from '@/components/layout/Header';
import { Card } from '@/components/ui/Card';
import { WaterDrop } from '@/components/nutrition/WaterDrop';
import { GlowRing } from '@/components/nutrition/GlowRing';
import s from '@/components/nutrition/nutrition.module.css';
import { Medallion } from '@/components/dashboard/Medallion';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { Modal } from '@/components/ui/Modal';
import { AiDisclaimer } from '@/components/ui/AiDisclaimer';
import { TechField, TechBackdrop, techInputClass } from '@/components/ui/TechField';
import type { Meal, UserGoals } from '@/types';

const MEAL_TYPES = ['breakfast', 'lunch', 'dinner', 'snack'] as const;
const MEAL_ICONS = { breakfast: Salad, lunch: Utensils, dinner: Soup, snack: Apple } as const;
/** One tap on the plus. */
const GLASS_ML = 250;
const tint = (c: string) => ({ color: `color-mix(in srgb, ${c} 72%, var(--foreground))`, background: `color-mix(in srgb, ${c} 15%, transparent)` });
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
  const [showWaterMore, setShowWaterMore] = useState(false);
  // Which day the meals and water in state belong to. Until it matches the day
  // on screen, the droplet waits, so changing day never looks like a pour.
  const [loadedDay, setLoadedDay] = useState('');
  const dayRef = useRef('');
  const pendingWater = useRef(0);
  const [selectedDate, setSelectedDate] = useState<Date>(() => {
    const d = new Date(); d.setHours(0, 0, 0, 0); return d;
  });
  const [manualEntry, setManualEntry] = useState<{ editingId: string | null; mealType: Meal['mealType']; name: string; calories: string; protein: string; carbs: string; fat: string } | null>(null);
  const [savingManualEntry, setSavingManualEntry] = useState(false);

  const isToday = selectedDate.toDateString() === new Date().toDateString();
  const waterMl = waterLogs.reduce((sum, w) => sum + w.amountMl, 0);

  const dayReady = !loading && loadedDay === selectedDate.toDateString();
  dayRef.current = selectedDate.toDateString();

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
      isCurrentDay ? getTodayWaterLogs(user.uid, localDateStr) : getWaterLogsForDate(user.uid, selectedDate),
    ]);
    // A slow read for a day the member has already left must not land here.
    if (dayRef.current !== selectedDate.toDateString()) return;
    setMeals(m as Meal[]);
    setWaterLogs(wLogs);
    setLoadedDay(selectedDate.toDateString());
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
    pendingWater.current += 1;
    try {
      await logWaterAction(user.uid, ml);
      pendingWater.current -= 1;
      toast.success(`+${ml}ml logged`);
      // Background sync to replace temp entries with the real docs. Only once
      // the last of several quick taps has saved: syncing in between would drop
      // the taps still on their way and the level would jump down and up again.
      if (pendingWater.current === 0) {
        getTodayWaterLogs(user.uid, new Date().toLocaleDateString('sv-SE')).then((logs) => {
          if (pendingWater.current === 0 && dayRef.current === new Date().toDateString()) setWaterLogs(logs);
        }).catch(console.error);
      }
    } catch (err: unknown) {
      pendingWater.current -= 1;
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
          <>
            <Link href="/nutrition/meal-planner" className={`wf-icon-tile ${s.aiTile}`} aria-label="AI meal ideas">
              <Sparkles className="w-[18px] h-[18px]" strokeWidth={1.75} />
            </Link>
            <button onClick={() => { setEditGoals(goals); setShowGoalsModal(true); }} className={`wf-icon-tile order-2`} aria-label="Daily goals">
              <Settings className="w-[19px] h-[19px]" strokeWidth={1.75} />
            </button>
          </>
        } />

      <div className="px-4 py-3 space-y-4">
        {/* Date navigator */}
        <div className="flex items-center justify-between">
          <button onClick={() => shiftDate(-1)} aria-label="Previous day" className={`${s.pill} w-[46px] h-10 flex items-center justify-center`}>
            <ChevronLeft className="w-[18px] h-[18px]" />
          </button>
          <label className={`${s.pill} relative h-11 px-4 flex items-center gap-4 cursor-pointer`}>
            <CalendarDays className="w-[17px] h-[17px]" strokeWidth={1.6} />
            <span className="text-center min-w-[72px]">
              <span className="block text-[9px] font-semibold uppercase tracking-[0.24em] text-text-secondary leading-none">{isToday ? 'Today' : 'Day'}</span>
              <span className="block text-[16px] font-bold text-white leading-tight mt-0.5">{selectedDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>
            </span>
            <ChevronDown className="w-[17px] h-[17px]" strokeWidth={1.6} />
            {/* The phone's own date picker, laid invisibly over the pill. */}
            <input
              type="date"
              aria-label="Choose a day"
              value={selectedDate.toLocaleDateString('sv-SE')}
              max={new Date().toLocaleDateString('sv-SE')}
              onClick={(e) => { try { e.currentTarget.showPicker?.(); } catch { /* opens by itself */ } }}
              onChange={(e) => {
                const d = new Date(`${e.target.value}T00:00:00`);
                if (!Number.isNaN(d.getTime()) && d.getTime() <= Date.now()) setSelectedDate(d);
              }}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            />
          </label>
          <button onClick={() => shiftDate(1)} disabled={isToday} aria-label="Next day" className={`${s.pill} w-[46px] h-10 flex items-center justify-center disabled:opacity-35`}>
            <ChevronRight className="w-[18px] h-[18px]" />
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
        <div className={`wf-rise ${s.card} overflow-hidden`}>
          <div className="relative flex items-start justify-between pl-4 pr-4 pt-3">
            {/* Opens the AI photo scan, the part of this screen that is AI. */}
            <Link href="/nutrition/analyze" className="relative flex items-center gap-2 h-7 pr-7 -ml-1 pl-1">
              <Brain className="w-[15px] h-[15px] text-accent" strokeWidth={1.6} />
              <span className="text-[9.5px] font-semibold uppercase tracking-[0.13em] text-white">AI nutrition engine</span>
              <svg className={`${s.lines} opacity-50`} viewBox="0 0 170 28" preserveAspectRatio="none" aria-hidden><path d="M0 27.5 H140 L160 4 Q163 .5 170 .5" vectorEffect="non-scaling-stroke" /></svg>
            </Link>
            <Activity className="w-5 h-5 text-accent mt-1" strokeWidth={1.5} aria-hidden />
          </div>

          <div className="relative h-[152px]">
            <div className="absolute left-4 top-4 z-10">
              <p className="text-[12px] font-semibold uppercase tracking-[0.2em] text-white">Calories</p>
              {/* A zero here is not "no calories yet", it is "we have not
                  looked". A placeholder says the honest thing. */}
              {!dayReady ? (
                <>
                  <Skeleton className="h-[38px] w-24 mt-2" />
                  <Skeleton className="h-[12px] w-28 mt-3" />
                </>
              ) : (
                <>
                  <p className={`${s.big} font-extrabold text-white leading-none tracking-tight tabular-nums mt-1.5 ${totals.calories >= 1000 ? 'text-[36px] max-[379px]:text-[31px]' : 'text-[46px]'}`}>
                    {totals.calories.toLocaleString()}<span className="text-[12px] font-medium tracking-normal ml-1">kcal</span>
                  </p>
                  <p className="text-[12px] text-text-secondary mt-2 tabular-nums">
                    {overBy > 0
                      ? <span className="text-danger">{overBy.toLocaleString()} over {goals.calories.toLocaleString()}</span>
                      : `${Math.max(0, -overBy).toLocaleString()} left of ${goals.calories.toLocaleString()}`}
                  </p>
                </>
              )}
            </div>
            <div className="absolute left-[52%] -translate-x-1/2 -top-2" aria-hidden>
              <div className={s.figure}>
                <svg className={s.orbits} viewBox="0 0 132 158">
                  <path d="M22 36 C-12 62 36 98 96 91 C126 86 120 56 92 44" opacity=".45" />
                  <ellipse cx="66" cy="126" rx="56" ry="12" opacity=".9" /><ellipse cx="66" cy="128" rx="44" ry="8" opacity=".4" />
                  <circle cx="22" cy="36" r="2" /><circle cx="110" cy="85" r="2" /><circle cx="98" cy="8" r="1.8" />
                </svg>
                <div className={s.body} />
              </div>
            </div>
            <div className="absolute right-3 top-1">
              <GlowRing value={dayReady ? calPct : 0} size={122} stroke={12} color={overBy > 0 ? '#EF4444' : 'var(--accent)'} halo>
                {dayReady
                  ? <span className="text-[26px] font-bold text-white tabular-nums">{Math.round(calPct * 100)}<span className="text-[14px] font-medium">%</span></span>
                  : <span className="text-[24px] font-bold text-text-tertiary">·</span>}
              </GlowRing>
            </div>
          </div>

          <svg className={`${s.lines} !static !h-6 block opacity-70`} viewBox="0 0 360 24" preserveAspectRatio="none" aria-hidden><path d="M0 23 C10 23 14 18 20 11 Q28 2 40 2 H330" vectorEffect="non-scaling-stroke" /></svg>

          <div className="relative grid grid-cols-3 pb-4 -mt-1">
            {[
              { label: 'Protein', value: totals.protein, goal: goals.protein, color: 'var(--macro-protein)', icon: BicepsFlexed },
              { label: 'Carbs', value: totals.carbs, goal: goals.carbs, color: 'var(--macro-carbs)', icon: Wheat },
              { label: 'Fat', value: totals.fat, goal: goals.fat, color: 'var(--macro-fat)', icon: Droplet },
            ].map(({ label, value, goal, color, icon: Icon }, i) => (
              <div key={label} className={`flex flex-col items-center text-center ${i ? 'border-l border-accent/15' : ''}`}>
                <GlowRing value={dayReady && goal > 0 ? value / goal : 0} size={68} stroke={6.5} color={color}>
                  <span className="text-[15px] font-bold text-white tabular-nums">{dayReady ? (value >= 100 ? Math.round(value) : value) : '·'}<span className="text-[11px] font-medium">g</span></span>
                </GlowRing>
                <p className="mt-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-white">
                  <Icon className="w-[15px] h-[15px]" strokeWidth={1.6} style={{ color }} />{label}
                </p>
                <p className="text-[11.5px] text-text-secondary tabular-nums mt-0.5">of {goal}g</p>
              </div>
            ))}
          </div>
        </div>

        {/* Water: the droplet holds the day. Adding is for today, any day can be looked at. */}
        <div id="water" className={`wf-rise scroll-mt-24 ${s.card} px-3 py-3`} style={{ animationDelay: '0.05s' }}>
          <div className="flex items-center gap-3">
            <WaterDrop key={selectedDate.toDateString()} ml={dayReady ? waterMl : 0} goalMl={goals.water} ready={dayReady} />
            <span className="self-stretch w-px my-1 bg-gradient-to-b from-transparent via-accent/50 to-transparent" />
            <div className="flex-1 min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-white">Hydration</p>
              <p className="text-white leading-none tabular-nums mt-1.5 whitespace-nowrap">
                <span className={`${s.big} text-[29px] max-[379px]:text-[24px] font-bold`}>{dayReady ? (waterMl / 1000).toFixed(2) : '·'}</span>
                <span className="text-[13px] font-medium text-text-secondary"> L of {goals.water / 1000}L</span>
              </p>
              <div className="mt-2.5 h-[9px] rounded-full border border-accent/35 p-[1.5px]">
                <div className={`${s.barFill} h-full rounded-full min-w-[5px]`} style={{ width: `${Math.min(100, goals.water > 0 && dayReady ? (waterMl / goals.water) * 100 : 0)}%` }} />
              </div>
              {(isToday || waterLogs.length > 0) && (
                <button onClick={() => setShowWaterMore((v) => !v)} aria-expanded={showWaterMore} className="mt-1 -mb-1 h-7 flex items-center gap-1 text-[11.5px] font-medium text-text-secondary">
                  {dayReady && goals.water > 0 && waterMl >= goals.water ? 'Goal reached' : isToday ? 'Other amounts' : 'History'}
                  <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showWaterMore ? 'rotate-180' : ''}`} />
                </button>
              )}
            </div>
            {isToday && (
              <button onClick={() => addWater(GLASS_ML)} disabled={!dayReady} aria-label={`Add a ${GLASS_ML} ml glass of water`} className={`${s.plus} w-12 h-12 flex-none flex items-center justify-center`}>
                <Plus className="w-5 h-5" strokeWidth={1.75} />
              </button>
            )}
          </div>
          <AnimatePresence>
            {showWaterMore && (
              <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                <div className="pt-3 space-y-2">
                  {isToday && (
                    <>
                      <div className="grid grid-cols-4 gap-2">
                        {[250, 500, 750, 1000].map((ml) => (
                          <button key={ml} onClick={() => addWater(ml)} className={`${s.chip} h-10 text-xs font-bold active:scale-[0.97] transition-transform tabular-nums`}>
                            +{ml >= 1000 ? `${ml / 1000}L` : `${ml}ml`}
                          </button>
                        ))}
                      </div>
                      <div className="flex gap-2 items-stretch">
                        <label className={`${s.chip} flex-1 min-w-0 flex items-center gap-2 px-3`}>
                          <span className="text-xs font-semibold text-text-secondary">Custom</span>
                          <input
                            type="number"
                            inputMode="numeric"
                            placeholder="0"
                            value={customWaterMl}
                            onChange={(e) => setCustomWaterMl(e.target.value)}
                            onKeyDown={(e) => e.key === 'Enter' && handleCustomWater()}
                            className="flex-1 min-w-0 h-10 bg-transparent text-white text-base text-right outline-none placeholder:text-text-tertiary tabular-nums"
                          />
                          <span className="text-[11px] font-bold text-text-secondary">ml</span>
                        </label>
                        <button onClick={handleCustomWater} aria-label="Add custom amount" className={`${s.chip} w-11 flex-none flex items-center justify-center !text-accent`}>
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                    </>
                  )}
                  {waterLogs.map((w) => (
                    <div key={w.id} className="flex items-center justify-between bg-surface-elevated rounded-xl pl-3 pr-1 h-10">
                      <span className="text-sm text-white tabular-nums">+{w.amountMl} ml</span>
                      <button onClick={() => removeWaterLog(w.id, w.amountMl)} aria-label={`Remove ${w.amountMl} ml`} className="w-10 h-10 flex items-center justify-center text-text-secondary hover:text-danger transition-colors">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Log something — today only */}
        {isToday && (
          <div className="grid grid-cols-3 gap-2.5">
            {[
              { href: '/nutrition/analyze', icon: Camera, label: 'Photo scan' },
              { href: '/nutrition/barcode', icon: Barcode, label: 'Barcode' },
              { href: '/nutrition/meal-planner', icon: Sparkles, label: 'Meal ideas' },
            ].map(({ href, icon: Icon, label }) => (
              <Link key={href} href={href} className={`${s.pill} h-11 flex items-center justify-center gap-2`}>
                <Icon className="w-4 h-4 text-accent" strokeWidth={1.75} />
                <span className="text-[12px] font-semibold text-white whitespace-nowrap">{label}</span>
              </Link>
            ))}
          </div>
        )}

        {/* Meals by type */}
        {!dayReady ? (
          <div className="space-y-2">
            <Skeleton className="h-20 rounded-2xl" />
            <Skeleton className="h-20 rounded-2xl" />
          </div>
        ) : (
          <div className="space-y-4">
            {MEAL_TYPES.map((type) => {
              const Icon = MEAL_ICONS[type];
              const list = mealsByType[type];
              return (
                <section key={type} aria-label={type}>
                  <div className="flex items-center gap-3 px-1 mb-2">
                    <Icon className="w-[18px] h-[18px] text-accent flex-none" strokeWidth={1.6} />
                    <h2 className="text-[13px] font-semibold uppercase tracking-[0.22em] text-white">{type}</h2>
                    <span className={`flex-1 ${s.rule}`} />
                    <span className={`${s.kcal} ${list.length ? s.kcalOn : ''} tabular-nums`}>{Math.round(list.reduce((sum, m) => sum + (m.calories || 0), 0)).toLocaleString()} kcal</span>
                  </div>
                  <div className="space-y-2">
                    {list.map((meal) => (
                      <div key={meal.id} className={`${s.card} !rounded-[18px] p-2.5 flex items-center gap-3`}>
                        <span className={`${s.chip} w-[54px] h-[54px] flex-none flex items-center justify-center !text-accent`} aria-hidden><Icon className="w-6 h-6" strokeWidth={1.4} /></span>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center -mt-1">
                            <button onClick={() => openManualEdit(meal)} className="flex-1 min-w-0 h-9 text-left text-[14.5px] font-semibold text-white truncate">{meal.name}</button>
                            <button onClick={() => openManualEdit(meal)} aria-label={`Edit ${meal.name}`} className="w-9 h-9 flex-none flex items-center justify-center text-text-secondary hover:text-white transition-colors">
                              <Pencil className="w-4 h-4" strokeWidth={1.6} />
                            </button>
                            <button onClick={() => removeMeal(meal)} aria-label={`Delete ${meal.name}`} className="w-9 h-9 -mr-1.5 flex-none flex items-center justify-center text-text-secondary hover:text-danger transition-colors">
                              <Trash2 className="w-4 h-4" strokeWidth={1.6} />
                            </button>
                          </div>
                          <div className="flex items-center gap-1.5 text-[11px] font-semibold tabular-nums">
                            {([['P', meal.protein, 'protein'], ['C', meal.carbs, 'carbs'], ['F', meal.fat, 'fat']] as const).map(([k, g, m]) => (
                              <span key={k} className="px-1.5 py-0.5 rounded-lg whitespace-nowrap" style={tint(`var(--macro-${m})`)}>{k} {Math.round(g || 0)}g</span>
                            ))}
                            <span className={`${s.kcal} !px-2 !text-[11px] ml-auto`}>{Math.round(meal.calories || 0).toLocaleString()} kcal</span>
                          </div>
                        </div>
                      </div>
                    ))}
                    <div className={`${s.add} h-12 flex items-stretch`}>
                      <button onClick={() => openManualAdd(type)} className="flex-1 flex items-center gap-4 pl-5 text-[14px] font-medium">
                        <Plus className="w-[18px] h-[18px] text-accent" strokeWidth={1.6} />
                        {list.length ? `Add another ${type}` : 'Add manually'}
                      </button>
                      {isToday && (
                        <Link href={`/nutrition/analyze?mealType=${type}`} aria-label={`Scan a photo of your ${type}`} className="w-14 flex items-center justify-center text-accent">
                          <Camera className="w-[18px] h-[18px]" strokeWidth={1.6} />
                        </Link>
                      )}
                    </div>
                  </div>
                </section>
              );
            })}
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
                    { key: 'protein', label: 'Protein', tone: 'var(--macro-protein)' },
                    { key: 'carbs', label: 'Carbs', tone: 'var(--macro-carbs)' },
                    { key: 'fat', label: 'Fat', tone: 'var(--macro-fat)' },
                  ] as const).map(({ key, label, tone }) => (
                    <TechField key={key} label={label} hint="g">
                      <input
                        type="number" inputMode="numeric" min={0} placeholder="0"
                        value={manualEntry[key]}
                        onChange={(e) => setManualEntry((m) => m && { ...m, [key]: e.target.value })}
                        style={{ color: tint(tone).color }}
                        className={`${techInputClass} text-xl font-black`}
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
