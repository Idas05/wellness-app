import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

export type ThemeMode = 'dark' | 'light';

/** The original black-and-blue look. */
const dark = {
  bg: '#05070D',
  card: '#0E1422',
  field: '#151D30',
  ink: '#EEF2FF',
  muted: '#8C98B3',
  line: '#1F2A40',
  border: '#24314D',
  check: '#3A4766',
  accent: '#3B82F6',
  link: '#60A5FA',
  highlight: '#17233D',
  dangerBg: '#2A1418',
  dangerText: '#FCA5A5',
  tabBar: 'rgba(14,20,34,0.92)',
};

/** Same design with the black swapped for white. */
const light: typeof dark = {
  bg: '#FFFFFF',
  card: '#F4F6FB',
  field: '#E8ECF4',
  ink: '#0B1220',
  muted: '#5B6780',
  line: '#DFE4EE',
  border: '#CBD3E1',
  check: '#A9B4C8',
  accent: '#3B82F6',
  link: '#2563EB',
  highlight: '#E3ECFD',
  dangerBg: '#FDECEC',
  dangerText: '#B91C1C',
  tabBar: 'rgba(255,255,255,0.94)',
};

const KEY = 'settings.theme';

/** The current palette. Its values change in place when the mode changes. */
export const colors = { ...dark };

let mode: ThemeMode = 'dark';
let version = 0;
const listeners = new Set<() => void>();

function apply(next: ThemeMode) {
  mode = next;
  Object.assign(colors, next === 'light' ? light : dark);
  version++;
  listeners.forEach((l) => l());
}

export function getThemeMode() {
  return mode;
}

export function setThemeMode(next: ThemeMode) {
  if (next === mode) return;
  apply(next);
  AsyncStorage.setItem(KEY, next).catch(() => {});
}

/** Reads the saved choice. Dark stays the default. */
export async function loadThemeMode() {
  const saved = await AsyncStorage.getItem(KEY).catch(() => null);
  if (saved === 'light' || saved === 'dark') apply(saved);
}

export function useThemeMode(): ThemeMode {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => mode,
    () => mode,
  );
}

/**
 * Wraps a module-level StyleSheet so it is rebuilt with the current colors after the mode changes.
 * Use it like StyleSheet.create: `const styles = themed(() => StyleSheet.create({ ... }))`.
 */
export function themed<T extends object>(make: () => T): T {
  let cache: T | null = null;
  let builtFor = -1;
  const current = () => {
    if (builtFor !== version || !cache) {
      cache = make();
      builtFor = version;
    }
    return cache;
  };
  return new Proxy({} as T, {
    get: (_t, key) => (current() as Record<PropertyKey, unknown>)[key],
    has: (_t, key) => key in current(),
    ownKeys: () => Reflect.ownKeys(current()),
    getOwnPropertyDescriptor: (_t, key) => Object.getOwnPropertyDescriptor(current(), key),
  });
}
