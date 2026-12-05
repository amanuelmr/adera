import { Pressable, StyleSheet, View } from 'react-native';

import { Icon, type IconName } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type ListRowProps = {
  icon: IconName;
  label: string;
  detail?: string;
  onPress: () => void;
  destructive?: boolean;
  /** Replaces the chevron: a value ("English") or a control (a switch). */
  trailing?: React.ReactNode;
};

/** A settings-style row: line icon, label, optional detail, then a chevron or a trailing control. */
export function ListRow({ icon, label, detail, onPress, destructive, trailing }: ListRowProps) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={detail ? `${label}, ${detail}` : label}
      style={({ pressed }) => [styles.row, { borderBottomColor: theme.border }, pressed && { opacity: 0.6 }]}>
      <Icon name={icon} size={22} color={destructive ? 'danger' : 'text'} strokeWidth={1.9} />
      <View style={styles.text}>
        <ThemedText themeColor={destructive ? 'danger' : 'text'} style={styles.label}>
          {label}
        </ThemedText>
        {detail ? (
          <ThemedText type="small" themeColor="textSecondary">
            {detail}
          </ThemedText>
        ) : null}
      </View>
      {trailing ?? (destructive ? null : <Icon name="chevron-right" size={18} color="textTertiary" />)}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 56,
    paddingVertical: Spacing.twoHalf,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  text: {
    flex: 1,
    gap: Spacing.half,
  },
  label: {
    fontWeight: 600,
  },
});
