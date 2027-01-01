import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppButton, AppText, SegmentedControl, TextField } from '@/components/ui';
import { copy } from '@/lib/copy';
import { radius, spacing, useTheme } from '@/theme';
import type { RepeatUnit, TaskRepeat } from '@/types/domain';

import { parseRepeat, toRepeat, WEEK_ORDER, weekdayLabel } from './taskRules';

const text = copy.task.repeatCustom;

const KINDS = [
  { value: 'every' as const, label: text.every },
  { value: 'days' as const, label: text.days },
];
const UNITS = (['day', 'week', 'month', 'year'] as RepeatUnit[]).map((value) => ({ value, label: text.units[value] }));

// The body of the Repeat sheet while a custom repeat is being set.
export function CustomRepeat({
  repeat,
  onBack,
  onDone,
}: {
  repeat: TaskRepeat | null;
  onBack: () => void;
  onDone: (repeat: TaskRepeat) => void;
}) {
  const { colors } = useTheme();
  const [saved] = useState(() => parseRepeat(repeat));
  const savedDays = saved && 'days' in saved ? saved.days : null;
  const savedEvery = saved && 'unit' in saved ? saved : { count: 2, unit: 'day' as const };
  const [kind, setKind] = useState<'every' | 'days'>(savedDays ? 'days' : 'every');
  const [count, setCount] = useState(String(savedEvery.count));
  const [unit, setUnit] = useState<RepeatUnit>(savedEvery.unit);
  const [days, setDays] = useState<number[]>(savedDays ?? []);

  const toggle = (day: number) =>
    setDays((current) => (current.includes(day) ? current.filter((item) => item !== day) : [...current, day]));

  return (
    <>
      <SegmentedControl label={text.kind} options={KINDS} value={kind} onChange={setKind} />
      {kind === 'every' ? (
        <>
          <TextField
            label={text.count}
            value={count}
            // Anything but 1 to 99 is refused and the last valid number stays.
            onChangeText={(next) => {
              if (/^([1-9]\d?)?$/.test(next)) setCount(next);
            }}
            maxLength={3}
            counterFrom={4}
            helper={text.countHelp}
            inputProps={{ keyboardType: 'number-pad', selectTextOnFocus: true }}
          />
          <SegmentedControl label={text.unit} options={UNITS} value={unit} onChange={setUnit} />
        </>
      ) : (
        <View style={styles.field}>
          <AppText variant="label">{text.pickDays}</AppText>
          <View style={styles.row}>
            {WEEK_ORDER.map((day) => {
              const checked = days.includes(day);
              return (
                <Pressable
                  key={day}
                  accessibilityRole="checkbox"
                  accessibilityLabel={weekdayLabel(day)}
                  accessibilityState={{ checked }}
                  onPress={() => toggle(day)}
                  style={[
                    styles.day,
                    {
                      backgroundColor: checked ? colors.accent : colors.surface,
                      borderColor: checked ? colors.accent : colors.borderStrong,
                    },
                  ]}
                >
                  <AppText
                    variant="caption"
                    numberOfLines={1}
                    maxFontSizeMultiplier={1.2}
                    color={checked ? colors.onAccent : colors.text}
                  >
                    {weekdayLabel(day)}
                  </AppText>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}
      <View style={styles.row}>
        <AppButton label={text.back} variant="secondary" onPress={onBack} style={styles.flex} />
        <AppButton
          label={copy.action.done}
          disabled={kind === 'every' ? !count : days.length === 0}
          onPress={() => onDone(toRepeat(kind === 'every' ? { count: Number(count), unit } : { days }))}
          style={styles.flex}
        />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  field: { gap: spacing.sm },
  row: { flexDirection: 'row', gap: spacing.xs + 2 },
  day: {
    flex: 1,
    minHeight: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
