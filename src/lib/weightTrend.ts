/**
 * Weight trend: a straight line fitted through your recent weigh-ins, and when that line reaches your goal weight.
 * Day-to-day weight jumps around with water and food, so the line looks at the last 8 weeks instead of just the last two numbers.
 */

export type WeighIn = { date: string; value: number };

export type WeightTrend =
  /** Fewer than two weigh-ins at least a week apart. */
  | { status: 'need-more'; weighIns: number }
  | {
      status: 'reached' | 'toward' | 'away' | 'flat';
      /** Pounds per week. Negative means losing. */
      perWeek: number;
      /** Where the line sits on your first and latest weigh-in date in the window, for drawing it. */
      line: { from: WeighIn; to: WeighIn };
      /** Trend weight on your latest weigh-in. */
      current: number;
      /** Only for 'toward': the date the line reaches your goal, and how many weeks from your latest weigh-in. */
      goalDate?: string;
      weeksToGoal?: number;
    };

const WINDOW_DAYS = 56;
const MIN_SPAN_DAYS = 7;
/** Slower than this counts as holding steady. */
const FLAT_LB_PER_WEEK = 0.1;
/** Within this of the goal counts as there. */
const REACHED_LB = 0.5;
/** Past this a date is too far out to mean much. */
export const MAX_WEEKS = 104;

const dayNum = (d: string) => {
  const [y, m, day] = d.split('-').map(Number);
  return Date.UTC(y, m - 1, day) / 86_400_000;
};

const dateOf = (n: number) => new Date(Math.round(n) * 86_400_000).toISOString().slice(0, 10);

/** Points must be oldest first, one per day (as `series()` returns them). */
export function weightTrend(points: WeighIn[], goalLb: number | null | undefined): WeightTrend {
  if (!points.length) return { status: 'need-more', weighIns: 0 };
  const lastDay = dayNum(points[points.length - 1].date);
  let recent = points.filter((p) => lastDay - dayNum(p.date) <= WINDOW_DAYS);
  // A long gap: use your last two weigh-ins so there's still something to go on.
  if (recent.length < 2) recent = points.slice(-2);
  const xs = recent.map((p) => dayNum(p.date));
  if (recent.length < 2 || xs[xs.length - 1] - xs[0] < MIN_SPAN_DAYS) return { status: 'need-more', weighIns: points.length };

  // Least squares line: value = a + b * day.
  const n = recent.length;
  const mx = xs.reduce((s, x) => s + x, 0) / n;
  const my = recent.reduce((s, p) => s + p.value, 0) / n;
  let sxy = 0;
  let sxx = 0;
  recent.forEach((p, i) => {
    sxy += (xs[i] - mx) * (p.value - my);
    sxx += (xs[i] - mx) ** 2;
  });
  const perDay = sxx ? sxy / sxx : 0;
  const at = (x: number) => my + perDay * (x - mx);
  const perWeek = perDay * 7;
  const current = at(xs[n - 1]);
  const line = { from: { date: recent[0].date, value: at(xs[0]) }, to: { date: recent[n - 1].date, value: current } };
  const base = { perWeek, line, current };

  if (!goalLb || goalLb <= 0) return { ...base, status: Math.abs(perWeek) < FLAT_LB_PER_WEEK ? 'flat' : 'away' };

  const gap = goalLb - current;
  const latest = points[points.length - 1].value;
  // Close enough, or your latest weigh-in is already at or past the goal.
  if (Math.abs(gap) <= REACHED_LB || Math.sign(goalLb - latest) !== Math.sign(gap)) return { ...base, status: 'reached' };
  if (Math.abs(perWeek) < FLAT_LB_PER_WEEK) return { ...base, status: 'flat' };
  if (Math.sign(perWeek) !== Math.sign(gap)) return { ...base, status: 'away' };

  const days = gap / perDay;
  return { ...base, status: 'toward', weeksToGoal: days / 7, goalDate: dateOf(xs[n - 1] + days) };
}
