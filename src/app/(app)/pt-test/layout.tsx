import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Fitness Test: Push-ups, Sit-ups and Run',
  description: 'Log your push-ups, pull-ups, sit-ups, plank and run time, track your score over time, and compare yourself with real published fitness standards.',
  alternates: { canonical: '/pt-test' },
};

export default function PtTestLayout({ children }: { children: React.ReactNode }) {
  return children;
}
