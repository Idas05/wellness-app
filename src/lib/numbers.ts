/** What's typed into a number box: digits and at most one decimal point ("1..0.0" becomes "1.00"). */
export function decimalText(t: string): string {
  const clean = t.replace(/[^0-9.]/g, '');
  const dot = clean.indexOf('.');
  return dot < 0 ? clean : clean.slice(0, dot + 1) + clean.slice(dot + 1).replace(/\./g, '');
}

/** Whole numbers only. */
export const digitsText = (t: string) => t.replace(/[^0-9]/g, '');

/** Rounded to one decimal place, without floating point leftovers like 2.0999999999999996. */
export const round1 = (n: number) => Math.round(n * 10) / 10;
