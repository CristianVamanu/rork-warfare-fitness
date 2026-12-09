'use client';

import { useMemo, useState } from 'react';
import { estimateNutritionTargets } from '@/lib/tdee';
import { feetInchesToCm } from '@/lib/publicTools';
import { LBS_PER_KG } from '@/lib/strength/engine';
import type { FitnessGoal } from '@/types';
import { CARD, Cta, NumField, Segmented, num } from '../ui';

type Goal = 'lose-fat' | 'recomposition' | 'build-muscle';
const GOAL_LABEL: Record<Goal, string> = { 'lose-fat': 'Lose fat', recomposition: 'Maintain', 'build-muscle': 'Build muscle' };

export function CalorieCalculator() {
  const [units, setUnits] = useState<'metric' | 'imperial'>('metric');
  const [sex, setSex] = useState<'male' | 'female'>('male');
  const [age, setAge] = useState('');
  const [cm, setCm] = useState('');
  const [ft, setFt] = useState('');
  const [inch, setInch] = useState('');
  const [weight, setWeight] = useState('');
  const [days, setDays] = useState<'2' | '3' | '4' | '5' | '6'>('3');
  const [goal, setGoal] = useState<Goal>('lose-fat');

  const result = useMemo(() => {
    const a = num(age);
    const h = units === 'metric' ? num(cm) : feetInchesToCm(num(ft), num(inch) || 0);
    const w = units === 'metric' ? num(weight) : num(weight) / LBS_PER_KG;
    if (!(a >= 13 && a <= 100) || !(h >= 120 && h <= 230) || !(w >= 30 && w <= 250)) return null;
    const t = estimateNutritionTargets(goal as FitnessGoal, 'intermediate', Number(days), { sex, age: a, heightCm: h, weightKg: w });
    return { t, minor: a < 18, floored: t.calories > t.maintenanceCalories + t.calorieAdjustment };
  }, [units, sex, age, cm, ft, inch, weight, days, goal]);

  const started = age !== '' || weight !== '' || cm !== '' || ft !== '';

  return (
    <div className="space-y-4">
      <div className={`${CARD} space-y-4`}>
        <div className="grid grid-cols-2 gap-3">
          <Segmented label="Units" value={units} onChange={(u) => { setUnits(u); setWeight(''); }}
            options={[{ value: 'metric', label: 'kg / cm' }, { value: 'imperial', label: 'lb / ft' }]} />
          <Segmented label="Sex" value={sex} onChange={setSex}
            options={[{ value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }]} />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <NumField id="cc-age" label="Age" value={age} onChange={setAge} placeholder="30" suffix="yrs" />
          <NumField id="cc-weight" label="Weight" value={weight} onChange={setWeight}
            placeholder={units === 'metric' ? '80' : '176'} suffix={units === 'metric' ? 'kg' : 'lb'} />
          {units === 'metric' ? (
            <div className="col-span-2 sm:col-span-1">
              <NumField id="cc-cm" label="Height" value={cm} onChange={setCm} placeholder="178" suffix="cm" />
            </div>
          ) : (
            <div className="col-span-2 sm:col-span-1 grid grid-cols-2 gap-2">
              <NumField id="cc-ft" label="Height" value={ft} onChange={setFt} placeholder="5" suffix="ft" />
              <NumField id="cc-in" label="&nbsp;" value={inch} onChange={setInch} placeholder="10" suffix="in" />
            </div>
          )}
        </div>
        <Segmented label="Training days per week" value={days} onChange={setDays}
          options={[{ value: '2', label: '0–2' }, { value: '3', label: '3' }, { value: '4', label: '4' }, { value: '5', label: '5' }, { value: '6', label: '6+' }]} />
        <Segmented label="Goal" value={goal} onChange={setGoal}
          options={(Object.keys(GOAL_LABEL) as Goal[]).map((g) => ({ value: g, label: GOAL_LABEL[g] }))} />
      </div>

      <div className={CARD} aria-live="polite">
        {!result ? (
          <p className="text-sm text-text-secondary">
            {started
              ? 'Fill in age (13 to 100), height and weight to see your numbers.'
              : 'Your numbers appear here as soon as you fill in the form.'}
          </p>
        ) : (
          <>
            <p className="text-[11px] font-bold uppercase tracking-[0.15em] text-accent">Daily target · {GOAL_LABEL[goal]}</p>
            <p className="mt-1 text-6xl font-black text-white tracking-tight tabular-nums">
              {result.t.calories.toLocaleString('en-GB')}
              <span className="text-xl font-bold text-text-tertiary ml-2">kcal</span>
            </p>
            <div className="grid grid-cols-2 gap-3 mt-5">
              <Stat label="Maintenance (TDEE)" value={`${result.t.maintenanceCalories.toLocaleString('en-GB')} kcal`} />
              <Stat label="Resting burn (BMR)" value={`${result.t.bmr.toLocaleString('en-GB')} kcal`} />
            </div>
            <div className="grid grid-cols-3 gap-3 mt-3">
              <Stat label="Protein" value={`${result.t.protein} g`} />
              <Stat label="Carbs" value={`${result.t.carbs} g`} />
              <Stat label="Fat" value={`${result.t.fat} g`} />
            </div>
            {result.minor && goal === 'lose-fat' && (
              <p className="text-xs text-text-secondary mt-4 leading-relaxed">
                Under 18, this calculator does not set a calorie deficit. Your target is your maintenance number.
              </p>
            )}
            {result.floored && (
              <p className="text-xs text-text-secondary mt-4 leading-relaxed">
                Your target has been held at 1,400 kcal. This calculator does not go lower than that.
              </p>
            )}
            <Cta>Track these targets in the app</Cta>
          </>
        )}
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-black/40 border border-white/8 px-3.5 py-3">
      <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-text-tertiary">{label}</p>
      <p className="text-lg font-extrabold text-white tabular-nums mt-0.5">{value}</p>
    </div>
  );
}
