import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import {
  Animated,
  BackHandler,
  Easing,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  useAnimatedValue,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Luca, LucaPeekCard, type LucaHandle, type LucaPose } from '@/components';
import { useReduceMotion } from '@/components/luca/useReduceMotion';
import { AppButton, AppText, Card, TextField } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { useOnboarding } from '@/features/onboarding/OnboardingProvider';
import { validateTaskInput } from '@/features/tasks/taskRules';
import { createTask } from '@/features/tasks/taskService';
import { copy, copyText, fmt } from '@/lib/copy';
import { todayLocalDate } from '@/lib/dates';
import { radius, spacing, useTheme } from '@/theme';

const text = copy.onboarding;
const STEPS = [1, 2, 3, 4];
const MAX_LUCA = 340;

interface StageSize {
  width: number;
  height: number;
}

// Runs `scene` once Reduce Motion is known. Every timer it starts is cleared when the step closes.
function useScene(scene: (after: (ms: number, work: () => void) => void, reduced: boolean) => void) {
  const reduced = useReduceMotion();
  useEffect(() => {
    if (reduced === null) return;
    const timers: ReturnType<typeof setTimeout>[] = [];
    scene((ms, work) => timers.push(setTimeout(work, ms)), reduced);
    return () => timers.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a scene plays once per step
  }, [reduced]);
}

// Fills the space the text leaves, and tells its child how much that is.
function Stage({ children }: { children: (size: StageSize) => ReactNode }) {
  const [size, setSize] = useState<StageSize>({ width: 0, height: 0 });
  return (
    <View
      testID="luca-stage"
      style={styles.stage}
      onLayout={({ nativeEvent: { layout } }) => setSize({ width: layout.width, height: layout.height })}
    >
      {size.width > 0 ? children(size) : null}
    </View>
  );
}

function Titles({ title, body }: { title: string; body: string }) {
  return (
    <View style={styles.titles}>
      <AppText variant="h1" accessibilityRole="header">
        {title}
      </AppText>
      <AppText variant="body" muted>
        {body}
      </AppText>
    </View>
  );
}

const fit = ({ width, height }: StageSize, share = 1) => Math.min(width * share, height, MAX_LUCA);

function Hello({ name }: { name: string }) {
  const luca = useRef<LucaHandle>(null);
  const [pose, setPose] = useState<LucaPose>('paw');
  useScene((after) => {
    after(350, () => {
      luca.current?.shakePaw();
      luca.current?.wag(6);
    });
    after(2050, () => setPose('sit'));
    after(2150, () => luca.current?.wag(4));
    after(2750, () => luca.current?.blink());
  });
  return (
    <>
      <Card>
        <Titles title={name ? fmt(text.hello.title, { name }) : text.hello.titleNoName} body={text.hello.body} />
      </Card>
      <Stage>
        {(size) => (
          <Luca
            ref={luca}
            pose={pose}
            size={fit(size)}
            onPress={pose === 'paw' ? () => luca.current?.shakePaw() : undefined}
          />
        )}
      </Stage>
    </>
  );
}

function Capture() {
  const luca = useRef<LucaHandle>(null);
  const slide = useAnimatedValue(1);
  useScene((after, reduced) => {
    if (reduced) {
      slide.setValue(0);
      return;
    }
    const to = (toValue: number, duration: number) =>
      Animated.timing(slide, { toValue, duration, easing: Easing.out(Easing.ease), useNativeDriver: true });
    Animated.sequence([to(-0.04, 340), to(0, 140)]).start();
    after(520, () => {
      luca.current?.nod(-7);
      luca.current?.wag(6);
    });
  });
  return (
    <>
      <Stage>
        {(size) => (
          <Animated.View style={{ transform: [{ translateX: Animated.multiply(slide, size.width * 1.1) }] }}>
            <Luca ref={luca} pose="pencil" size={fit(size)} />
          </Animated.View>
        )}
      </Stage>
      <Titles title={text.capture.title} body={text.capture.body} />
    </>
  );
}

