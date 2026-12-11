const pad = (n: number) => String(n).padStart(2, '0');

export function isoDate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Today in local time (`toISOString` is already tomorrow on Lima evenings). */
export function today(): string {
  return isoDate(new Date());
}

/** `month` is 1-12. */
export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Builds a date, or undefined when the parts do not name a real day. `month` is 1-12. */
export function makeDate(year: number, month: number, day: number): string | undefined {
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) {
    return undefined;
  }
  return `${year}-${pad(month)}-${pad(day)}`;
}

const utc = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

export function daysBetween(a: string, b: string): number {
  return Math.abs(utc(a) - utc(b)) / 86_400_000;
}

export function addDays(iso: string, days: number): string {
  return new Date(utc(iso) + days * 86_400_000).toISOString().slice(0, 10);
}

/** Adds months to a `YYYY-MM` string. */
export function addMonths(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number);
  const total = y * 12 + (m - 1) + delta;
  return `${Math.floor(total / 12)}-${pad((total % 12) + 1)}`;
}

/** The given day of a `YYYY-MM` month, clamped to the month's length. */
export function dayInMonth(month: string, day: number): string {
  const [y, m] = month.split('-').map(Number);
  return `${month}-${pad(Math.min(day, daysInMonth(y, m)))}`;
}
