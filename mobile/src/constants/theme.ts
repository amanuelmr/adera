/**
 * Kudosay's design tokens: colours for light and dark, spacing, radii,
 * elevation and the type scale. Screens use these through useTheme() and
 * ThemedText rather than literal values.
 *
 * Brand: ink and one green, taken from the logo. Green is an accent, not a
 * wash: it marks the main action, progress and proof (verified ticks, the
 * Reality Check). Everything else is ink on white and soft greys. The green
 * is too light to carry white text or to be text on white, so buttons put
 * ink on it and links use the darker `primaryText`.
 * Every text/background pair meets WCAG AA (src/constants/__tests__/theme.test.ts).
 */

import '@/global.css';

import { Platform } from 'react-native';

const palette = {
  green: '#1CBA79',
  green700: '#0E7C4F',
  green800: '#0B6B44',
  green100: '#E6F6EE',
  green300: '#4FD69C',
  greenDark: '#12382B',
  greenDarkText: '#BDEBD6',
  ink: '#1B2028',
  inkDeep: '#111417',
  white: '#FFFFFF',
  grey50: '#F0F2EF',
  grey100: '#E4E8E4',
  grey200: '#DCE0DC',
  grey300: '#D5D9D5',
  slate600: '#5D6168',
  slate400: '#8D9299',
  night800: '#1B2028',
  night700: '#252B34',
  night600: '#303742',
  night500: '#3A424E',
  mist: '#F2F3F1',
  mist400: '#A9AFB7',
  red700: '#B42F25',
  red50: '#FBEAE8',
  red300: '#F2857B',
  redDark: '#3A1F1D',
  amber800: '#8A5300',
  amber50: '#FFF3DC',
  amber300: '#F2A65A',
  amberDark: '#3A2C14',
} as const;

export const Colors = {
  light: {
    // Surfaces: the page, cards on it, then fills (search bar, chips, inputs).
    background: palette.white,
    surface: palette.white,
    backgroundElement: palette.grey50,
    backgroundSelected: palette.grey100,
    border: palette.grey100,
    // Input outlines: a step darker than dividers so fields read as fields.
    borderStrong: palette.grey200,
    // Text.
    text: palette.ink,
    textSecondary: palette.slate600,
    // Hints and inactive tab labels only — not for reading text.
    textTertiary: palette.slate400,
    // Brand. `primary` is the fill for the main action; never text on white.
    primary: palette.green,
    onPrimary: palette.ink,
    primaryText: palette.green700,
    primaryContainer: palette.green100,
    onPrimaryContainer: palette.green800,
    // Selected chips, segmented controls and toggles' "on" ink.
    selected: palette.ink,
    onSelected: palette.white,
    // Stars and rating bars, in ink: green stays the only accent. Always
    // shown with the number beside them.
    rating: palette.ink,
    ratingEmpty: palette.grey300,
    // States.
    verified: palette.green700,
    warning: palette.amber800,
    warningContainer: palette.amber50,
    danger: palette.red700,
    dangerContainer: palette.red50,
    scrim: 'rgba(14,16,19,0.45)',
  },
  dark: {
    background: palette.inkDeep,
    surface: palette.night800,
    backgroundElement: palette.night700,
    backgroundSelected: palette.night600,
    border: palette.night600,
    borderStrong: palette.night500,
    text: palette.mist,
    textSecondary: palette.mist400,
    textTertiary: palette.slate400,
    primary: palette.green,
    onPrimary: palette.inkDeep,
    primaryText: palette.green300,
    primaryContainer: palette.greenDark,
    onPrimaryContainer: palette.greenDarkText,
    selected: palette.mist,
    onSelected: palette.inkDeep,
    rating: palette.mist,
    ratingEmpty: palette.night500,
    verified: palette.green300,
    warning: palette.amber300,
    warningContainer: palette.amberDark,
    danger: palette.red300,
    dangerContainer: palette.redDark,
    scrim: 'rgba(0,0,0,0.6)',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;
export type Theme = (typeof Colors)['light'] | (typeof Colors)['dark'];

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  /** 12: card padding, gaps inside cards. */
  twoHalf: 12,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const Radius = {
  xs: 4,
  sm: 8,
  /** Inputs. */
  md: 12,
  /** Buttons, search bar, thumbnails. */
  button: 14,
  /** Cards and photos. */
  lg: 16,
  xl: 24,
  full: 999,
} as const;

/**
 * Depth for raised surfaces (cards on the page, sticky bars). Kept to two
 * light levels: shadows cost frames on low-end Android, and list rows stay
 * flat on their surface colour.
 */
export const Elevation = {
  card: Platform.select({
    android: { elevation: 1 },
    default: { shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 } },
  }),
  raised: Platform.select({
    android: { elevation: 3 },
    default: { shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } },
  }),
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
