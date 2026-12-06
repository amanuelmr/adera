import { StyleSheet, View } from 'react-native';

import { Icon, type IconName } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { VerifiedTick } from '@/components/verified-tick';
import { Radius, Spacing, type ThemeColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type BadgeTone = 'verified' | 'neutral' | 'warning' | 'danger';

const TONES: Record<BadgeTone, { background: ThemeColor; foreground: ThemeColor }> = {
  verified: { background: 'primaryContainer', foreground: 'onPrimaryContainer' },
  neutral: { background: 'backgroundElement', foreground: 'text' },
  warning: { background: 'warningContainer', foreground: 'warning' },
  danger: { background: 'dangerContainer', foreground: 'danger' },
};

export type BadgeProps = {
  label: string;
  icon?: IconName;
  tone?: BadgeTone;
};

/** A small labelled marker: "Verified visit", "Owner replied", a category. */
export function Badge({ label, icon, tone = 'neutral' }: BadgeProps) {
  const theme = useTheme();
  const { background, foreground } = TONES[tone];
  return (
    <View style={[styles.badge, { backgroundColor: theme[background] }]}>
      {tone === 'verified' && !icon ? <VerifiedTick size={13} /> : null}
      {icon ? <Icon name={icon} size={14} color={foreground} /> : null}
      <ThemedText type="caption" themeColor={foreground} style={styles.label}>
        {label}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: Spacing.one,
    paddingHorizontal: Spacing.two,
    paddingVertical: 3,
    borderRadius: Radius.full,
  },
  label: {
    fontWeight: 700,
  },
});
