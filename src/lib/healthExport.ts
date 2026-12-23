import { DecodeUTF8, Inflate } from 'fflate';
import type { FitnessDay } from './fitness';
import type { SleepNight } from './sleep';

/**
 * Reads the file the iPhone Health app makes with "Export All Health Data" (export.zip, or the
 * export.xml inside it) and turns it into daily activity, nights of sleep and workouts.
 * The file is read in pieces on this device; only the daily totals are saved to the account.
 */

/** Random-access reads from the picked file, so huge exports never sit in memory at once. */
export type ByteSource = { size: number; read(offset: number, length: number): Promise<Uint8Array> };

export type WatchWorkout = {
  start: string; // ISO 8601 with the time zone it happened in
  type: string; // "Running", "Traditional Strength Training", ...
  min: number;
  cal: number | null;
  mi: number | null;
};

export type HealthImport = {
  days: FitnessDay[];
  nights: SleepNight[];
  workouts: WatchWorkout[];
};

export type ImportProgress = { stage: 'reading' | 'saving'; fraction: number };

const CHUNK = 1 << 20; // 1 MB

// ---------- zip ----------

const u16 = (b: Uint8Array, i: number) => b[i] | (b[i + 1] << 8);
const u32 = (b: Uint8Array, i: number) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16)) + b[i + 3] * 0x1000000;
const u64 = (b: Uint8Array, i: number) => u32(b, i) + u32(b, i + 4) * 0x100000000;

type ZipEntry = { name: string; method: number; compSize: number; headerOffset: number };

async function zipEntries(src: ByteSource): Promise<ZipEntry[]> {
  const tailLen = Math.min(src.size, 65557);
  const tailStart = src.size - tailLen;
  const tail = await src.read(tailStart, tailLen);
  let eocd = -1;
  for (let i = tail.length - 22; i >= 0; i--) {
    if (tail[i] === 0x50 && tail[i + 1] === 0x4b && tail[i + 2] === 0x05 && tail[i + 3] === 0x06) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('This zip file looks damaged. Try exporting from the Health app again.');
  let count = u16(tail, eocd + 10);
  let cdSize = u32(tail, eocd + 12);
  let cdOffset = u32(tail, eocd + 16);
  // Exports over 4 GB use zip64: the real numbers sit in a second record just before.
  const loc = eocd - 20;
  if (loc >= 0 && u32(tail, loc) === 0x07064b50) {
    const z64At = u64(tail, loc + 8);
    const z64 = await src.read(z64At, 56);
    if (u32(z64, 0) === 0x06064b50) {
      count = u64(z64, 32);
      cdSize = u64(z64, 40);
      cdOffset = u64(z64, 48);
    }
  }
  const cd = await src.read(cdOffset, cdSize);
  const entries: ZipEntry[] = [];
  let p = 0;
  for (let n = 0; n < count && p + 46 <= cd.length && u32(cd, p) === 0x02014b50; n++) {
    const method = u16(cd, p + 10);
    let compSize = u32(cd, p + 20);
    const uncompSize = u32(cd, p + 24);
    const nameLen = u16(cd, p + 28);
    const extraLen = u16(cd, p + 30);
    const commentLen = u16(cd, p + 32);
    let headerOffset = u32(cd, p + 42);
    const name = String.fromCharCode(...cd.subarray(p + 46, p + 46 + nameLen));
    // zip64 extra field: values that overflowed appear in this order.
    let e = p + 46 + nameLen;
    const end = e + extraLen;
    while (e + 4 <= end) {
      const id = u16(cd, e);
      const len = u16(cd, e + 2);
      if (id === 0x0001) {
        let q = e + 4;
        if (uncompSize === 0xffffffff) q += 8;
        if (compSize === 0xffffffff) {
          compSize = u64(cd, q);
          q += 8;
        }
        if (headerOffset === 0xffffffff) headerOffset = u64(cd, q);
      }
      e += 4 + len;
    }
    entries.push({ name, method, compSize, headerOffset });
    p = end + commentLen;
  }
  return entries;
}

/** Calls onText with the text of export.xml, piece by piece. */
async function streamExportXml(src: ByteSource, onText: (s: string) => void, onFraction: (f: number) => void) {
  const head = await src.read(0, 4);
  const decoder = new DecodeUTF8((s) => onText(s));

  if (!(head[0] === 0x50 && head[1] === 0x4b)) {
    // Already unzipped (a Mac unzips downloads): the file is export.xml itself.
    for (let at = 0; at < src.size; at += CHUNK) {
      const bytes = await src.read(at, Math.min(CHUNK, src.size - at));
      decoder.push(bytes, at + bytes.length >= src.size);
      onFraction((at + bytes.length) / src.size);
      await pause();
    }
    return;
  }

  const entries = await zipEntries(src);
  const entry = entries.find((x) => /(^|\/)export\.xml$/i.test(x.name));
  if (!entry) throw new Error('No export.xml inside this zip. Pick the export.zip the Health app made.');
  const local = await src.read(entry.headerOffset, 30);
  if (u32(local, 0) !== 0x04034b50) throw new Error('This zip file looks damaged. Try exporting again.');
  const dataStart = entry.headerOffset + 30 + u16(local, 26) + u16(local, 28);

  const inflate = entry.method === 8 ? new Inflate((chunk, final) => decoder.push(chunk, final)) : null;
  if (entry.method !== 8 && entry.method !== 0) throw new Error('This zip uses a format the app can’t read. Try exporting again.');
  for (let done = 0; done < entry.compSize; ) {
    const bytes = await src.read(dataStart + done, Math.min(CHUNK, entry.compSize - done));
    if (bytes.length === 0) throw new Error('The file ended early. Try exporting again.');
    done += bytes.length;
    const final = done >= entry.compSize;
    if (inflate) inflate.push(bytes, final);
    else decoder.push(bytes, final);
    onFraction(done / entry.compSize);
    await pause();
  }
}

/** Lets the screen redraw the progress bar between pieces. */
const pause = () => new Promise<void>((r) => setTimeout(r, 0));

// ---------- reading the XML ----------

const QUANTITY = {
  HKQuantityTypeIdentifierStepCount: 'steps',
  HKQuantityTypeIdentifierDistanceWalkingRunning: 'distance',
  HKQuantityTypeIdentifierFlightsClimbed: 'flights',
  HKQuantityTypeIdentifierActiveEnergyBurned: 'active_cal',
  HKQuantityTypeIdentifierAppleExerciseTime: 'exercise_min',
} as const;
type Summed = (typeof QUANTITY)[keyof typeof QUANTITY];

const AVERAGED = {
  HKQuantityTypeIdentifierRestingHeartRate: 'resting_hr',
  HKQuantityTypeIdentifierHeartRateVariabilitySDNN: 'hrv_ms',
  HKQuantityTypeIdentifierVO2Max: 'vo2max',
} as const;
type Averaged = (typeof AVERAGED)[keyof typeof AVERAGED];

const SLEEP = 'HKCategoryTypeIdentifierSleepAnalysis';

const ATTR = /([A-Za-z]+)="([^"]*)"/g;
function attrs(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  ATTR.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = ATTR.exec(tag))) out[m[1]] = m[2];
  return out;
}
const typeOf = (tag: string) => {
  const i = tag.indexOf('type="');
  return i < 0 ? '' : tag.slice(i + 6, tag.indexOf('"', i + 6));
};

