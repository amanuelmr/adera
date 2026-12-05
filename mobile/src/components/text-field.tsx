import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';
import { fontFamilyFor } from '@/lib/fonts';
import { Radius, Spacing } from '@/constants/theme';

export type TextFieldProps = TextInputProps & {
  label: string;
  error?: string;
};

// A visible label (not placeholder-only) plus an announced error, per
// docs/frontend-handoff.md §6: placeholder-only labels and silent errors
// both fail WCAG 2.1 AA form guidance.
export function TextField({ label, error, style, ...inputProps }: TextFieldProps) {
  const theme = useTheme();
  const { i18n } = useTranslation();
  const [focused, setFocused] = useState(false);

  return (
    <View style={styles.container}>
      <ThemedText type="smallBold">{label}</ThemedText>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={theme.textSecondary}
        style={[
          styles.input,
          {
            color: theme.text,
            backgroundColor: theme.surface,
            borderColor: error ? theme.danger : focused ? theme.text : theme.borderStrong,
            borderWidth: focused || error ? 2 : 1.5,
            fontFamily: fontFamilyFor(400, i18n.language === 'am'),
          },
          style,
        ]}
        {...inputProps}
        onFocus={(e) => {
          setFocused(true);
          inputProps.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          inputProps.onBlur?.(e);
        }}
      />
      {error ? (
        <ThemedText type="small" themeColor="danger" accessibilityLiveRegion="polite">
          {error}
        </ThemedText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: Spacing.two,
  },
  input: {
    minHeight: 52,
    borderRadius: Radius.md,
    paddingHorizontal: 14,
    paddingVertical: Spacing.twoHalf,
    fontSize: 16,
  },
});