function SampleStep({ label, shown, reduced }: { label: string; shown: boolean; reduced: boolean }) {
  const { colors } = useTheme();
  const progress = useAnimatedValue(0);
  useEffect(() => {
    if (!shown) return;
    const fade = Animated.timing(progress, { toValue: 1, duration: reduced ? 120 : 250, useNativeDriver: true });
    fade.start();
    return () => fade.stop();
  }, [shown, reduced, progress]);
  return (
    <Animated.View
      style={[
        styles.sample,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          opacity: progress,
          transform: reduced ? [] : [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }],
        },
      ]}
    >
      <View style={[styles.box, { borderColor: colors.borderStrong }]} />
      <AppText variant="body" style={styles.flex}>
        {label}
      </AppText>
    </Animated.View>
  );
}

function Breakdown() {
  const luca = useRef<LucaHandle>(null);
  const walk = useAnimatedValue(1);
  const reduced = useReduceMotion() !== false;
  const [count, setCount] = useState(0);
  const [pose, setPose] = useState<LucaPose>('sniff');
  useScene((after, still) => {
    if (still) walk.setValue(0);
    else {
      Animated.timing(walk, {
        toValue: 0,
        duration: 1500,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      }).start();
      luca.current?.wag(8);
    }
    text.steps.items.forEach((_, index) =>
      after(480 * (index + 1), () => {
        setCount(index + 1);
        luca.current?.nod(3);
      }),
    );
    after(1940, () => setPose('happy'));
    after(2000, () => luca.current?.bounce(2));
    after(3500, () => setPose('stand'));
  });
  return (
    <>
      <Titles title={text.steps.title} body={text.steps.body} />
      <AppText variant="label">{text.steps.sample}</AppText>
      <View style={styles.samples}>
        {text.steps.items.map((label, index) => (
          <SampleStep key={label} label={label} shown={index < count} reduced={reduced} />
        ))}
      </View>
      <Stage>
        {(size) => (
          <Animated.View style={{ transform: [{ translateX: Animated.multiply(walk, size.width) }] }}>
            <Luca ref={luca} pose={pose} size={pose === 'sniff' ? fit(size, 0.78) : fit(size, 0.78) / 1.2} />
          </Animated.View>
        )}
      </Stage>
    </>
  );
}

// The peeking head and the gap to the title need this much of his full size above the card.
const PEEK_SHARE = 0.5;
const MIN_PEEK = 110;

function FirstTask({
  title,
  error,
  saving,
  onChange,
  onSubmit,
}: {
  title: string;
  error: string | null;
  saving: boolean;
  onChange: (title: string) => void;
  onSubmit: () => void;
}) {
  const luca = useRef<LucaHandle>(null);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const typed = useRef(0);
  const [room, setRoom] = useState<StageSize>({ width: 0, height: 0 });
  const [fixed, setFixed] = useState(0);
  const [cardHeight, setCardHeight] = useState(0);
  const free = (room.height - fixed - cardHeight - spacing.lg) / PEEK_SHARE;
  const size = Math.min(room.width * 0.88, MAX_LUCA, free);

  return (
    <ScrollView
      ref={scroll}
      testID="first-task"
      style={styles.flex}
      contentContainerStyle={styles.first}
      keyboardShouldPersistTaps="handled"
      onLayout={({ nativeEvent: { layout } }) => setRoom({ width: layout.width, height: layout.height })}
      // With the keyboard open the field is the part that must stay in view.
      onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}
    >
      <View onLayout={({ nativeEvent: { layout } }) => setFixed(layout.height)}>
        <Titles title={text.first.title} body={text.first.body} />
      </View>
      <LucaPeekCard ref={luca} size={size >= MIN_PEEK ? size : 0}>
        <View onLayout={({ nativeEvent: { layout } }) => setCardHeight(layout.height)}>
          <Card>
            <TextField
              label={text.first.field}
              value={title}
              maxLength={120}
              error={error}
              disabled={saving}
              onChangeText={(next) => {
                typed.current += 1;
                if (typed.current % 2 === 1) luca.current?.ears();
                else luca.current?.nod(typed.current % 4 === 0 ? 5 : -5);
                onChange(next);
              }}
              inputProps={{ placeholder: text.first.placeholder, returnKeyType: 'done', onSubmitEditing: onSubmit }}
            />
          </Card>
        </View>
      </LucaPeekCard>
    </ScrollView>
  );
}

