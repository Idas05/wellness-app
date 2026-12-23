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
const ACCENT_KEY = 'settings.accent';

/** Accent colors to pick from. `link` is the lighter text shade used on dark, `linkLight` the deeper one used on white. */
export const ACCENTS = [
  { id: 'blue', label: 'Blue', accent: '#3B82F6', link: '#60A5FA', linkLight: '#2563EB' },
  { id: 'purple', label: 'Purple', accent: '#8B5CF6', link: '#A78BFA', linkLight: '#7C3AED' },
  { id: 'pink', label: 'Pink', accent: '#EC4899', link: '#F472B6', linkLight: '#DB2777' },
  { id: 'orange', label: 'Orange', accent: '#F97316', link: '#FB923C', linkLight: '#EA580C' },
  { id: 'green', label: 'Green', accent: '#10B981', link: '#34D399', linkLight: '#059669' },
  { id: 'teal', label: 'Teal', accent: '#0EA5E9', link: '#38BDF8', linkLight: '#0284C7' },
] as const;
export type AccentId = (typeof ACCENTS)[number]['id'];

/** The current palette. Its values change in place when the mode changes. */
export const colors = { ...dark };

let mode: ThemeMode = 'dark';
let accent: AccentId = 'blue';
let version = 0;
const listeners = new Set<() => void>();

function apply(next: ThemeMode, nextAccent: AccentId = accent) {
  mode = next;
  accent = nextAccent;
  const a = ACCENTS.find((x) => x.id === nextAccent) ?? ACCENTS[0];
  Object.assign(colors, next === 'light' ? light : dark, { accent: a.accent, link: next === 'light' ? a.linkLight : a.link });
  version++;
  listeners.forEach((l) => l());
}

/** The accent color with some see-through, e.g. alpha(0.4). */
export function accentAlpha(alpha: number) {
  const h = colors.accent.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  return `rgba(${r},${g},${b},${alpha})`;
}

export function getAccent() {
  return accent;
}

export function setAccent(next: AccentId) {
  if (next === accent) return;
  apply(mode, next);
  AsyncStorage.setItem(ACCENT_KEY, next).catch(() => {});
}

export function getThemeMode() {
  return mode;
}

export function setThemeMode(next: ThemeMode) {
  if (next === mode) return;
  apply(next);
  AsyncStorage.setItem(KEY, next).catch(() => {});
}

/** Reads the saved choices. Dark and blue stay the default. */
export async function loadThemeMode() {
  const [[, saved], [, savedAccent]] = await AsyncStorage.multiGet([KEY, ACCENT_KEY]).catch(() => [
    [KEY, null],
    [ACCENT_KEY, null],
  ]);
  const m = saved === 'light' || saved === 'dark' ? saved : mode;
  const a = ACCENTS.some((x) => x.id === savedAccent) ? (savedAccent as AccentId) : accent;
  apply(m, a);
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

export function useThemeMode(): ThemeMode {
  return useSyncExternalStore(subscribe, () => mode, () => mode);
}

export function useAccent(): AccentId {
  return useSyncExternalStore(subscribe, () => accent, () => accent);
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
