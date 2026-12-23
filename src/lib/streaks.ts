/** Streaks and the week at a glance, worked out from what you already log. Nothing new is stored. */

/** YYYY-MM-DD for `days` days before the given key. */
export function shiftDay(key: string, days: number): string {
  const [y, m, d] = key.split('-').map(Number);
  const dt = new Date(y, m - 1, d + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

/**
 * Days in a row that count, ending today. Today not done yet doesn't break the streak
 * (it's still open), so the count starts from yesterday in that case.
 */
export function dayStreak(counts: (day: string) => boolean, today: string): number {
  let day = counts(today) ? today : shiftDay(today, -1);
  let n = 0;
  while (counts(day) && n < 3650) {
    n++;
    day = shiftDay(day, -1);
  }
  return n;
}

/** The 7 days ending today, oldest first. */
export function lastWeek(today: string): string[] {
  return Array.from({ length: 7 }, (_, i) => shiftDay(today, i - 6));
}

/** Average of the numbers given, skipping days with nothing, rounded. null when there's nothing. */
export function average(values: (number | null | undefined)[]): number | null {
  const v = values.filter((x): x is number => typeof x === 'number' && x > 0);
  return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null;
}
