import { ActivityIndicator, Pressable, StyleSheet, type PressableProps } from 'react-native';

import { Icon, type IconName } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, type ThemeColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'destructive';

const VARIANTS: Record<ButtonVariant, { background?: ThemeColor; foreground: ThemeColor; border?: ThemeColor }> = {
  // The one main action on a screen: green with ink text.
  primary: { background: 'primary', foreground: 'onPrimary' },
  // Supporting actions: a quiet grey fill, so green stays singular.
  secondary: { background: 'backgroundElement', foreground: 'text' },
  outline: { foreground: 'text', border: 'borderStrong' },
  // Low-emphasis actions in rows and cards.
  ghost: { foreground: 'text' },
  destructive: { background: 'dangerContainer', foreground: 'danger' },
};

export type ButtonSize = 'large' | 'medium';

export type ButtonProps = Omit<PressableProps, 'children'> & {
  title: string;
  loading?: boolean;
  variant?: ButtonVariant;
  icon?: IconName;
  /** large (52, default) for screen actions; medium (44) inside cards. */
  size?: ButtonSize;
};

export function Button({ title, loading, variant = 'primary', icon, size = 'large', disabled, style, ...pressableProps }: ButtonProps) {
  const theme = useTheme();
  const isDisabled = disabled || loading;
  const { background, foreground, border } = VARIANTS[variant];

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      style={(state) => [
        styles.base,
        size === 'medium' && styles.medium,
        {
          backgroundColor: background ? theme[background] : 'transparent',
          borderColor: border ? theme[border] : 'transparent',
          opacity: isDisabled ? 0.45 : state.pressed ? 0.82 : 1,
        },
        typeof style === 'function' ? style(state) : style,
      ]}
      {...pressableProps}>
      {loading ? (
        <ActivityIndicator color={theme[foreground]} />
      ) : (
        <>
          {icon ? <Icon name={icon} size={20} color={foreground} strokeWidth={2.2} /> : null}
          <ThemedText themeColor={foreground} style={size === 'medium' ? styles.labelMedium : styles.label}>
            {title}
          </ThemedText>
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 52,
    borderRadius: Radius.button,
    borderWidth: 1.5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.four,
  },
  medium: {
    minHeight: 44,
    paddingHorizontal: Spacing.three,
  },
  label: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: 800,
  },
  labelMedium: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: 700,
  },
});
