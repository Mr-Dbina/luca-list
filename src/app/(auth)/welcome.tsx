import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, useAnimatedValue, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Luca, type LucaHandle, type LucaPose } from '@/components';
import { useReduceMotion } from '@/components/luca/useReduceMotion';
import { AppText } from '@/components/ui';
import { useOnboarding } from '@/features/onboarding/OnboardingProvider';
import { copy } from '@/lib/copy';
import { spacing, useTheme } from '@/theme';

type Stage = 'asleep' | 'firstRub' | 'dozed' | 'secondRub' | 'happy' | 'run' | 'peek' | 'leave';

const POSE: Record<Stage, LucaPose> = {
  asleep: 'sleep',
  firstRub: 'rub',
  dozed: 'sleep',
  secondRub: 'rub',
  happy: 'happy',
  run: 'happy',
  peek: 'tilt',
  leave: 'tilt',
};

const RUB_MS = 1750;
const HAPPY_MS = 1350;

// SCR-18. Shown once per install, before Sign in: two taps wake Luca.
export default function WelcomeScreen() {
  const { colors } = useTheme();
  const { finishWelcome } = useOnboarding();
  const window = useWindowDimensions();
  const reduced = useReduceMotion();
  const [stage, setStage] = useState<Stage>('asleep');
  const luca = useRef<LucaHandle>(null);
  const slide = useAnimatedValue(0);

  const width = window.width;
  const sitting = Math.min(width * 0.74, window.height * 0.5);
  const size = POSE[stage] === 'sleep' ? Math.min(width * 0.92, sitting * 1.24) : sitting;

  const slideTo = useCallback(
    (toValue: number, duration: number, easing: (value: number) => number) =>
      Animated.timing(slide, { toValue, duration, easing, useNativeDriver: true }),
    [slide],
  );

  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    let motion: Animated.CompositeAnimation | null = null;
    const after = (ms: number, work: () => void) => timers.push(setTimeout(work, ms));
    const then = (animation: Animated.CompositeAnimation, work: () => void) => {
      motion = animation;
      animation.start(({ finished }) => {
        if (finished) work();
      });
    };
    const quick = Easing.in(Easing.ease);
    const soft = Easing.out(Easing.ease);

    if (stage === 'firstRub' || stage === 'secondRub') {
      luca.current?.rubEye();
      after(RUB_MS, () => setStage(stage === 'firstRub' ? 'dozed' : 'happy'));
    } else if (stage === 'happy') {
      luca.current?.bounce(3);
      after(HAPPY_MS, () => setStage('run'));
    } else if (stage === 'run') {
      then(Animated.sequence([slideTo(width * 0.09, 120, soft), slideTo(-width * 1.1, 360, quick)]), () =>
        setStage('peek'),
      );
    } else if (stage === 'peek') {
      // About half of him shows at the left edge.
      const edge = -width * 0.5;
      // The pause lets the new pose load and swap in while he is off screen.
      then(
        Animated.sequence([Animated.delay(300), slideTo(edge + width * 0.04, 290, soft), slideTo(edge, 130, soft)]),
        () => {
          luca.current?.blink();
          luca.current?.ears();
          after(950, () => setStage('leave'));
        },
      );
    } else if (stage === 'leave') {
      then(slideTo(-width * 1.1, 260, quick), finishWelcome);
    }
    return () => {
      timers.forEach(clearTimeout);
      motion?.stop();
    };
  }, [stage, width, slideTo, finishWelcome]);

  const waiting = stage === 'asleep' || stage === 'dozed';
  const hint = stage === 'asleep' ? copy.welcome.asleep : stage === 'dozed' ? copy.welcome.dozed : '';

  const wake = () => {
    if (!waiting) return;
    if (reduced !== false) finishWelcome();
    else setStage(stage === 'asleep' ? 'firstRub' : 'secondRub');
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      <Pressable
        accessible
        accessibilityRole="button"
        accessibilityLabel={copy.welcome.label}
        accessibilityHint={hint || undefined}
        accessibilityState={{ busy: !waiting }}
        onPress={wake}
        style={styles.area}
      >
        <Animated.View pointerEvents="none" style={{ transform: [{ translateX: slide }] }}>
          <Luca ref={luca} pose={POSE[stage]} size={size} />
        </Animated.View>
        <AppText variant="body" muted accessibilityLiveRegion="polite" style={styles.hint}>
          {hint}
        </AppText>
      </Pressable>
      <View style={styles.top} pointerEvents="box-none">
        <Pressable accessibilityRole="button" onPress={finishWelcome} style={styles.skip}>
          <AppText variant="label" color={colors.accent}>
            {copy.onboarding.skip}
          </AppText>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, overflow: 'hidden' },
  area: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.xxl },
  hint: { minHeight: 24, textAlign: 'center' },
  top: { position: 'absolute', top: 0, left: 0, right: 0, alignItems: 'flex-end', padding: spacing.lg, paddingTop: 48 },
  skip: { minWidth: 64, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
