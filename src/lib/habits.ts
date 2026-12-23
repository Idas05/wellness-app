import { localLoad, syncedLoad, syncedSave } from './cloudKv';
import { foodDayKey, todayKey } from './nutrition';
import { ALL_DAYS } from './reminders';

/**
 * Looks habits: skincare, grooming and other daily routines you tick off.
 * Saved in the same synced storage as the workout log (supabase/sync-everything.sql), so no new table is needed.
 */

export type HabitTime = 'morning' | 'evening' | 'anytime';
export const TIMES: { id: HabitTime; label: string; emoji: string }[] = [
  { id: 'morning', label: 'Morning routine', emoji: '☀️' },
  { id: 'evening', label: 'Evening routine', emoji: '🌙' },
  { id: 'anytime', label: 'Anytime', emoji: '✨' },
];

export type Habit = {
  id: string;
  name: string;
  emoji: string;
  time: HabitTime;
  days: number[]; // 1 = Sunday ... 7 = Saturday, like reminders
  order: number;
  updatedAt: string;
  deleted?: boolean;
};

/** One tick. `done: false` is kept (not removed) so an untick on one device beats an older tick on the other. */
export type HabitCheck = { day: string; habitId: string; done: boolean; at: string };

const HABITS_KEY = 'wellness.habits.v1';
const CHECKS_KEY = 'wellness.habitChecks.v1';
const WEEKDAYS = [2, 3, 4, 5, 6];
const MWF = [2, 4, 6];
const SUNDAY = [1];

export type Suggestion = Omit<Habit, 'id' | 'order' | 'updatedAt'> & { note: string; starter?: boolean };

/** Ideas to pick from. The starter ones come pre-ticked the first time. */
export const SUGGESTIONS: Suggestion[] = [
  { name: 'Gentle cleanser', emoji: '🫧', time: 'morning', days: ALL_DAYS, note: 'Wash your face', starter: true },
  { name: 'Moisturizer', emoji: '💧', time: 'morning', days: ALL_DAYS, note: 'Even oily skin needs it', starter: true },
  { name: 'Sunscreen SPF 30+', emoji: '🧴', time: 'morning', days: ALL_DAYS, note: 'Best anti-aging step there is', starter: true },
  { name: 'Brush teeth', emoji: '🪥', time: 'morning', days: ALL_DAYS, note: 'Two minutes', starter: true },
  { name: 'Style hair', emoji: '💇', time: 'morning', days: ALL_DAYS, note: '' },
  { name: 'Deodorant', emoji: '🌿', time: 'morning', days: ALL_DAYS, note: '' },
  { name: 'Cleanser', emoji: '🫧', time: 'evening', days: ALL_DAYS, note: 'Take off sunscreen and dirt', starter: true },
  { name: 'Moisturizer', emoji: '💧', time: 'evening', days: ALL_DAYS, note: '', starter: true },
  { name: 'Brush teeth + floss', emoji: '🦷', time: 'evening', days: ALL_DAYS, note: '', starter: true },
  { name: 'Retinol or treatment', emoji: '🧪', time: 'evening', days: MWF, note: 'Start slow, a few nights a week' },
  { name: 'Lip balm', emoji: '👄', time: 'evening', days: ALL_DAYS, note: '' },
  { name: 'Drink 8 glasses of water', emoji: '🚰', time: 'anytime', days: ALL_DAYS, note: 'Skin and energy', starter: true },
  { name: 'Good posture check', emoji: '🧍', time: 'anytime', days: WEEKDAYS, note: 'Shoulders back, chin tucked' },
  { name: 'Exfoliate', emoji: '🧽', time: 'anytime', days: [4, 7], note: 'Twice a week is plenty' },
  { name: 'Trim beard / shave', emoji: '🪒', time: 'anytime', days: [1, 4], note: '' },
  { name: 'Face mask', emoji: '🧖', time: 'anytime', days: SUNDAY, note: '' },
  { name: 'Trim nails', emoji: '💅', time: 'anytime', days: SUNDAY, note: '' },
  { name: 'Wash pillowcase', emoji: '🛏️', time: 'anytime', days: SUNDAY, note: 'Fewer breakouts' },
];

