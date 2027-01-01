import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { buildMonthGrid, shiftMonth } from '@/features/tasks/taskLists';
import { copy } from '@/lib/copy';
import {
  addDays,
  formatDueDate,
  isValidDateString,
  monthRange,
  pad2,
  parseLocalDate,
  todayLocalDate,
  WEEKDAYS,
} from '@/lib/dates';
import { radius, spacing, textStyles, useTheme } from '@/theme';

import { BottomSheet } from './overlays';
import { AppButton, AppText, FilterChip, IconButton } from './ui';

interface PickerSheetProps {
  visible: boolean;
  title: string;
  value: string | null;
  onCancel: () => void;
  onConfirm: (value: string) => void;
}

function PickerFooter({ onCancel, onConfirm }: { onCancel: () => void; onConfirm: () => void }) {
  return (
    <View style={styles.footer}>
      <AppButton label={copy.action.cancel} variant="secondary" onPress={onCancel} style={styles.flex} />
      <AppButton label={copy.picker.confirm} onPress={onConfirm} style={styles.flex} />
    </View>
  );
}

export function DatePickerSheet({ visible, title, value, onCancel, onConfirm }: PickerSheetProps) {
  const { colors } = useTheme();
  const today = todayLocalDate();
  const [draft, setDraft] = useState(value ?? today);
  const [month, setMonth] = useState(() => {
    const date = parseLocalDate(value ?? today);
    return { year: date.getFullYear(), monthIndex: date.getMonth() };
  });
  const pick = (date: string) => {
    const parsed = parseLocalDate(date);
    setDraft(date);
    setMonth({ year: parsed.getFullYear(), monthIndex: parsed.getMonth() });
  };
  const previous = shiftMonth(month.year, month.monthIndex, -1);
  const next = shiftMonth(month.year, month.monthIndex, 1);
  const allowed = (target: typeof month) => isValidDateString(monthRange(target.year, target.monthIndex).firstDay);
  const chips = [
    { label: copy.picker.today, date: today },
    { label: copy.picker.tomorrow, date: addDays(today, 1) },
    { label: copy.picker.nextWeek, date: addDays(today, 7) },
  ];

  return (
    <BottomSheet
      visible={visible}
      title={title}
      onDismiss={onCancel}
      footer={<PickerFooter onCancel={onCancel} onConfirm={() => onConfirm(draft)} />}
    >
      <View style={styles.chips}>
        {chips.map((chip) => (
          <FilterChip
            key={chip.label}
            label={chip.label}
            selected={draft === chip.date}
            onPress={() => pick(chip.date)}
          />
        ))}
      </View>
      <View style={[styles.panel, { backgroundColor: colors.surface2 }]}>
        <View style={styles.monthBar}>
          <IconButton
            icon="chevron-back"
            label={copy.calendar.prevMonth}
            disabled={!allowed(previous)}
            onPress={() => setMonth(previous)}
          />
          <AppText variant="h3" accessibilityLiveRegion="polite" style={styles.monthTitle}>
            {new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(
              new Date(month.year, month.monthIndex, 1),
            )}
          </AppText>
          <IconButton
            icon="chevron-forward"
            label={copy.calendar.nextMonth}
            disabled={!allowed(next)}
            onPress={() => setMonth(next)}
          />
        </View>
        <View style={styles.week} importantForAccessibility="no-hide-descendants">
          {WEEKDAYS.map((label) => (
            <AppText key={label} variant="caption" muted style={styles.weekday}>
              {label}
            </AppText>
          ))}
        </View>
        {buildMonthGrid(month.year, month.monthIndex).map((row, rowIndex) => (
          <View key={rowIndex} style={styles.week}>
            {row.map((cell, cellIndex) => {
              const { date } = cell;
              if (!date) return <View key={cellIndex} style={styles.cell} />;
              const selected = date === draft;
              return (
                <Pressable
                  key={date}
                  accessibilityRole="button"
                  accessibilityLabel={new Intl.DateTimeFormat(undefined, { dateStyle: 'full' }).format(
                    parseLocalDate(date),
                  )}
                  accessibilityState={{ selected }}
                  onPress={() => setDraft(date)}
                  style={styles.cell}
                >
                  <View
                    style={[
                      styles.day,
                      selected && { backgroundColor: colors.accent },
                      date === today && !selected && { borderColor: colors.accent, borderWidth: 1.5 },
                    ]}
                  >
                    <AppText style={textStyles.numeric} color={selected ? colors.onAccent : colors.text}>
                      {cell.day}
                    </AppText>
                  </View>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
      <AppText variant="label" accessibilityLiveRegion="polite" style={styles.center}>
        {formatDueDate(draft)}
      </AppText>
    </BottomSheet>
  );
}

const DEFAULT_TIME = '09:00';
const TIME_HEIGHT = 56;

// Both take the whole text, typed or pasted, and say whether the box may hold it.
const hourAllowed = (text: string) => /^(0?[1-9]|1[0-2])?$/.test(text);
// A lone 0 to 9 is the start of a two-digit minute.
const minuteAllowed = (text: string) => /^([0-5]?\d)?$/.test(text);

function TimeBox({
  label,
  value,
  onChangeText,
  onBlur,
}: {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  onBlur?: () => void;
}) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View style={[styles.ring, { borderColor: focused ? colors.focusRing : 'transparent' }]}>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChangeText}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          onBlur?.();
        }}
        keyboardType="number-pad"
        selectTextOnFocus
        autoCorrect={false}
        maxFontSizeMultiplier={1.3}
        selectionColor={colors.accentSoft}
        style={[
          styles.timeBox,
          {
            color: colors.text,
            backgroundColor: colors.surface2,
            borderColor: focused ? 'transparent' : colors.border,
          },
        ]}
      />
    </View>
  );
}

export function TimePickerSheet({ visible, title, value, onCancel, onConfirm }: PickerSheetProps) {
  const { colors, scheme } = useTheme();
  const [startHour, startMinute] = (value ?? DEFAULT_TIME).split(':');
  const [hour, setHour] = useState(String(Number(startHour) % 12 || 12));
  const [minute, setMinute] = useState(startMinute);
  const [pm, setPm] = useState(Number(startHour) >= 12);
  const [hint, setHint] = useState('');

  const change = (allowed: (text: string) => boolean, apply: (text: string) => void, rejected: string) => {
    return (text: string) => {
      if (allowed(text)) apply(text);
      setHint(allowed(text) ? '' : rejected);
    };
  };
  const incomplete = !hour || !minute;
  const confirm = () => onConfirm(`${pad2((Number(hour) % 12) + (pm ? 12 : 0))}:${pad2(Number(minute))}`);

  return (
    <BottomSheet visible={visible} title={title} onDismiss={onCancel}>
      <View>
        <View style={styles.timeRow}>
          <TimeBox
            label={copy.picker.hour}
            value={hour}
            onChangeText={change(hourAllowed, setHour, copy.picker.hourHint)}
          />
          <AppText variant="h1" maxFontSizeMultiplier={1.3} importantForAccessibility="no">
            :
          </AppText>
          <TimeBox
            label={copy.picker.minute}
            value={minute}
            onChangeText={change(minuteAllowed, setMinute, copy.picker.minuteHint)}
            onBlur={() => setMinute((current) => current && current.padStart(2, '0'))}
          />
          <View
            accessibilityRole="radiogroup"
            style={[styles.period, { backgroundColor: colors.surface2, borderColor: colors.border }]}
          >
            {[false, true].map((option) => {
              const selected = option === pm;
              const label = option ? copy.picker.pm : copy.picker.am;
              return (
                <Pressable
                  key={label}
                  accessibilityRole="radio"
                  accessibilityLabel={label}
                  accessibilityState={{ selected }}
                  onPress={() => setPm(option)}
                  style={[styles.periodOption, selected && { backgroundColor: colors.accent }]}
                >
                  <AppText
                    variant="label"
                    maxFontSizeMultiplier={1.3}
                    color={selected ? colors.onAccent : colors.textMuted}
                  >
                    {label}
                  </AppText>
                </Pressable>
              );
            })}
          </View>
        </View>
        {/* Always takes its line, so the sheet keeps its height. */}
        <AppText variant="bodySmall" muted numberOfLines={1} accessibilityLiveRegion="polite" style={styles.hint}>
          {hint || ' '}
        </AppText>
      </View>
      <View style={styles.timeActions}>
        <AppButton
          label={copy.action.cancel}
          variant="secondary"
          onPress={onCancel}
          style={[styles.flex, styles.lip, { borderBottomColor: colors.borderStrong }]}
        />
        <AppButton
          label={copy.picker.ok}
          disabled={incomplete}
          onPress={confirm}
          style={[
            styles.flex,
            styles.lip,
            !incomplete && { borderBottomColor: scheme === 'dark' ? colors.borderStrong : colors.accentHover },
          ]}
        />
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  footer: { flexDirection: 'row', gap: spacing.md, paddingTop: spacing.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: spacing.sm },
  panel: { borderRadius: radius.xl, padding: spacing.sm },
  monthBar: { flexDirection: 'row', alignItems: 'center' },
  monthTitle: { flex: 1, textAlign: 'center' },
  week: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', paddingVertical: spacing.xs },
  cell: { flex: 1, height: 44, alignItems: 'center', justifyContent: 'center' },
  day: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  timeRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  // Always as wide as the focus ring, so focusing moves nothing.
  ring: { flex: 1, borderWidth: 2, borderRadius: radius.lg + 4, padding: 2 },
  timeBox: {
    ...textStyles.h1,
    // Android cuts off centered digits when a text field has a line height.
    lineHeight: undefined,
    height: TIME_HEIGHT,
    borderWidth: 1,
    borderRadius: radius.lg,
    paddingVertical: 0,
    paddingHorizontal: 0,
    textAlign: 'center',
    textAlignVertical: 'center',
  },
  period: {
    flex: 1.7,
    height: TIME_HEIGHT,
    marginLeft: spacing.xs,
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: radius.pill,
    padding: 3,
  },
  periodOption: { flex: 1, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  hint: { textAlign: 'center', marginTop: spacing.xs },
  timeActions: { flexDirection: 'row', gap: spacing.md },
  lip: { borderRadius: radius.pill, borderBottomWidth: 3 },
});
