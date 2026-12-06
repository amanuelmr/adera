import { Pressable, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { categoryIcon } from '@/features/categories/category-style';
import { useTheme } from '@/hooks/use-theme';

export type CategoryTileProps = {
  name: string;
  code?: string;
  onPress: () => void;
};

/** A category as an icon tile with its name underneath, in Home's row of categories. */
export function CategoryTile({ name, code, onPress }: CategoryTileProps) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={name}
      style={({ pressed }) => [styles.tile, pressed && styles.pressed]}>
      <View style={[styles.iconWrap, { backgroundColor: theme.backgroundElement }]}>
        <Icon name={categoryIcon(code)} size={26} color="text" strokeWidth={1.8} />
      </View>
      <ThemedText type="caption" numberOfLines={2} style={styles.label}>
        {name}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tile: {
    width: 76,
    alignItems: 'center',
    gap: Spacing.two,
  },
  pressed: {
    opacity: 0.7,
  },
  iconWrap: {
    width: 64,
    height: 64,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    textAlign: 'center',
    fontWeight: 700,
  },
});
