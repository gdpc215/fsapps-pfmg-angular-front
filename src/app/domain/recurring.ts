import { addDays, addMonths, dayInMonth, daysBetween } from './dates';
import { newId } from './ids';
import { Entry, Recurring, RecurringMatch } from './types';

export type RecurringStatus = 'done' | 'pending' | 'notYetDue' | 'notConfigured';

export function periodOf(recurring: Recurring, date: string): string {
  return recurring.frequency === 'monthly' ? date.slice(0, 7) : date.slice(0, 4);
}

export function previousPeriod(recurring: Recurring, period: string): string {
  return recurring.frequency === 'monthly' ? addMonths(period, -1) : String(Number(period) - 1);
}

export function targetDate(recurring: Recurring, period: string): string | undefined {
  if (!recurring.day) return undefined;
  const month = recurring.frequency === 'monthly'
    ? period
    : `${period}-${String(recurring.month ?? 1).padStart(2, '0')}`;
  return dayInMonth(month, recurring.day);
}

export function recurringStatus(
  recurring: Recurring, period: string, matches: RecurringMatch[], todayDate: string,
): RecurringStatus {
  if (matches.some(m => m.recurringId === recurring.id && m.period === period)) return 'done';
  const target = targetDate(recurring, period);
  if (!target) return 'notConfigured';
  return todayDate < addDays(target, -(recurring.dayRange ?? 0)) ? 'notYetDue' : 'pending';
}

function fits(recurring: Recurring, entry: Entry, period: string): boolean {
  if (entry.accountId !== recurring.accountId || entry.status !== 'posted' || entry.source === 'interest') return false;
  if (recurring.currency && entry.currency !== recurring.currency) return false;
  if (recurring.amount !== undefined) {
    if (Math.sign(entry.amount) !== Math.sign(recurring.amount)) return false;
    if (Math.abs(Math.abs(entry.amount) - Math.abs(recurring.amount)) > (recurring.amountRange ?? 0)) return false;
  }
  if (recurring.text && !entry.description.toLowerCase().includes(recurring.text.toLowerCase())) return false;
  const target = targetDate(recurring, period);
  if (!target) return periodOf(recurring, entry.date) === period;
  return daysBetween(entry.date, target) <= (recurring.dayRange ?? 0);
}

/** New automatic matches for the periods touched by `dates`. One match per period; an entry is used once. */
export function findRecurringMatches(
  recurrings: Recurring[], matches: RecurringMatch[], entries: Entry[], dates: string[], todayDate: string,
): RecurringMatch[] {
  const found: RecurringMatch[] = [];
  const usedEntries = new Set(matches.map(m => m.entryId));
  const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date));

  for (const recurring of recurrings) {
    if (recurring.mode !== 'auto') continue;
    const periods = new Set([...dates, todayDate].map(d => periodOf(recurring, d)));
    for (const period of [...periods].sort()) {
      if (matches.some(m => m.recurringId === recurring.id && m.period === period)) continue;
      const entry = sorted.find(e => !usedEntries.has(e.id) && fits(recurring, e, period));
      if (!entry) continue;
      usedEntries.add(entry.id);
      found.push({ id: newId(), recurringId: recurring.id, period, entryId: entry.id, doneOn: todayDate, mode: 'auto' });
    }
  }
  return found;
}
