'use client';
export const dynamic = 'force-dynamic';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Header } from '@/components/layout/Header';
import { Card } from '@/components/ui/Card';
import { useAuth } from '@/contexts/AuthContext';
import { LiftChallenges } from '@/components/strength/LiftChallenges';

/** Where a trainer creates and manages lift challenges for their own clients.
 *  The create form used to exist only in the admin area, which trainers cannot open. */
export default function CoachChallengesPage() {
  const { profile } = useAuth();
  const staff = profile?.role === 'trainer' || profile?.role === 'admin';
  const router = useRouter();
  // Members never see a "trainers only" page: anyone else is sent back to their profile.
  useEffect(() => { if (profile && !staff) router.replace('/profile'); }, [profile, staff, router]);
  return (
    <div className="min-h-screen pb-28">
      <Header title="Team challenges" showBack />
      <div className="px-4 py-5 space-y-4 max-w-3xl mx-auto">
        {!profile || !staff ? <div className="h-40 rounded-2xl bg-surface-elevated animate-pulse" />
          : (
            <>
              <Card className="p-4 text-sm text-text-secondary leading-relaxed">
                <p className="text-base font-bold text-white mb-1">Run a challenge for your clients</p>
                Pick a lift and the dates below. {profile.role === 'trainer' ? 'Only members assigned to you can see and join it.' : 'Tick "Private" to limit it to your own clients.'} It is scored automatically from the sets they log, and the top three get a medal when it ends.
              </Card>
              <LiftChallenges admin />
            </>
          )}
      </div>
    </div>
  );
}
