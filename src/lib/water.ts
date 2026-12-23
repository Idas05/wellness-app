import { localLoad, syncedLoad, syncedSave } from './cloudKv';

/** Glasses of water per day (one glass = 8 oz / 250 ml). Follows your account when signed in. */
type WaterLog = Record<string, number>;
const KEY = 'wellness.water.v1';

/** The usual "8 glasses a day" goal. */
export const WATER_GOAL = 8;
export const GLASS_ML = 250;

/** First sync on a device: keep the higher count for each day, so no glass is lost. */
function merge(local: WaterLog, remote: WaterLog): WaterLog {
  const out: WaterLog = { ...remote };
  for (const [d, n] of Object.entries(local)) out[d] = Math.max(out[d] ?? 0, n);
  return out;
}

export async function loadWater(): Promise<WaterLog> {
  return syncedLoad<WaterLog>(KEY, {}, merge);
}

/** Sets a day's glasses (never below 0) and returns the new count. */
export async function setWater(day: string, glasses: number): Promise<number> {
  const all = await localLoad<WaterLog>(KEY, {});
  const n = Math.max(0, Math.min(30, Math.round(glasses)));
  all[day] = n;
  // Keep about three months so the stored value stays small.
  const keys = Object.keys(all).sort();
  for (const k of keys.slice(0, Math.max(0, keys.length - 90))) delete all[k];
  await syncedSave(KEY, all);
  return n;
}
