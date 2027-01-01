import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo, Animated, AppState, Text } from 'react-native';

import { Luca, LucaPeekCard } from '@/components';
import { lucaLayers, lucaPoses, type LucaPose } from '@/components/luca/lucaRig';

let mockBlur = () => {};
jest.mock('expo-router', () => ({
  useFocusEffect: (callback: () => () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- jest.mock factories cannot close over imports
    const { useEffect } = require('react');
    useEffect(() => {
      mockBlur = callback();
      return mockBlur;
    }, [callback]);
  },
}));

const poses = Object.keys(lucaPoses) as LucaPose[];
const images = () => screen.root!.queryAll((node) => node.type === 'Image');
const loadAll = () =>
  act(async () => {
    images().forEach((image) => image.props.onLoadEnd?.());
  });
const reduceMotion = (on: boolean) => jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(on);

beforeEach(() => {
  jest.useFakeTimers();
  reduceMotion(false);
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

it.each(poses)('draws every layer of %s', async (pose) => {
  await render(<Luca pose={pose} size={200} />);
  const rig = lucaPoses[pose] as Record<string, unknown>;
  const sources = images().map((image) => image.props.source);
  for (const part of ['body', 'tail', 'prop', 'paw']) {
    const layer = rig[part] as keyof typeof lucaLayers | undefined;
    if (layer) expect(sources).toContainEqual(lucaLayers[layer]);
  }
  expect(sources).toContainEqual(lucaLayers['head-head']);
});

it('is hidden from screen readers unless it has a label', async () => {
  await render(<Luca pose="sit" size={100} testID="luca" />);
  expect(screen.queryByTestId('luca')).toBeNull();
  expect(screen.getByTestId('luca', { includeHiddenElements: true })).toBeTruthy();
  await screen.rerender(<Luca pose="sit" size={100} testID="luca" accessibilityLabel="Luca dog" />);
  expect(screen.getByLabelText('Luca dog')).toBeOnTheScreen();
});

it('keeps the old pose until the new one has loaded', async () => {
  await render(<Luca pose="sit" size={100} />);
  await loadAll();
  const has = (layer: keyof typeof lucaLayers) =>
    images().some((image) => JSON.stringify(image.props.source) === JSON.stringify(lucaLayers[layer]));
  await screen.rerender(<Luca pose="toys" size={120} />);
  await act(async () => jest.advanceTimersByTime(1000));
  expect(has('sit-body')).toBe(true);
  await loadAll();
  await act(async () => jest.advanceTimersByTime(1000));
  expect(has('sit-body')).toBe(false);
  expect(has('toys-body')).toBe(true);
});

it('starts no idle or looping animation with Reduce Motion on', async () => {
  reduceMotion(true);
  const loop = jest.spyOn(Animated, 'loop');
  await render(<Luca pose="sleep" size={100} />);
  await screen.rerender(<Luca pose="sit" size={100} testID="luca" accessibilityLabel="Luca dog" />);
  await loadAll();
  await fireEvent.press(screen.getByTestId('luca'));
  await act(async () => jest.advanceTimersByTime(20_000));
  expect(loop).not.toHaveBeenCalled();
});

it('breathes only while asleep, in front, and focused', async () => {
  const stop = jest.fn();
  const loop = jest.spyOn(Animated, 'loop').mockReturnValue({ start: jest.fn(), stop, reset: jest.fn() } as never);
  await render(<Luca pose="sleep" size={100} />);
  expect(loop).toHaveBeenCalledTimes(1);
  await act(async () => mockBlur());
  expect(stop).toHaveBeenCalledTimes(1);
});

it('stops idling in the background and clears its timers on unmount', async () => {
  let change: (state: string) => void = () => {};
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, handler) => {
    change = handler as never;
    return { remove: () => {} };
  });
  const blink = jest.spyOn(Animated, 'sequence');
  const blinks = async () => {
    blink.mockClear();
    await act(async () => jest.advanceTimersByTime(10_000));
    return blink.mock.calls.length;
  };
  await render(<Luca pose="sit" size={100} />);
  await loadAll();
  expect(await blinks()).toBeGreaterThan(0);
  await act(async () => change('background'));
  expect(await blinks()).toBe(0);
  await act(async () => change('active'));
  expect(await blinks()).toBeGreaterThan(0);
  await screen.unmount();
  expect(await blinks()).toBe(0);
  // The test renderer itself leaves one timer, even for a plain View.
  expect(jest.getTimerCount()).toBeLessThanOrEqual(1);
});

it('wraps a real card between his body and his paws', async () => {
  await render(
    <LucaPeekCard size={200}>
      <Text>Card</Text>
    </LucaPeekCard>,
  );
  expect(screen.getByText('Card')).toBeOnTheScreen();
  const paws = images().filter(
    (image) => JSON.stringify(image.props.source) === JSON.stringify(lucaLayers['peek-paw']),
  );
  expect(paws).toHaveLength(1);
});