export const newHabitId = () => `h${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

/** Keeps every item from both sides; where both have the same one, the newer edit wins (deletes included). */
function mergeBy<T>(id: (t: T) => string, at: (t: T) => string) {
  return (local: T[], remote: T[]): T[] => {
    const out = new Map<string, T>();
    for (const t of [...remote, ...local]) {
      const prev = out.get(id(t));
      if (!prev || at(t) > at(prev)) out.set(id(t), t);
    }
    return [...out.values()];
  };
}
const mergeHabits = mergeBy<Habit>((h) => h.id, (h) => h.updatedAt);
const checkId = (c: { day: string; habitId: string }) => `${c.day}|${c.habitId}`;
const mergeChecks = mergeBy<HabitCheck>(checkId, (c) => c.at);

export type HabitData = { habits: Habit[]; checks: HabitCheck[]; /** Never set up on any device yet. */ fresh: boolean };

const visible = (all: Habit[]) => all.filter((h) => !h.deleted).sort((a, b) => a.order - b.order);

export async function loadHabits(): Promise<HabitData> {
  const [all, checks] = await Promise.all([syncedLoad<Habit[]>(HABITS_KEY, [], mergeHabits), syncedLoad<HabitCheck[]>(CHECKS_KEY, [], mergeChecks)]);
  return { habits: visible(all), checks, fresh: all.length === 0 };
}

/** Adds or replaces habits (matched by id). */
export async function saveHabits(changed: Habit[]): Promise<Habit[]> {
  const all = await localLoad<Habit[]>(HABITS_KEY, []);
  const at = new Date().toISOString();
  const byId = new Map(all.map((h) => [h.id, h]));
  for (const h of changed) byId.set(h.id, { ...h, updatedAt: at });
  const next = [...byId.values()];
  await syncedSave(HABITS_KEY, next);
  return visible(next);
}

export async function deleteHabit(h: Habit): Promise<Habit[]> {
  return saveHabits([{ ...h, deleted: true }]);
}

/** Turns picked suggestions into habits, after any you already have. */
export async function addSuggestions(picked: Suggestion[], existing: Habit[]): Promise<Habit[]> {
  let order = existing.reduce((m, h) => Math.max(m, h.order), 0);
  return saveHabits(picked.map(({ note: _note, starter: _starter, ...s }) => ({ ...s, id: newHabitId(), order: ++order, updatedAt: '' })));
}

export async function setChecked(day: string, habitId: string, done: boolean): Promise<HabitCheck[]> {
  const all = await localLoad<HabitCheck[]>(CHECKS_KEY, []);
  const next = all.filter((c) => checkId(c) !== `${day}|${habitId}`);
  next.push({ day, habitId, done, at: new Date().toISOString() });
  await syncedSave(CHECKS_KEY, next);
  return next;
}

/** Same day rule as the food log: an evening routine done at 1 AM still counts for the night before. */
export const habitDay = foodDayKey;

export function weekdayOf(day: string): number {
  return new Date(`${day}T12:00:00`).getDay() + 1;
}

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00`);
  d.setDate(d.getDate() + n);
  return todayKey(d);
}

export const isDue = (h: Habit, day: string) => h.days.includes(weekdayOf(day));

/** Quick lookup of what's ticked: "day|habitId". */
export function doneSet(checks: HabitCheck[]): Set<string> {
  return new Set(checks.filter((c) => c.done).map(checkId));
}

/**
 * Days in a row this habit was done, counting only the days it's scheduled.
 * Today still open doesn't break the streak; a missed earlier day does.
 */
export function streak(h: Habit, done: Set<string>, today: string): number {
  if (h.days.length === 0) return 0;
  let n = 0;
  let day = today;
  if (!done.has(`${today}|${h.id}`)) day = addDays(today, -1);
  for (let i = 0; i < 400; i++, day = addDays(day, -1)) {
    if (!isDue(h, day)) continue;
    if (!done.has(`${day}|${h.id}`)) break;
    n++;
  }
  return n;
}

/** Share of scheduled habits done on a day, or null when nothing was due. */
export function dayScore(habits: Habit[], done: Set<string>, day: string): number | null {
  const due = habits.filter((h) => isDue(h, day));
  if (!due.length) return null;
  return due.filter((h) => done.has(`${day}|${h.id}`)).length / due.length;
}
