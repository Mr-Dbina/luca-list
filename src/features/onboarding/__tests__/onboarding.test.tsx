import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import WelcomeScreen from '@/app/(auth)/welcome';
import OnboardingScreen from '@/app/onboarding';
import { copy, fmt } from '@/lib/copy';
import { ThemeProvider } from '@/theme';

import { TodayTour } from '../TodayTour';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('expo-router', () => ({ useFocusEffect: () => {} }));
jest.mock('@/features/auth/AuthProvider', () => ({
  useAuth: () => ({ user: { uid: 'alice' }, profile: { displayName: 'Alice Doe' } }),
}));
const mockCreateTask = jest.fn();
jest.mock('@/features/tasks/taskService', () => ({ createTask: (...args: unknown[]) => mockCreateTask(...args) }));
jest.mock('@/lib/dates', () => ({ ...jest.requireActual('@/lib/dates'), todayLocalDate: () => '2026-12-31' }));
const mockFlags = {
  finishWelcome: jest.fn(),
  finishOnboarding: jest.fn(),
  markTourSeen: jest.fn(),
  closeTour: jest.fn(),
};
jest.mock('@/features/onboarding/OnboardingProvider', () => ({ useOnboarding: () => mockFlags }));

const text = copy.onboarding;
const show = (ui: React.ReactElement) =>
  render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 360, height: 640 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <ThemeProvider>{ui}</ThemeProvider>
    </SafeAreaProvider>,
  );
const press = (label: string) => fireEvent.press(screen.getByText(label));
const wait = (ms: number) => act(async () => jest.advanceTimersByTime(ms));
const reduceMotion = (on: boolean) => jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(on);

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  reduceMotion(false);
});
afterEach(() => jest.useRealTimers());

async function openLastStep() {
  await show(<OnboardingScreen />);
  await press(text.hello.next);
  await press(text.capture.next);
  await press(text.steps.next);
}

describe('Welcome', () => {
  it('takes two taps with motion on', async () => {
    await show(<WelcomeScreen />);
    await fireEvent.press(screen.getByLabelText(copy.welcome.label));
    await wait(1800);
    expect(screen.getByText(copy.welcome.dozed)).toBeOnTheScreen();
    expect(mockFlags.finishWelcome).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByLabelText(copy.welcome.label));
    await wait(1800);
    expect(screen.queryByText(copy.welcome.dozed)).toBeNull();
  });

  it('opens on the first tap with Reduce Motion', async () => {
    reduceMotion(true);
    await show(<WelcomeScreen />);
    await fireEvent.press(screen.getByLabelText(copy.welcome.label));
    expect(mockFlags.finishWelcome).toHaveBeenCalledTimes(1);
  });
});

describe('Onboarding', () => {
  it('greets by first name and shows progress', async () => {
    await show(<OnboardingScreen />);
    expect(screen.getByText(fmt(text.hello.title, { name: 'Alice' }))).toBeOnTheScreen();
    expect(screen.getByLabelText('Step 1 of 4')).toBeOnTheScreen();
    await press(text.hello.next);
    expect(screen.getByLabelText('Step 2 of 4')).toBeOnTheScreen();
  });

  it.each([0, 1, 2, 3])('can be skipped after %i steps', async (steps) => {
    await show(<OnboardingScreen />);
    for (const label of [text.hello.next, text.capture.next, text.steps.next].slice(0, steps)) await press(label);
    await press(text.skip);
    expect(mockFlags.finishOnboarding).toHaveBeenCalledTimes(1);
  });

  it('rejects an empty title and saves nothing', async () => {
    await openLastStep();
    await press(text.first.save);
    expect(mockCreateTask).not.toHaveBeenCalled();
    expect(screen.getByText(copy.task.titleRequired)).toBeOnTheScreen();
  });

  it('saves one real task for today, even on a double tap', async () => {
    let done: () => void = () => {};
    mockCreateTask.mockReturnValue(new Promise<void>((resolve) => (done = resolve)));
    await openLastStep();
    await fireEvent.changeText(screen.getByLabelText(text.first.field), '  Plan the week ');
    const save = screen.getByText(text.first.save);
    await fireEvent.press(save);
    await fireEvent.press(save);
    expect(mockCreateTask).toHaveBeenCalledTimes(1);
    expect(mockCreateTask).toHaveBeenCalledWith('alice', { title: 'Plan the week', dueDate: '2026-12-31' });
    await act(async () => done());
    expect(screen.getByText(text.saved.title)).toBeOnTheScreen();
    await press(text.saved.next);
    expect(mockFlags.finishOnboarding).toHaveBeenCalledTimes(1);
  });

  it('keeps the title when saving fails', async () => {
    mockCreateTask.mockRejectedValue(new Error('offline'));
    await openLastStep();
    await fireEvent.changeText(screen.getByLabelText(text.first.field), 'Plan');
    await press(text.first.save);
    expect(screen.getByText(copy.task.saveFailed)).toBeOnTheScreen();
    expect(screen.getByLabelText(text.first.field).props.value).toBe('Plan');
  });
});

describe('Today tour', () => {
  it('walks through four tips, then counts as seen', async () => {
    await show(<TodayTour ticked={false} />);
    for (const tip of copy.tour.tips.slice(0, 3)) {
      expect(screen.getByText(tip)).toBeOnTheScreen();
      expect(mockFlags.markTourSeen).not.toHaveBeenCalled();
      await press(copy.tour.next);
    }
    expect(screen.getByText(copy.tour.tips[3])).toBeOnTheScreen();
    expect(screen.queryByText(copy.tour.next)).toBeNull();
    expect(mockFlags.markTourSeen).toHaveBeenCalled();
  });

  it('bows when a task is ticked, and closes', async () => {
    await show(<TodayTour ticked />);
    expect(screen.getByText(copy.tour.ticked)).toBeOnTheScreen();
    await fireEvent.press(screen.getByLabelText(copy.tour.close));
    expect(mockFlags.closeTour).toHaveBeenCalledTimes(1);
  });
});
