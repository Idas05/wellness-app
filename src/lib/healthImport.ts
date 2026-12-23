import { syncedLoad, syncedSave } from './cloudKv';
import type { FitnessDay } from './fitness';
import type { HealthImport, ImportProgress, WatchWorkout } from './healthExport';
import { supabase } from './supabase';

export { readHealthExport, type ByteSource, type HealthImport, type ImportProgress, type WatchWorkout } from './healthExport';

/** Saving an Apple Health export (read by healthExport.ts) to the account. */

export const WORKOUTS_KEY = 'wellness.watchWorkouts.v1';
const KEEP_WORKOUTS = 300;

const mergeWorkouts = (a: WatchWorkout[], b: WatchWorkout[]) => {
  const seen = new Map<string, WatchWorkout>();
  for (const w of [...a, ...b]) seen.set(`${w.start}|${w.type}`, w);
  return [...seen.values()].sort((x, y) => Date.parse(y.start) - Date.parse(x.start)).slice(0, KEEP_WORKOUTS);
};

export function loadWatchWorkouts(): Promise<WatchWorkout[]> {
  return syncedLoad<WatchWorkout[]>(WORKOUTS_KEY, [], mergeWorkouts);
}

async function allRows<T>(table: string, columns: string): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase!.from(table).select(columns).range(from, from + 999);
    if (error) throw error;
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < 1000) return out;
  }
}

async function upsertInBatches(table: string, rows: object[], conflict: string, onDone: (n: number) => void) {
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await supabase!.from(table).upsert(rows.slice(i, i + 500), { onConflict: conflict });
    if (error) throw error;
    onDone(Math.min(rows.length, i + 500));
  }
}

/** Saves the import to the account. Days the Shortcut already sent keep any value the export lacks. */
export async function saveHealthImport(data: HealthImport, onProgress: (p: ImportProgress) => void) {
  if (!supabase) throw new Error('Sync is not set up.');
  const { data: auth } = await supabase.auth.getSession();
  if (!auth.session) throw new Error('Sign in first so your history can be saved to your account.');

  const existing = new Map((await allRows<FitnessDay>('fitness_days', 'day, steps, active_cal, exercise_min, distance_mi, flights, resting_hr, hrv_ms, vo2max')).map((d) => [d.day, d]));
  const now = new Date().toISOString();
  const dayRows = data.days.map((d) => {
    const old = existing.get(d.day);
    const merged: Record<string, unknown> = { day: d.day, updated_at: now };
    for (const k of Object.keys(d) as (keyof FitnessDay)[]) if (k !== 'day') merged[k] = d[k] ?? old?.[k] ?? null;
    return merged;
  });
  const total = dayRows.length + data.nights.length || 1;
  onProgress({ stage: 'saving', fraction: 0 });
  await upsertInBatches('fitness_days', dayRows, 'user_id,day', (n) => onProgress({ stage: 'saving', fraction: n / total }));
  const nightRows = data.nights.map((n) => ({ ...n, updated_at: now }));
  await upsertInBatches('sleep_nights', nightRows, 'user_id,night', (n) => onProgress({ stage: 'saving', fraction: (dayRows.length + n) / total }));

  const current = await loadWatchWorkouts();
  await syncedSave(WORKOUTS_KEY, mergeWorkouts(current, data.workouts));
}
