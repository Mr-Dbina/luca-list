import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { useAuth } from '@/features/auth/AuthProvider';

import {
  onboardingKey,
  readAccountFlags,
  readWelcomeSeen,
  saveFlags,
  tourKey,
  WELCOME_KEY,
  type AccountFlags,
} from './flags';

interface OnboardingValue {
  // False until storage has answered. The root layout keeps the splash up meanwhile, so no screen flashes first.
  ready: boolean;
  welcome: boolean;
  onboarding: boolean;
  tour: boolean;
  finishWelcome: () => void;
  finishOnboarding: () => void;
  // The banner stays until it is closed, but it will not come back after a restart.
  markTourSeen: () => void;
  closeTour: () => void;
  replay: () => void;
}

const nothing = () => {};

const OnboardingContext = createContext<OnboardingValue>({
  ready: true,
  welcome: false,
  onboarding: false,
  tour: false,
  finishWelcome: nothing,
  finishOnboarding: nothing,
  markTourSeen: nothing,
  closeTour: nothing,
  replay: nothing,
});

export function useOnboarding(): OnboardingValue {
  return useContext(OnboardingContext);
}

export function OnboardingProvider({ children }: { children: ReactNode }) {
  const { status, user } = useAuth();
  // The flag is written while the profile is created, so it is only read once sign-in has finished.
  const uid = status === 'signedIn' ? (user?.uid ?? null) : null;
  const [welcomeSeen, setWelcomeSeen] = useState<boolean | null>(null);
  const [account, setAccount] = useState<(AccountFlags & { uid: string }) | null>(null);

  useEffect(() => {
    void readWelcomeSeen().then(setWelcomeSeen);
  }, []);

  useEffect(() => {
    if (!uid) return;
    let active = true;
    void readAccountFlags(uid).then((flags) => {
      if (active) setAccount({ uid, ...flags });
    });
    return () => {
      active = false;
    };
  }, [uid]);

  const current = uid && account?.uid === uid ? account : null;

  const finishWelcome = useCallback(() => {
    setWelcomeSeen(true);
    void saveFlags([[WELCOME_KEY, '1']]);
  }, []);

  const finishOnboarding = useCallback(() => {
    if (!uid) return;
    setAccount({ uid, onboarding: false, tour: true });
    void saveFlags([
      [onboardingKey(uid), 'done'],
      [tourKey(uid), 'pending'],
    ]);
  }, [uid]);

  const markTourSeen = useCallback(() => {
    if (uid) void saveFlags([[tourKey(uid), 'done']]);
  }, [uid]);

  const closeTour = useCallback(() => {
    if (uid) setAccount({ uid, onboarding: false, tour: false });
    markTourSeen();
  }, [uid, markTourSeen]);

  const replay = useCallback(() => {
    if (!uid) return;
    setAccount({ uid, onboarding: true, tour: false });
    void saveFlags([[onboardingKey(uid), 'pending']]);
  }, [uid]);

  const ready = welcomeSeen !== null && (uid === null || current !== null);
  const welcome = welcomeSeen === false;
  const onboarding = current?.onboarding ?? false;
  const tour = current?.tour ?? false;
  const value = useMemo<OnboardingValue>(
    () => ({ ready, welcome, onboarding, tour, finishWelcome, finishOnboarding, markTourSeen, closeTour, replay }),
    [ready, welcome, onboarding, tour, finishWelcome, finishOnboarding, markTourSeen, closeTour, replay],
  );

  return <OnboardingContext.Provider value={value}>{children}</OnboardingContext.Provider>;
}