/** "2024-03-01 23:10:00 -0500" → "2024-03-01T23:10:00-05:00" */
export function healthDateToIso(d: string): string {
  const m = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}) ([+-]\d{2})(\d{2})$/.exec(d.trim());
  return m ? `${m[1]}T${m[2]}${m[3]}:${m[4]}` : d;
}
/** Clock time as written, ignoring the time zone, as ms. Good for adding hours to local dates. */
const wallMs = (d: string) => Date.parse(`${d.slice(0, 10)}T${d.slice(11, 19)}Z`);
const ymd = (ms: number) => new Date(ms).toISOString().slice(0, 10);

function toMiles(value: number, unit: string): number {
  if (unit === 'km') return value * 0.621371;
  if (unit === 'm') return value / 1609.344;
  if (unit === 'yd') return value / 1760;
  if (unit === 'ft') return value / 5280;
  return value; // mi
}
const toKcal = (value: number, unit: string) => (unit === 'kJ' ? value / 4.184 : value);

const workoutName = (t: string) =>
  t
    .replace(/^HKWorkoutActivityType/, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/^Other$/, 'Workout');

type SleepAcc = { deep: number; rem: number; core: number; awake: number; plain: number; first: string; firstMs: number; last: string; lastMs: number };

/** Collects what we keep while the text streams past. Exported for tests. */
export class HealthCollector {
  private rest = '';
  // day -> kind -> source -> total. Phone and watch both count steps, so per source, then the biggest.
  private sums = new Map<string, Map<Summed, Map<string, number>>>();
  private avgs = new Map<string, Map<Averaged, { total: number; n: number }>>();
  private rings = new Map<string, { cal: number; min: number }>();
  // night key -> source -> stages
  private sleep = new Map<string, Map<string, SleepAcc>>();
  private workouts: WatchWorkout[] = [];
  private openWorkout: WatchWorkout | null = null;

