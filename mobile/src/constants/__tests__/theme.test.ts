import { Colors } from '../theme';

// WCAG 2.1 relative luminance and contrast ratio.
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// Text sits on the page, on cards, and on fills inside cards; buttons put
// their label on the brand colour.
const TEXT_PAIRS = [
  ['text', 'background'],
  ['text', 'surface'],
  ['text', 'backgroundElement'],
  ['text', 'backgroundSelected'],
  ['textSecondary', 'background'],
  // Inactive tab labels sit on the tab bar's surface.
  ['textSecondary', 'surface'],
  ['textSecondary', 'backgroundElement'],
  ['primaryText', 'background'],
  ['primaryText', 'surface'],
  ['primaryText', 'backgroundElement'],
  ['onPrimary', 'primary'],
  ['onSelected', 'selected'],
  ['onPrimaryContainer', 'primaryContainer'],
  ['danger', 'background'],
  ['danger', 'surface'],
  ['warning', 'surface'],
  ['warning', 'warningContainer'],
  ['danger', 'dangerContainer'],
  ['verified', 'surface'],
] as const;

describe.each(['light', 'dark'] as const)('%s theme', (mode) => {
  const theme = Colors[mode];

  it.each(TEXT_PAIRS)('%s on %s meets AA for body text (4.5:1)', (fg, bg) => {
    expect(contrast(theme[fg], theme[bg])).toBeGreaterThanOrEqual(4.5);
  });
});

// Stars and rating bars are graphics: 3:1 against the card in both themes.
it.each(['light', 'dark'] as const)('%s-theme stars meet the 3:1 graphics minimum on cards', (mode) => {
  expect(contrast(Colors[mode].rating, Colors[mode].surface)).toBeGreaterThanOrEqual(3);
});

// The brand green is a fill, never text on the page: this guards against
// someone pointing a text colour at it.
it('the brand green is too light for text on white, so text uses primaryText', () => {
  expect(contrast(Colors.light.primary, Colors.light.background)).toBeLessThan(4.5);
  expect(contrast(Colors.light.primaryText, Colors.light.background)).toBeGreaterThanOrEqual(4.5);
});
