import { Stack } from 'expo-router';

import { useOnboarding } from '@/features/onboarding/OnboardingProvider';
import { useTheme } from '@/theme';

export const unstable_settings = { initialRouteName: 'sign-in' };

export default function AuthLayout() {
  const { colors } = useTheme();
  const { welcome } = useOnboarding();
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.authBg },
        animation: 'fade',
      }}
    >
      <Stack.Protected guard={!welcome} redirectTo="welcome">
        <Stack.Screen name="sign-in" />
        <Stack.Screen name="register" />
        <Stack.Screen name="forgot-password" />
      </Stack.Protected>
      <Stack.Protected guard={welcome} redirectTo="sign-in">
        <Stack.Screen name="welcome" />
      </Stack.Protected>
    </Stack>
  );
}