function Saved({ title }: { title: string }) {
  const { colors } = useTheme();
  const luca = useRef<LucaHandle>(null);
  useScene((after) => {
    luca.current?.wag(8);
    after(300, () => luca.current?.shakePaw());
  });
  return (
    <>
      <Titles title={text.saved.title} body={text.saved.body} />
      <Stage>
        {(size) => (
          <Luca
            ref={luca}
            pose="paw"
            size={fit(size)}
            accessibilityLabel={text.saved.paw}
            onPress={() => luca.current?.shakePaw()}
          />
        )}
      </Stage>
      <Card style={styles.savedCard}>
        <Ionicons name="checkmark-circle" size={24} color={colors.success} />
        <View style={styles.flex}>
          <AppText variant="h3" numberOfLines={2}>
            {title}
          </AppText>
          <AppText variant="bodySmall" muted>
            {text.saved.note}
          </AppText>
        </View>
      </Card>
    </>
  );
}

// SCR-19. Four steps for a new account; the last one saves a real task.
export default function OnboardingScreen() {
  const { colors } = useTheme();
  const { user, profile } = useAuth();
  const { finishOnboarding } = useOnboarding();
  const [step, setStep] = useState(1);
  const [title, setTitle] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const busy = useRef(false);
  const name = (profile?.displayName ?? '').trim().split(/\s+/)[0] ?? '';

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      // On the first step Android closes the app; the introduction is still pending next time.
      if (step === 1) return false;
      if (saved) finishOnboarding();
      else if (!busy.current) setStep(step - 1);
      return true;
    });
    return () => subscription.remove();
  }, [step, saved, finishOnboarding]);

  const save = async () => {
    if (!user || busy.current) return;
    const input = { title: title.trim(), dueDate: todayLocalDate() };
    const issue = validateTaskInput(input);
    if (issue) {
      setError(copyText(issue));
      return;
    }
    busy.current = true;
    setSaving(true);
    setError(null);
    try {
      await createTask(user.uid, input);
      setSaved(true);
    } catch {
      setError(copy.task.saveFailed);
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };

  const next = () => setStep(step + 1);
  let body: ReactNode;
  let button: { label: string; onPress: () => void };
  if (step === 1) {
    body = <Hello name={name} />;
    button = { label: text.hello.next, onPress: next };
  } else if (step === 2) {
    body = <Capture />;
    button = { label: text.capture.next, onPress: next };
  } else if (step === 3) {
    body = <Breakdown />;
    button = { label: text.steps.next, onPress: next };
  } else if (saved) {
    body = <Saved title={title.trim()} />;
    button = { label: text.saved.next, onPress: finishOnboarding };
  } else {
    body = (
      <FirstTask
        title={title}
        error={error}
        saving={saving}
        onChange={(value) => {
          setTitle(value);
          setError(null);
        }}
        onSubmit={() => void save()}
      />
    );
    button = { label: text.first.save, onPress: () => void save() };
  }

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: colors.bg }]}>
      <KeyboardAvoidingView behavior="padding" style={styles.flex}>
        <View style={styles.header}>
          <View
            accessible
            accessibilityLabel={fmt(text.step, { n: step })}
            accessibilityLiveRegion="polite"
            style={styles.segments}
          >
            {STEPS.map((n) => (
              <View key={n} style={[styles.segment, { backgroundColor: n <= step ? colors.accent : colors.border }]} />
            ))}
          </View>
          <Pressable accessibilityRole="button" disabled={saving} onPress={finishOnboarding} style={styles.skip}>
            <AppText variant="label" color={colors.accent}>
              {text.skip}
            </AppText>
          </Pressable>
        </View>
        <View key={saved ? 'saved' : step} style={styles.body}>
          {body}
        </View>
        <View style={styles.footer}>
          <AppButton label={button.label} onPress={button.onPress} pending={saving} />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingLeft: spacing.lg },
  segments: { flex: 1, flexDirection: 'row', gap: spacing.xs },
  segment: { flex: 1, height: 4, borderRadius: radius.pill },
  skip: { minWidth: 64, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, paddingHorizontal: spacing.lg, paddingTop: spacing.lg, gap: spacing.md, overflow: 'hidden' },
  stage: { flex: 1, alignItems: 'center', justifyContent: 'flex-end' },
  titles: { gap: spacing.sm },
  samples: { gap: spacing.sm },
  sample: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 48,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  box: { width: 24, height: 24, borderRadius: radius.sm, borderWidth: 2 },
  first: { flexGrow: 1, justifyContent: 'space-between', gap: spacing.lg },
  savedCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  footer: { padding: spacing.lg },
});
