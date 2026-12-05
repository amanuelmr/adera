/* eslint-disable import/first -- expo-font is mocked before the module loads */
jest.mock('expo-font', () => ({ useFonts: () => [true, null] }));

import { fontFamilyFor } from '../fonts';

it('maps each weight to the font file that carries it', () => {
  expect(fontFamilyFor(400, false)).toBe('Figtree_400Regular');
  expect(fontFamilyFor(500, false)).toBe('Figtree_400Regular');
  expect(fontFamilyFor(600, false)).toBe('Figtree_600SemiBold');
  expect(fontFamilyFor(700, false)).toBe('Figtree_700Bold');
  expect(fontFamilyFor(800, false)).toBe('Figtree_800ExtraBold');
});

it('uses Ethiopic regular and bold for Amharic', () => {
  expect(fontFamilyFor(400, true)).toBe('NotoSansEthiopic_400Regular');
  expect(fontFamilyFor(600, true)).toBe('NotoSansEthiopic_700Bold');
  expect(fontFamilyFor(700, true)).toBe('NotoSansEthiopic_700Bold');
});
