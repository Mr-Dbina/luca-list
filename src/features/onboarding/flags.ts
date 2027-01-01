import AsyncStorage from '@react-native-async-storage/async-storage';

export const WELCOME_KEY = 'syncore.welcomeSeen';
export const onboardingKey = (uid: string) => `syncore.onboarding.${uid}`;
export const tourKey = (uid: string) => `syncore.tour.${uid}`;

export interface AccountFlags {
  onboarding: boolean;
  tour: boolean;
}

// Every read falls back to "nothing to show", so broken storage can never keep someone out of the app.
export async function readWelcomeSeen(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(WELCOME_KEY)) !== null;
  } catch {
    return true;
  }
}

export async function readAccountFlags(uid: string): Promise<AccountFlags> {
  try {
    const [[, onboarding], [, tour]] = await AsyncStorage.multiGet([onboardingKey(uid), tourKey(uid)]);
    return { onboarding: onboarding === 'pending', tour: tour === 'pending' };
  } catch {
    return { onboarding: false, tour: false };
  }
}

export async function saveFlags(flags: [key: string, value: string][]): Promise<void> {
  try {
    await AsyncStorage.multiSet(flags);
  } catch {
    // The choice still holds until the app restarts.
  }
}

export async function removeAccountFlags(uid: string): Promise<void> {
  try {
    await AsyncStorage.multiRemove([onboardingKey(uid), tourKey(uid)]);
  } catch {
    // Two leftover flags must not stop an account from being deleted.
  }
}
