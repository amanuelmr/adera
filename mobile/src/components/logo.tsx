import { Image } from 'expo-image';

import { useColorScheme } from '@/hooks/use-color-scheme';

const WORDMARK = require('../../assets/images/logo-wordmark.png');
const WORDMARK_DARK = require('../../assets/images/logo-wordmark-dark.png');
// The wordmark artwork's width over its height.
const ASPECT = 464 / 120;

export type LogoProps = {
  /** Height in points; width follows the artwork. */
  height?: number;
  /** Force the white-lettered version, e.g. on an ink screen in light mode. */
  onDark?: boolean;
};

/** The Kudosay wordmark: ink letters (white in dark mode) with the green o and arc. */
export function Logo({ height = 28, onDark }: LogoProps) {
  const scheme = useColorScheme();
  const dark = onDark ?? scheme === 'dark';
  return (
    <Image
      source={dark ? WORDMARK_DARK : WORDMARK}
      style={{ height, width: Math.round(height * ASPECT) }}
      contentFit="contain"
      accessibilityRole="image"
      accessibilityLabel="Kudosay"
    />
  );
}
