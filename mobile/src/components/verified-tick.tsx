import Svg, { Circle, Path } from 'react-native-svg';

import { useTheme } from '@/hooks/use-theme';

/**
 * The verified mark: a green disc with an ink tick. It is the one place the
 * brand green appears at small sizes, so it always means "checked by us" —
 * never decoration. Decorative for screen readers: the text beside it says
 * what was verified.
 */
export function VerifiedTick({ size = 14 }: { size?: number }) {
  const theme = useTheme();
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
      <Circle cx={12} cy={12} r={11} fill={theme.primary} />
      <Path
        d="M7 12.5l3.2 3.2L17 9"
        stroke={theme.onPrimary}
        strokeWidth={2.8}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
