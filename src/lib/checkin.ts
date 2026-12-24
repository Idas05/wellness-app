import type { BodyEntry } from './body';
import { series } from './body';
import { calculatePlan, type CalorieProfile, type FoodEntry } from './nutrition';
import { shiftDay } from './streaks';
import { fmtW } from './units';

/**
 * Weekly check-in: compares how your weight is actually moving with what your goal expects,
 * and nudges the daily calorie target when the two don't line up. Nothing changes until you tap to apply.
 */

/** Weigh-ins over this many days make up the trend. */
const WINDOW_DAYS = 28;
/** The trend needs weigh-ins spread over at least this long. */
const MIN_SPAN_DAYS = 14;
const MIN_WEIGH_INS = 3;
/** Food logged on at least this many of the last 14 days, so we know the target was really followed. */
const MIN_LOGGED_DAYS = 10;
/** One nudge at a time, and never more than this far from the formula. */
export const STEP = 150;
const MAX_ADJUST = 500;
/** Wait this long after a change before suggesting another, so the new target has time to show. */
const COOLDOWN_DAYS = 14;

export type WeightTrend = {
  latest: number;
  /** lb per week, from a straight line through the weigh-ins. Negative means losing. */
  perWeek: number;
  /** lb gained (+) or lost (−) from the first to the last weigh-in in the window. */
  change: number;
  days: number;
  weighIns: number;
};

const dayNum = (key: string) => {
  const [y, m, d] = key.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / 86400000;
};

export function weightTrend(entries: BodyEntry[], today: string): WeightTrend | null {
  const from = shiftDay(today, -(WINDOW_DAYS - 1));
  const pts = series(entries, 'weight').filter((p) => p.date >= from && p.date <= today);
  if (!pts.length) return null;
  const latest = pts[pts.length - 1].value;
  const days = dayNum(pts[pts.length - 1].date) - dayNum(pts[0].date);
  if (pts.length < 2 || days < 1) return { latest, perWeek: 0, change: 0, days, weighIns: pts.length };
  // Least-squares slope, so one heavy or light morning doesn't swing it.
  const xs = pts.map((p) => dayNum(p.date));
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = pts.reduce((a, p) => a + p.value, 0) / pts.length;
  let num = 0;
  let den = 0;
  pts.forEach((p, i) => {
    num += (xs[i] - mx) * (p.value - my);
    den += (xs[i] - mx) ** 2;
  });
  const perDay = den ? num / den : 0;
  return { latest, perWeek: Math.round(perDay * 7 * 10) / 10, change: Math.round((latest - pts[0].value) * 10) / 10, days, weighIns: pts.length };
}

export type Suggestion = {
  /** Change to the daily target in calories (negative means eat less). */
  delta: number;
  from: number;
  to: number;
  why: string;
};

/** What the trend should look like for the goal, in lb per week. */
function expectedRange(goal: 'lose' | 'gain' | 'maintain'): [number, number] {
  if (goal === 'lose') return [-2, -0.4];
  if (goal === 'gain') return [0.2, 1];
  return [-0.5, 0.5];
}

const fmt = (n: number) => fmtW(Math.abs(n));

export function suggestAdjust(
  profile: CalorieProfile,
  entries: BodyEntry[],
  food: Record<string, FoodEntry[]>,
  today: string,
  foodToday: string,
): Suggestion | null {
  if (!profile.activity) return null;
  if (profile.adjustedOn && dayNum(today) - dayNum(profile.adjustedOn) < COOLDOWN_DAYS) return null;
  const trend = weightTrend(entries, today);
  if (!trend || trend.weighIns < MIN_WEIGH_INS || trend.days < MIN_SPAN_DAYS) return null;
  // Only the 14 days before today: today's log isn't finished yet.
  const logged = Array.from({ length: 14 }, (_, i) => shiftDay(foodToday, -(i + 1))).filter((d) => (food[d] ?? []).length > 0).length;
  if (logged < MIN_LOGGED_DAYS) return null;

  const plan = calculatePlan(profile);
  const [low, high] = expectedRange(plan.goal);
  const current = profile.calorieAdjust ?? 0;
  const weeks = Math.max(2, Math.round(trend.days / 7));
  let delta = 0;
  let why = '';
  if (trend.perWeek > high) {
    delta = -STEP;
    why =
      plan.goal === 'lose'
        ? `Your weight has ${trend.perWeek > 0 ? `gone up ${fmt(trend.change)}` : `only dropped ${fmt(trend.change)}`} in ${weeks} weeks, slower than the about ${fmtW(1)} a week your goal needs.`
        : plan.goal === 'gain'
          ? `You've gained ${fmt(trend.change)} in ${weeks} weeks. That's faster than about ${fmtW(1)} a week, so more of it may be fat than muscle.`
          : `Your weight has gone up ${fmt(trend.change)} in ${weeks} weeks while you're trying to hold steady.`;
  } else if (trend.perWeek < low) {
    delta = STEP;
    why =
      plan.goal === 'lose'
        ? `You've lost ${fmt(trend.change)} in ${weeks} weeks. That's faster than ${fmtW(2)} a week, which can cost muscle.`
        : plan.goal === 'gain'
          ? `Your weight has ${trend.perWeek < 0 ? `dropped ${fmt(trend.change)}` : `only gone up ${fmt(trend.change)}`} in ${weeks} weeks, slower than your goal needs.`
          : `Your weight has dropped ${fmt(trend.change)} in ${weeks} weeks while you're trying to hold steady.`;
  } else return null;

  const next = Math.max(-MAX_ADJUST, Math.min(MAX_ADJUST, current + delta));
  if (next === current) return null;
  const to = calculatePlan({ ...profile, calorieAdjust: next }).dailyCalories;
  // Already at the lowest safe target: nothing to lower.
  if (to === plan.dailyCalories) return null;
  return { delta: to - plan.dailyCalories, from: plan.dailyCalories, to, why };
}

/** The profile with the suggestion applied, ready to save. */
export function applyAdjust(profile: CalorieProfile, s: Suggestion, today: string): CalorieProfile {
  const next = Math.max(-MAX_ADJUST, Math.min(MAX_ADJUST, (profile.calorieAdjust ?? 0) + Math.sign(s.delta) * STEP));
  return { ...profile, calorieAdjust: next, adjustedOn: today };
}
