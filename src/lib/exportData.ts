import { loadEntries, METRICS } from './body';
import { exportCsv } from './exportCsv';
import { allFoods, MEALS, mealOf, todayKey } from './nutrition';
import { lenUnit, showLen, showW, wUnit } from './units';
import { historyCsv, loadHistory } from './workout';

/** Your own copy of your logs, as spreadsheets that open in Excel, Numbers or Google Sheets. */

const cell = (v: string | number | undefined) => {
  const s = v === undefined ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const toCsv = (rows: (string | number | undefined)[][]) => rows.map((r) => r.map(cell).join(',')).join('\n') + '\n';

export async function exportFood() {
  const log = await allFoods();
  const rows: (string | number | undefined)[][] = [['Date', 'Meal', 'Food', 'Calories', 'Protein (g)', 'Carbs (g)', 'Fat (g)']];
  for (const day of Object.keys(log).sort()) {
    for (const f of log[day]) {
      rows.push([day, MEALS.find((m) => m.id === mealOf(f))?.label, f.name, Math.round(f.calories), f.protein, f.carbs, f.fat]);
    }
  }
  // Nothing logged: say so instead of handing over a file that's only a header row.
  if (rows.length > 1) await exportCsv(`food-log-${todayKey()}.csv`, toCsv(rows));
  return rows.length - 1;
}

export async function exportBody() {
  const entries = await loadEntries();
  const rows: (string | number | undefined)[][] = [['Date', ...METRICS.map((m) => `${m.label} (${m.unit === 'lb' ? wUnit() : lenUnit()})`)]];
  for (const e of [...entries].sort((a, b) => a.date.localeCompare(b.date))) {
    rows.push([e.date, ...METRICS.map((m) => {
      const v = e.values[m.key];
      return v === undefined ? undefined : m.unit === 'lb' ? showW(v) : showLen(v);
    })]);
  }
  if (rows.length > 1) await exportCsv(`weight-and-measurements-${todayKey()}.csv`, toCsv(rows));
  return rows.length - 1;
}

export async function exportWorkouts() {
  const history = await loadHistory();
  if (history?.length) await exportCsv(`workout-progress-${todayKey()}.csv`, historyCsv(history));
  return history?.length ?? 0;
}
