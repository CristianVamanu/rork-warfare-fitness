'use client';
export const dynamic = 'force-dynamic';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { getStrengthMe } from '@/lib/strength/client';
import { STRENGTH_ACHIEVEMENTS } from '@/lib/strength/achievements';
import { Lock } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { Header } from '@/components/layout/Header';
import { Card } from '@/components/ui/Card';
import { PaywallGate } from '@/components/ui/PaywallGate';
import { ACHIEVEMENT_DEFS, achievementProgress, achievementRemaining, type AchievementDef } from '@/lib/achievements';

// Singular/plural unit per achievement category, for "2 workouts away" /
// "1 day away" style near-miss copy.
const UNIT_LABEL: Record<AchievementDef['category'], [string, string]> = {
  workouts: ['workout', 'workouts'],
  streak: ['day', 'days'],
  power: ['power level', 'power levels'],
  time: ['', ''],
  nutrition: ['meal', 'meals'],
  challenges: ['challenge', 'challenges'],
  community: ['post', 'posts'],
  ripz: ['day', 'days'],
};

const CATEGORY_LABELS: Record<AchievementDef['category'], string> = {
  workouts: 'Workout Milestones',
  streak: 'Streaks',
  power: 'Power Level',
  time: 'Time of Day',
  nutrition: 'Nutrition',
  challenges: 'Challenges',
  community: 'Community',
  ripz: 'Ripz Challenge',
};

export default function AchievementsPage() {
  const { profile } = useAuth();
  // Strength achievements are earned from rated lifts (Ranks) and listed here with the rest.
  const [strength, setStrength] = useState<Record<string, number> | null>(null);
  useEffect(() => { getStrengthMe().then((m) => setStrength(m.profile.achievements ?? {})).catch(() => setStrength({})); }, []);
  const earned = new Set(profile?.achievements ?? []);

  const statParams = {
    totalWorkouts: profile?.statsCache?.totalWorkouts ?? profile?.stats?.totalWorkouts ?? 0,
    streak: profile?.statsCache?.streak ?? profile?.stats?.streak ?? 0,
    powerLevel: profile?.powerLevel ?? profile?.stats?.powerLevel ?? 0,
    totalMealsLogged: profile?.stats?.totalMealsLogged ?? 0,
  };

  const categories = Array.from(new Set(ACHIEVEMENT_DEFS.map((d) => d.category)));

  return (
    <div className="min-h-screen pb-24">
      <Header title="Achievements" showBack />
      {/* See the habits page for why noTaste is set on gates with no
          consumeAiTaste callback. */}
      <PaywallGate feature="achievements" noTaste>
      <div className="px-4 pt-4 max-w-lg md:max-w-2xl lg:max-w-4xl mx-auto space-y-5">
        <Card className="p-4 flex items-center justify-between">
          <div>
            <p className="text-sm font-medium text-white">Your Collection</p>
            <p className="text-xs text-text-secondary mt-0.5">{earned.size} of {ACHIEVEMENT_DEFS.length} unlocked</p>
          </div>
          <div className="w-12 h-12 rounded-full bg-accent-muted flex items-center justify-center">
            <span className="text-sm font-black text-accent">{earned.size}/{ACHIEVEMENT_DEFS.length}</span>
          </div>
        </Card>

        <div>
          <p className="text-xs font-semibold text-text-tertiary uppercase tracking-wide mb-2">Strength ranks</p>
          <div className="grid grid-cols-2 gap-2.5">
            {STRENGTH_ACHIEVEMENTS.map((a) => {
              const got = !!strength?.[a.id];
              return (
                <Card key={a.id} className={`p-3.5 text-center ${got ? 'border-accent/30 bg-accent/5' : 'opacity-50'}`}>
                  <div className="w-10 h-10 mx-auto mb-2 flex items-center justify-center">
                    {got
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <img src="/strength/badges/wf_rank_4_gold_sm.webp?v=2" alt="" className="w-10 h-10" />
                      : <div className="w-10 h-10 rounded-full bg-surface-elevated flex items-center justify-center"><Lock className="w-4 h-4 text-text-tertiary" /></div>}
                  </div>
                  <p className="text-xs font-bold text-white">{a.name}</p>
                  <p className="text-[10px] text-text-secondary mt-0.5 leading-snug">{a.desc}</p>
                </Card>
              );
            })}
          </div>
          <Link href="/strength" className="inline-block mt-2 text-xs font-bold text-accent">Open Ranks</Link>
        </div>

        {categories.map((cat) => (
          <div key={cat}>
            <p className="text-xs font-semibold text-text-tertiary uppercase tracking-wide mb-2">
              {CATEGORY_LABELS[cat]}
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              {ACHIEVEMENT_DEFS.filter((d) => d.category === cat).map((def, i) => {
                const unlocked = earned.has(def.id);
                // Near-miss copy — only for numeric-target achievements that
                // are genuinely close (70%+), so it reads as "almost there"
                // rather than cluttering every locked card in the grid.
                const progress = unlocked ? null : achievementProgress(def.id, statParams);
                const remaining = unlocked ? null : achievementRemaining(def.id, statParams);
                const showNearMiss = !unlocked && progress !== null && progress >= 0.7 && remaining !== null;
                const [singular, plural] = UNIT_LABEL[def.category];
                return (
                  <div key={def.id} className="wf-rise" style={{ animationDelay: `${i * 0.03}s` }}>
                    <Card className={`p-3.5 text-center ${unlocked ? 'border-accent/30 bg-accent/5' : 'opacity-50'}`}>
                      <div className="relative w-10 h-10 mx-auto mb-2 flex items-center justify-center">
                        {unlocked ? (
                          <span className="text-3xl">{def.icon}</span>
                        ) : (
                          <div className="w-10 h-10 rounded-full bg-surface-elevated flex items-center justify-center">
                            <Lock className="w-4 h-4 text-text-tertiary" />
                          </div>
                        )}
                      </div>
                      <p className="text-xs font-bold text-white">{def.title}</p>
                      <p className="text-[10px] text-text-secondary mt-0.5 leading-snug">{def.desc}</p>
                      {showNearMiss && (
                        <p className="text-[10px] font-bold text-accent mt-1">
                          {remaining} {remaining === 1 ? singular : plural} away
                        </p>
                      )}
                    </Card>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      </PaywallGate>
    </div>
  );
}
