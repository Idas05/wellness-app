import { localLoad, syncedLoad, syncedSave } from './cloudKv';

/**
 * Body progress: a weekly weigh-in, tape measurements and progress photos.
 * Saved in the same synced storage as the workout log (supabase/sync-everything.sql), so no new table is needed.
 * Each photo is shrunk to a small JPEG and saved under its own key, so the list of entries stays quick to load.
 */

export type Metric = 'weight' | 'waist' | 'chest' | 'arms' | 'hips' | 'thighs';
export const METRICS: { key: Metric; label: string; unit: 'lb' | 'in' }[] = [
  { key: 'weight', label: 'Weight', unit: 'lb' },
  { key: 'waist', label: 'Waist', unit: 'in' },
  { key: 'chest', label: 'Chest', unit: 'in' },
  { key: 'arms', label: 'Arms', unit: 'in' },
  { key: 'hips', label: 'Hips', unit: 'in' },
  { key: 'thighs', label: 'Thighs', unit: 'in' },
];

export type BodyEntry = {
  date: string; // YYYY-MM-DD, one entry per day
  values: Partial<Record<Metric, number>>;
  updatedAt: string;
  deleted?: boolean;
};

export type PhotoMeta = { id: string; date: string; addedAt: string; deleted?: boolean };

const ENTRIES_KEY = 'wellness.bodyEntries.v1';
const PHOTOS_KEY = 'wellness.bodyPhotos.v1';
const photoKey = (id: string) => `wellness.bodyPhoto.${id}`;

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

const mergeEntries = mergeBy<BodyEntry>((e) => e.date, (e) => e.updatedAt);
const mergePhotos = mergeBy<PhotoMeta>((p) => p.id, (p) => (p.deleted ? '~' : p.addedAt));

/** Every entry, oldest first. Includes deleted ones only internally. */
async function loadAllEntries(): Promise<BodyEntry[]> {
  return syncedLoad<BodyEntry[]>(ENTRIES_KEY, [], mergeEntries);
}

export async function loadEntries(): Promise<BodyEntry[]> {
  return (await loadAllEntries()).filter((e) => !e.deleted).sort((a, b) => a.date.localeCompare(b.date));
}

/** Adds or replaces the entry for a date. Blank fields are left out. */
export async function saveEntry(date: string, values: Partial<Record<Metric, number>>): Promise<BodyEntry[]> {
  const all = await localLoad<BodyEntry[]>(ENTRIES_KEY, []);
  const next = all.filter((e) => e.date !== date);
  next.push({ date, values, updatedAt: new Date().toISOString() });
  await syncedSave(ENTRIES_KEY, next);
  return next.filter((e) => !e.deleted).sort((a, b) => a.date.localeCompare(b.date));
}

export async function deleteEntry(date: string): Promise<BodyEntry[]> {
  const all = await localLoad<BodyEntry[]>(ENTRIES_KEY, []);
  const next = all.filter((e) => e.date !== date);
  next.push({ date, values: {}, updatedAt: new Date().toISOString(), deleted: true });
  await syncedSave(ENTRIES_KEY, next);
  return next.filter((e) => !e.deleted).sort((a, b) => a.date.localeCompare(b.date));
}

/** Points for one measurement, oldest first. */
export function series(entries: BodyEntry[], metric: Metric): { date: string; value: number }[] {
  return entries.filter((e) => typeof e.values[metric] === 'number').map((e) => ({ date: e.date, value: e.values[metric]! }));
}

// ---- Photos ----

export async function loadPhotos(): Promise<PhotoMeta[]> {
  const all = await syncedLoad<PhotoMeta[]>(PHOTOS_KEY, [], mergePhotos);
  return all.filter((p) => !p.deleted).sort((a, b) => a.date.localeCompare(b.date) || a.addedAt.localeCompare(b.addedAt));
}

/** The picture itself, as a data URI ready for <Image>. Empty if it hasn't arrived yet. */
export async function loadPhotoData(id: string): Promise<string> {
  return syncedLoad<string>(photoKey(id), '', (local, remote) => remote || local);
}

export async function addPhoto(date: string, dataUri: string): Promise<PhotoMeta[]> {
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  await syncedSave(photoKey(id), dataUri);
  const all = await localLoad<PhotoMeta[]>(PHOTOS_KEY, []);
  const next = [...all, { id, date, addedAt: new Date().toISOString() }];
  await syncedSave(PHOTOS_KEY, next);
  return next.filter((p) => !p.deleted);
}

export async function deletePhoto(id: string): Promise<PhotoMeta[]> {
  const all = await localLoad<PhotoMeta[]>(PHOTOS_KEY, []);
  const next = all.map((p) => (p.id === id ? { ...p, deleted: true } : p));
  await syncedSave(PHOTOS_KEY, next);
  await syncedSave(photoKey(id), ''); // frees the space
  return next.filter((p) => !p.deleted);
}

/** Days since the last weigh-in or measurement, or null if there are none. */
export function daysSinceLast(entries: BodyEntry[], today: string): number | null {
  if (!entries.length) return null;
  const last = entries[entries.length - 1].date;
  const d = (s: string) => {
    const [y, m, day] = s.split('-').map(Number);
    return Date.UTC(y, m - 1, day);
  };
  return Math.round((d(today) - d(last)) / 86_400_000);
}