  push(text: string) {
    const buf = this.rest + text;
    let pos = 0;
    for (;;) {
      const lt = buf.indexOf('<', pos);
      if (lt < 0) {
        pos = buf.length;
        break;
      }
      const gt = buf.indexOf('>', lt);
      if (gt < 0) {
        pos = lt;
        break;
      }
      this.tag(buf.slice(lt, gt + 1));
      pos = gt + 1;
    }
    this.rest = buf.slice(pos);
  }

  private tag(tag: string) {
    const c = tag.charCodeAt(1);
    if (c === 82 /* R */ && tag.startsWith('<Record ')) {
      const type = typeOf(tag);
      if (type in QUANTITY) this.quantity(QUANTITY[type as keyof typeof QUANTITY], attrs(tag));
      else if (type in AVERAGED) this.average(AVERAGED[type as keyof typeof AVERAGED], attrs(tag));
      else if (type === SLEEP) this.sleepSample(attrs(tag));
    } else if (c === 65 /* A */ && tag.startsWith('<ActivitySummary ')) {
      const a = attrs(tag);
      const cal = Number(a.activeEnergyBurned) || 0;
      const min = Number(a.appleExerciseTime) || 0;
      if (a.dateComponents && (cal > 0 || min > 0)) this.rings.set(a.dateComponents, { cal: toKcal(cal, a.activeEnergyBurnedUnit ?? 'kcal'), min });
    } else if (c === 87 /* W */ && tag.startsWith('<Workout ')) {
      const a = attrs(tag);
      const min = Number(a.duration) || 0;
      const w: WatchWorkout = {
        start: healthDateToIso(a.startDate ?? ''),
        type: workoutName(a.workoutActivityType ?? 'Workout'),
        min: a.durationUnit === 'sec' ? min / 60 : a.durationUnit === 'hr' ? min * 60 : min,
        cal: a.totalEnergyBurned ? toKcal(Number(a.totalEnergyBurned), a.totalEnergyBurnedUnit ?? 'kcal') : null,
        mi: a.totalDistance && Number(a.totalDistance) > 0 ? toMiles(Number(a.totalDistance), a.totalDistanceUnit ?? 'mi') : null,
      };
      if (a.startDate) this.workouts.push(w);
      this.openWorkout = tag.endsWith('/>') ? null : w;
    } else if (c === 87 && this.openWorkout && tag.startsWith('<WorkoutStatistics ')) {
      // Newer iPhones put the workout's calories and distance here instead.
      const a = attrs(tag);
      const sum = Number(a.sum);
      if (!(sum > 0)) return;
      if (a.type === 'HKQuantityTypeIdentifierActiveEnergyBurned' && this.openWorkout.cal == null) this.openWorkout.cal = toKcal(sum, a.unit ?? 'kcal');
      else if (/Distance/.test(a.type ?? '') && this.openWorkout.mi == null) this.openWorkout.mi = toMiles(sum, a.unit ?? 'mi');
    } else if (c === 47 /* / */ && tag === '</Workout>') {
      this.openWorkout = null;
    }
  }

  private quantity(kind: Summed, a: Record<string, string>) {
    let v = Number(a.value);
    if (!a.startDate || !Number.isFinite(v)) return;
    if (kind === 'distance') v = toMiles(v, a.unit ?? 'mi');
    else if (kind === 'active_cal') v = toKcal(v, a.unit ?? 'kcal');
    const day = a.startDate.slice(0, 10);
    let byKind = this.sums.get(day);
    if (!byKind) this.sums.set(day, (byKind = new Map()));
    let bySource = byKind.get(kind);
    if (!bySource) byKind.set(kind, (bySource = new Map()));
    const src = a.sourceName ?? '';
    bySource.set(src, (bySource.get(src) ?? 0) + v);
  }

  private average(kind: Averaged, a: Record<string, string>) {
    const v = Number(a.value);
    if (!a.startDate || !Number.isFinite(v)) return;
    const day = a.startDate.slice(0, 10);
    let byKind = this.avgs.get(day);
    if (!byKind) this.avgs.set(day, (byKind = new Map()));
    const acc = byKind.get(kind) ?? { total: 0, n: 0 };
    if (kind === 'vo2max') byKind.set(kind, { total: v, n: 1 }); // latest reading of the day
    else byKind.set(kind, { total: acc.total + v, n: acc.n + 1 });
  }

