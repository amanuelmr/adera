import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Localization from 'expo-localization';
import i18next from 'i18next';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { initReactI18next } from 'react-i18next';

import am from './locales/am.json';
import en from './locales/en.json';

// Scoped to the two languages this pass actually translated (trust-critical
// strings only — see the commit that introduced this file). Om/ti/so exist
// as review content-language options (components.schemas.Language) but
// aren't interface languages yet.
export const SUPPORTED_LANGUAGES = ['en', 'am'] as const;
export type AppLanguage = (typeof SUPPORTED_LANGUAGES)[number];

const STORAGE_KEY = 'kudosay.locale';

function isSupported(code: string | null | undefined): code is AppLanguage {
  return !!code && (SUPPORTED_LANGUAGES as readonly string[]).includes(code);
}

// First run: nobody has picked a language yet, so the device language is
// only a guess and the app asks once (see LanguageChoice). Choosing either
// language, here or in Account, stores it and ends that.
let languageChosen = true;
const choiceListeners = new Set<() => void>();

function setLanguageChosen(value: boolean) {
  if (languageChosen === value) return;
  languageChosen = value;
  choiceListeners.forEach((listener) => listener());
}

/** Whether the first-run language choice should be shown (false until i18n has loaded). */
export function needsLanguageChoice(): boolean {
  return !languageChosen;
}

export function useNeedsLanguageChoice(): boolean {
  return useSyncExternalStore((listener) => {
    choiceListeners.add(listener);
    return () => choiceListeners.delete(listener);
  }, needsLanguageChoice);
}

async function detectInitialLanguage(): Promise<AppLanguage> {
  const stored = await AsyncStorage.getItem(STORAGE_KEY);
  if (isSupported(stored)) return stored;
  setLanguageChosen(false);

  const deviceLanguage = Localization.getLocales()[0]?.languageCode;
  return isSupported(deviceLanguage) ? deviceLanguage : 'en';
}

export async function setAppLanguage(language: AppLanguage): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY, language);
  // eslint-disable-next-line import/no-named-as-default-member -- i18next's default export is the singleton instance; this is its documented usage.
  await i18next.changeLanguage(language);
  setLanguageChosen(true);
}

// Initialized synchronously when this module loads, in English: the
// navigator mounts under the splash screen before the stored language has
// been read, and its screens need an instance from the first render.
// initI18n then switches to the language the user chose (or the device's).
// eslint-disable-next-line import/no-named-as-default-member -- see above
void i18next.use(initReactI18next).init({
  resources: { en: { translation: en }, am: { translation: am } },
  lng: 'en',
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
  initAsync: false,
});

let initialized: Promise<unknown> | undefined;

/** Idempotent — safe to call from more than one place (e.g. app start and tests). */
export function initI18n(): Promise<unknown> {
  // eslint-disable-next-line import/no-named-as-default-member -- see above
  initialized ??= detectInitialLanguage().then((lng) => i18next.changeLanguage(lng));
  return initialized;
}

export function useI18nReady(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let cancelled = false;
    initI18n().then(() => {
      if (!cancelled) setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return ready;
}

export default i18next;
