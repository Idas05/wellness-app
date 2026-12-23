import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { normalizeCategory, type CategoryId } from './categories';
import type { Reminder } from './reminders';

/** App settings kept on this device: which tabs show and in what order, and which reminders may notify. */

export const TAB_IDS = ['index', 'reminders', 'sleep', 'calories', 'workout', 'meal-prep', 'fitness-track', 'looks'] as const;
export type TabId = (typeof TAB_IDS)[number];

/** Reminder sections grouped for the notification switches. */
export const NOTIFY_GROUPS = [
  { id: 'routine', label: 'Daily routine', hint: 'Wake up, personal hygiene, water, bedtime', categories: ['wakeup', 'hygiene', 'water', 'bedtime'] },
  { id: 'meals', label: 'Meals', hint: 'Breakfast, lunch, dinner', categories: ['breakfast', 'lunch', 'dinner'] },
  { id: 'workouts', label: 'Workouts', hint: 'Gym', categories: ['gym'] },
] as const satisfies readonly { id: string; label: string; hint: string; categories: readonly CategoryId[] }[];
export type NotifyGroup = (typeof NOTIFY_GROUPS)[number]['id'];

export type Prefs = {
  tabOrder: TabId[];
  hiddenTabs: TabId[];
  notify: Record<NotifyGroup, boolean>;
  /** Minutes after midnight. When start is after end, quiet hours run overnight. */
  quiet: { on: boolean; start: number; end: number };
};

const DEFAULTS: Prefs = {
  tabOrder: [...TAB_IDS],
  hiddenTabs: [],
  notify: { routine: true, meals: true, workouts: true },
  quiet: { on: false, start: 22 * 60, end: 7 * 60 },
};

const KEY = 'settings.prefs.v1';
let prefs: Prefs = DEFAULTS;
const listeners = new Set<() => void>();

/** Fills in anything missing, e.g. a tab added after the order was saved. */
function clean(p: Partial<Prefs>): Prefs {
  const order = (p.tabOrder ?? []).filter((t): t is TabId => (TAB_IDS as readonly string[]).includes(t));
  for (const t of TAB_IDS) if (!order.includes(t)) order.push(t);
  return {
    tabOrder: order,
    hiddenTabs: (p.hiddenTabs ?? []).filter((t) => t !== 'index' && order.includes(t)),
    notify: { ...DEFAULTS.notify, ...p.notify },
    quiet: { ...DEFAULTS.quiet, ...p.quiet },
  };
}

export async function loadAppPrefs() {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw) prefs = clean(JSON.parse(raw));
  } catch {
    // Keep the defaults.
  }
}

export function getPrefs() {
  return prefs;
}

export function updatePrefs(change: (p: Prefs) => Prefs) {
  prefs = clean(change(prefs));
  AsyncStorage.setItem(KEY, JSON.stringify(prefs)).catch(() => {});
  listeners.forEach((l) => l());
}

export function usePrefs(): Prefs {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => prefs,
    () => prefs,
  );
}

export function inQuietHours(minutes: number, q = prefs.quiet) {
  if (!q.on || q.start === q.end) return false;
  return q.start < q.end ? minutes >= q.start && minutes < q.end : minutes >= q.start || minutes < q.end;
}

/** Whether this reminder may send a notification under the current settings. It still shows in the list either way. */
export function mayNotify(r: Pick<Reminder, 'category' | 'hour' | 'minute'>) {
  const group = NOTIFY_GROUPS.find((g) => (g.categories as readonly string[]).includes(normalizeCategory(r.category)));
  if (group && !prefs.notify[group.id]) return false;
  return !inQuietHours(r.hour * 60 + r.minute);
}

export function formatClock(minutes: number) {
  const h = Math.floor(minutes / 60) % 24;
  const m = minutes % 60;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}
