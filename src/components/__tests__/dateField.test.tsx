import { fireEvent, render, screen, userEvent } from '@testing-library/react-native';
import { useState } from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { copy } from '@/lib/copy';
import { darkColors, lightColors, ThemeProvider } from '@/theme';

import { DateField } from '../DateField';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@/lib/dates', () => ({ ...jest.requireActual('@/lib/dates'), todayLocalDate: () => '2026-12-23' }));
let mockScheme = 'light';
jest.mock('react-native/Libraries/Utilities/useColorScheme', () => ({ default: () => mockScheme }));

const onChange = jest.fn();

function Field({ mode, initial = null }: { mode: 'date' | 'time'; initial?: string | null }) {
  const [value, setValue] = useState(initial);
  return (
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 360, height: 640 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <ThemeProvider>
        <DateField
          mode={mode}
          label="Due"
          value={value}
          emptyText="None"
          clearLabel="Clear"
          onChange={(next) => {
            onChange(next);
            setValue(next);
          }}
        />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

const button = (name: string | RegExp) => screen.getByRole('button', { name });
const radio = (name: string) => screen.getByRole('radio', { name });

async function open(mode: 'date' | 'time', initial?: string) {
  const user = userEvent.setup();
  await render(<Field mode={mode} initial={initial} />);
  await user.press(button(/^Due, /));
  return user;
}

beforeEach(() => {
  onChange.mockClear();
  mockScheme = 'light';
});

describe('date picker', () => {
  it.each([
    [copy.picker.today, '2026-12-23'],
    [copy.picker.tomorrow, '2026-12-24'],
    [copy.picker.nextWeek, '2026-12-30'],
  ])('%s chip confirms %s', async (chip, expected) => {
    const user = await open('date');
    await user.press(button(chip));
    expect(onChange).not.toHaveBeenCalled();
    await user.press(button(copy.picker.confirm));
    expect(onChange).toHaveBeenCalledWith(expected);
  });

  it('picks a day in another month from the grid', async () => {
    const user = await open('date', '2026-12-31');
    await user.press(button(copy.calendar.nextMonth));
    expect(screen.getByText('January 2027')).toBeOnTheScreen();
    await user.press(button('Friday, January 15, 2027'));
    await user.press(button(copy.picker.confirm));
    expect(onChange).toHaveBeenCalledWith('2027-01-15');
  });

  it('forgets a cancelled choice', async () => {
    const user = await open('date', '2026-12-25');
    await user.press(button(copy.picker.tomorrow));
    await user.press(button(copy.action.cancel));
    expect(onChange).not.toHaveBeenCalled();
    await user.press(button(/^Due, /));
    expect(button('Friday, December 25, 2026')).toBeSelected();
  });

  it('stops at the last supported month', async () => {
    await open('date', '2100-12-31');
    expect(button(copy.calendar.nextMonth)).toBeDisabled();
  });
});

describe('time picker', () => {
  const hour = () => screen.getByLabelText(copy.picker.hour);
  const minute = () => screen.getByLabelText(copy.picker.minute);
  const ok = () => button(copy.picker.ok);

  it('starts at 9:00 AM and shows no labels', async () => {
    const user = await open('time');
    expect(screen.queryByText(copy.picker.hour)).toBeNull();
    expect(screen.queryByText(copy.picker.minute)).toBeNull();
    await user.press(ok());
    expect(onChange).toHaveBeenCalledWith('09:00');
  });

  it.each([
    ['09:00', '12', '05', 'AM', '00:05'],
    ['09:00', '12', '00', 'PM', '12:00'],
    ['00:30', '11', '59', 'PM', '23:59'],
    ['13:00', '8', '7', 'AM', '08:07'],
  ])('changes %s to %s:%s %s', async (initial, nextHour, nextMinute, period, expected) => {
    const user = await open('time', initial);
    await fireEvent.changeText(hour(), nextHour);
    await fireEvent.changeText(minute(), nextMinute);
    await user.press(radio(period));
    await user.press(ok());
    expect(onChange).toHaveBeenCalledWith(expected);
  });

  it.each(['0', '00', '13', '99', '123', 'a', '1a', '-1', '1.', ' '])('hour refuses %j', async (text) => {
    await open('time', '10:30');
    await fireEvent.changeText(hour(), text);
    expect(hour().props.value).toBe('10');
    expect(screen.getByText(copy.picker.hourHint)).toBeOnTheScreen();
    await fireEvent.changeText(hour(), '1');
    expect(screen.queryByText(copy.picker.hourHint)).toBeNull();
  });

  it.each(['60', '99', '123', 'a', '5a', '-5', ' '])('minute refuses %j', async (text) => {
    await open('time', '10:30');
    await fireEvent.changeText(minute(), text);
    expect(minute().props.value).toBe('30');
    expect(screen.getByText(copy.picker.minuteHint)).toBeOnTheScreen();
  });

  it.each(['00', '01', '09', '10', '20', '30', '40', '50', '59'])('minute accepts %s', async (text) => {
    await open('time', '10:30');
    await fireEvent.changeText(minute(), text);
    expect(minute().props.value).toBe(text);
  });

  it('adds the leading zero when the minute box is left', async () => {
    await open('time', '10:30');
    await fireEvent.changeText(minute(), '5');
    await fireEvent(minute(), 'blur');
    expect(minute().props.value).toBe('05');
  });

  it('keeps the numbers when AM/PM changes', async () => {
    const user = await open('time', '10:07');
    await user.press(radio(copy.picker.pm));
    expect([hour().props.value, minute().props.value]).toEqual(['10', '07']);
    expect(radio(copy.picker.pm)).toBeSelected();
  });

  it.each([hour, minute])('blocks OK while a box is empty', async (box) => {
    const user = await open('time', '10:30');
    await fireEvent.changeText(box(), '');
    expect(ok()).toBeDisabled();
    await user.press(ok());
    expect(onChange).not.toHaveBeenCalled();
  });

  it.each([
    ['light', lightColors],
    ['dark', darkColors],
  ])('uses the %s palette', async (scheme, colors) => {
    mockScheme = scheme;
    await open('time', '09:00');
    expect(StyleSheet.flatten(radio(copy.picker.am).props.style).backgroundColor).toBe(colors.accent);
    expect(StyleSheet.flatten(hour().props.style).color).toBe(colors.text);
  });
});
