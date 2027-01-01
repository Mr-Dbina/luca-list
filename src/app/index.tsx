import { Redirect, type Href } from 'expo-router';

import { useAuth } from '@/features/auth/AuthProvider';
import { useOnboarding } from '@/features/onboarding/OnboardingProvider';

// A standalone build cold-launches at syncore:///, so "/" needs a real route.
// The root layout mounts routes only after auth has settled.
export default function Index() {
  const { status } = useAuth();
  const { welcome, onboarding } = useOnboarding();
  if (onboarding) return <Redirect href={'/onboarding' as Href} />;
  if (status === 'signedIn') return <Redirect href="/today" />;
  return <Redirect href={(welcome ? '/welcome' : '/sign-in') as Href} />;
}
