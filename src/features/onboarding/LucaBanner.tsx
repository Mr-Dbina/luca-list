import { Ionicons } from '@expo/vector-icons';
import type { Ref } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Luca, type LucaHandle, type LucaPose } from '@/components';
import { AppText, IconButton } from '@/components/ui';
import { radius, spacing, useTheme } from '@/theme';

const LUCA = 112;
// The lying and side poses are drawn smaller.
const BOW = 134;

// Luca beside a speech bubble, at the top of Today.
export function LucaBanner({
  pose,
  message,
  caption,
  icon,
  actionLabel,
  onAction,
  closeLabel,
  onClose,
  ref,
}: {
  pose: LucaPose;
  message: string;
  caption?: string;
  // The button or tab the message is about.
  icon?: keyof typeof Ionicons.glyphMap;
  actionLabel?: string;
  onAction?: () => void;
  closeLabel: string;
  onClose: () => void;
  ref?: Ref<LucaHandle>;
}) {
  const { colors } = useTheme();
  return (
    <View testID="luca-banner" style={[styles.banner, { backgroundColor: colors.accentSoft }]}>
      <View style={styles.dog}>
        <Luca ref={ref} pose={pose} size={pose === 'bow' ? BOW : LUCA} />
      </View>
      <View style={[styles.bubble, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={styles.top}>
          {icon ? (
            <View style={[styles.icon, { backgroundColor: colors.accent }]}>
              <Ionicons name={icon} size={20} color={colors.onAccent} importantForAccessibility="no" />
            </View>
          ) : null}
          <AppText variant="caption" muted style={styles.flex}>
            {caption}
          </AppText>
          <IconButton icon="close" size={20} label={closeLabel} onPress={onClose} />
        </View>
        <AppText variant="bodySmall" accessibilityLiveRegion="polite">
          {message}
        </AppText>
        {actionLabel && onAction ? (
          <Pressable accessibilityRole="button" onPress={onAction} style={styles.action}>
            <AppText variant="label" color={colors.accent}>
              {actionLabel}
            </AppText>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  banner: { flexDirection: 'row', alignItems: 'flex-end', borderRadius: radius.lg, padding: spacing.sm },
  dog: { width: BOW, alignItems: 'center' },
  bubble: {
    flex: 1,
    borderRadius: radius.lg,
    borderWidth: 1,
    paddingLeft: spacing.md,
    paddingRight: spacing.xs,
    paddingBottom: spacing.sm,
  },
  top: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  icon: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  action: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
});
