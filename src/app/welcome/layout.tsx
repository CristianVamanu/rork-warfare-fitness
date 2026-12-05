import type { Metadata } from 'next';
import { PublicLightScope } from '@/contexts/ThemeContext';

export const metadata: Metadata = {
  title: 'Welcome',
  // The intro is for someone who has just opened the app; it is not a page to find in search.
  robots: { index: false, follow: false },
};

export default function WelcomeLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <PublicLightScope />
      {children}
    </>
  );
}
