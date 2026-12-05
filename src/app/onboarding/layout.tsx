import { PublicLightScope } from '@/contexts/ThemeContext';

/**
 * Onboarding has no site header, and wears the app's light theme.
 *
 * It used to render the public menu above the quiz, which meant this layout
 * fetched the program list and the branding from the database before the
 * first screen could appear. Once the quiz took the whole screen the menu
 * was hidden on every onboarding screen, but the fetch stayed: a tap on
 * "Create account" then waited one to three seconds with nothing on screen
 * changing, and read as a tap that had not registered. The way out of the
 * quiz is the back arrow on its first screen.
 */
export default function OnboardingLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <PublicLightScope />
      {children}
    </>
  );
}