  private sleepSample(a: Record<string, string>) {
    const value = a.value ?? '';
    if (!a.startDate || !a.endDate || /InBed/.test(value)) return;
    const startMs = Date.parse(healthDateToIso(a.startDate));
    const endMs = Date.parse(healthDateToIso(a.endDate));
    if (!(endMs > startMs)) return;
    const min = (endMs - startMs) / 60000;
    // Samples from 6 PM to 6 PM belong to the same night.
    const key = ymd(wallMs(a.startDate) + 6 * 3600000);
    let bySource = this.sleep.get(key);
    if (!bySource) this.sleep.set(key, (bySource = new Map()));
    const src = a.sourceName ?? '';
    let s = bySource.get(src);
    if (!s) bySource.set(src, (s = { deep: 0, rem: 0, core: 0, awake: 0, plain: 0, first: a.startDate, firstMs: startMs, last: a.endDate, lastMs: endMs }));
    if (/Deep/.test(value)) s.deep += min;
    else if (/REM/.test(value)) s.rem += min;
    else if (/Core/.test(value)) s.core += min;
    else if (/Awake/.test(value)) s.awake += min;
    else if (/Asleep/.test(value)) s.plain += min;
    if (startMs < s.firstMs) Object.assign(s, { first: a.startDate, firstMs: startMs });
    if (endMs > s.lastMs) Object.assign(s, { last: a.endDate, lastMs: endMs });
  }

  result(): HealthImport {
    const dayKeys = new Set([...this.sums.keys(), ...this.avgs.keys(), ...this.rings.keys()]);
    const days: FitnessDay[] = [];
    for (const day of [...dayKeys].sort()) {
      const sums = this.sums.get(day);
      const best = (k: Summed) => {
        const bySource = sums?.get(k);
        return bySource && bySource.size ? Math.max(...bySource.values()) : null;
      };
      const avg = (k: Averaged) => {
        const a = this.avgs.get(day)?.get(k);
        return a && a.n ? a.total / a.n : null;
      };
      const ring = this.rings.get(day);
      const round = (n: number | null, digits = 0) => (n == null ? null : Math.round(n * 10 ** digits) / 10 ** digits);
      const row: FitnessDay = {
        day,
        steps: round(best('steps')),
        active_cal: round(ring ? ring.cal : best('active_cal')),
        exercise_min: round(ring ? ring.min : best('exercise_min')),
        distance_mi: round(best('distance'), 2),
        flights: round(best('flights')),
        resting_hr: round(avg('resting_hr')),
        hrv_ms: round(avg('hrv_ms')),
        vo2max: round(avg('vo2max'), 1),
      };
      if (Object.entries(row).some(([k, v]) => k !== 'day' && v != null)) days.push(row);
    }

    const nights: SleepNight[] = [];
    for (const bySource of this.sleep.values()) {
      // Watch and phone apps can both log a night: keep the source that saw the most sleep.
      let pick: SleepAcc | null = null;
      let pickAsleep = 0;
      for (const s of bySource.values()) {
        const asleep = s.deep + s.rem + s.core > 0 ? s.deep + s.rem + s.core : s.plain;
        if (asleep > pickAsleep) [pick, pickAsleep] = [s, asleep];
      }
      if (!pick || pickAsleep < 30) continue;
      nights.push({
        night: pick.last.slice(0, 10), // local date you woke up, like the Shortcut
        bedtime: healthDateToIso(pick.first),
        wake_time: healthDateToIso(pick.last),
        asleep_min: Math.round(pickAsleep),
        deep_min: Math.round(pick.deep),
        rem_min: Math.round(pick.rem),
        core_min: Math.round(pick.core),
        awake_min: Math.round(pick.awake),
      });
    }
    // Two groups can wake on the same date (a nap): keep the longer one.
    const byNight = new Map<string, SleepNight>();
    for (const n of nights) if ((byNight.get(n.night)?.asleep_min ?? -1) < n.asleep_min) byNight.set(n.night, n);

    const workouts = this.workouts
      .filter((w) => w.min > 0)
      .map((w) => ({ ...w, min: Math.round(w.min), cal: w.cal == null ? null : Math.round(w.cal), mi: w.mi == null ? null : Math.round(w.mi * 100) / 100 }))
      .sort((a, b) => Date.parse(b.start) - Date.parse(a.start));

    return { days, nights: [...byNight.values()].sort((a, b) => a.night.localeCompare(b.night)), workouts };
  }
}

export async function readHealthExport(src: ByteSource, onProgress: (p: ImportProgress) => void): Promise<HealthImport> {
  const collector = new HealthCollector();
  await streamExportXml(src, (s) => collector.push(s), (fraction) => onProgress({ stage: 'reading', fraction }));
  return collector.result();
}
