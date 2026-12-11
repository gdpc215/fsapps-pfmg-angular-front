import { Cycle, cycleContaining, cyclesBetween } from './cycles';
import { addDays, addMonths, dayInMonth } from './dates';
import { formatMoney } from './money';
import { Account, Entry, Statement } from './types';

const DEFAULT_CLOSING_DAY = 15;

/** Statements of an account that carry a declared balance, oldest first, one per date (the latest import wins). */
export function declaredStatements(accountId: string, statements: Statement[]): Statement[] {
  const byDate = new Map<string, Statement>();
  const ordered = statements
    .filter(s => s.accountId === accountId && s.balance !== undefined)
    .sort((a, b) => a.statementDate.localeCompare(b.statementDate) || a.importedAt.localeCompare(b.importedAt));
  for (const s of ordered) byDate.set(s.statementDate, s);
  return [...byDate.values()];
}

export interface BalanceGap {
  movements: number;
  /** The earlier balance plus the movements dated after it, up to the later statement. */
  expected: number;
  /** The later balance minus the expected one. Negative: more debt than the movements explain. */
  gap: number;
}

/** What the movements between two declared balances do not explain. Pending entries count: the available line reflects them. */
export function balanceGap(account: Account, from: Statement, to: Statement, entries: Entry[]): BalanceGap {
  const movements = entries
    .filter(e => e.accountId === account.id && e.status !== 'void' &&
      e.date > from.statementDate && e.date <= to.statementDate)
    .reduce((sum, e) => sum + (account.currency === 'PEN' ? e.amountPen : e.amount), 0);
  const expected = from.balance! + movements;
  return { movements, expected, gap: to.balance! - expected };
}

/** Closing dates with `after < date <= upTo`. */
export function closingDatesBetween(closingDay: number, after: string, upTo: string): string[] {
  const dates: string[] = [];
  for (let month = after.slice(0, 7); month <= upTo.slice(0, 7); month = addMonths(month, 1)) {
    const date = dayInMonth(month, closingDay);
    if (date > after && date <= upTo) dates.push(date);
  }
  return dates;
}

/**
 * `interest`: exactly one closing fell between the two balances, so the gap is the interest of that cycle.
 * `spans`: several closings fell between them; the gap is combined, not split.
 * `check`: no closing fell between them, so the gap is not interest.
 */
export type EstimateKind = 'interest' | 'spans' | 'check';

export interface CycleEstimate extends BalanceGap {
  kind: EstimateKind;
  from: Statement;
  to: Statement;
  closings: string[];
  /** The cycle that ended on the closing date; only for `interest`. */
  cycle?: Cycle;
  /** Estimated interest, in cents, always positive. Zero for `check` and when the gap is in the owner's favor. */
  interest: number;
}

/** One estimate per pair of consecutive declared balances of a card. Approximate by nature. */
export function cycleEstimates(card: Account, statements: Statement[], entries: Entry[]): CycleEstimate[] {
  const declared = declaredStatements(card.id, statements);
  const closingDay = card.closingDay ?? DEFAULT_CLOSING_DAY;
  return declared.slice(1).map((to, i) => {
    const from = declared[i];
    const closings = closingDatesBetween(closingDay, from.statementDate, to.statementDate);
    const kind: EstimateKind = closings.length === 0 ? 'check' : closings.length === 1 ? 'interest' : 'spans';
    const gap = balanceGap(card, from, to, entries);
    return {
      ...gap, kind, from, to, closings,
      ...(kind === 'interest' ? { cycle: cycleContaining(closingDay, closings[0]) } : {}),
      interest: kind === 'check' ? 0 : Math.max(0, -gap.gap),
    };
  });
}

/** The estimate that ends at the given statement, if it has an earlier declared balance to compare with. */
export function estimateEndingAt(statementId: string, estimates: CycleEstimate[]): CycleEstimate | undefined {
  return estimates.find(e => e.to.id === statementId);
}

export interface CycleRow {
  cycle: Cycle;
  /** Closed once any file shows a date after the cycle's end. The latest cycle stays open. */
  status: 'open' | 'closed';
  /** Sum of the cycle's movements, in PEN. */
  movements: number;
  /** Estimated interest in cents; null when it cannot be told yet. */
  interest: number | null;
  note: string;
}

/**
 * The card's cycles as the files imply them: from the cycle of the oldest date to the cycle of the newest one
 * (entry or statement date). A cycle exists as soon as a date falls in it; it is closed when a later date shows
 * the closing day has passed, and the cycle holding the newest date stays open.
 */
export function cycleLedger(card: Account, statements: Statement[], entries: Entry[]): CycleRow[] {
  const mine = entries.filter(e => e.accountId === card.id && e.status !== 'void');
  const dates = [
    ...mine.map(e => e.date),
    ...statements.filter(s => s.accountId === card.id).map(s => s.statementDate),
  ].sort();
  if (!dates.length) return [];
  const last = dates[dates.length - 1];
  const estimates = cycleEstimates(card, statements, entries);

  const declared = declaredStatements(card.id, statements);
  return cyclesBetween(card.closingDay ?? DEFAULT_CLOSING_DAY, dates[0], last).map<CycleRow>((cycle, index) => {
    // The first cycle usually starts before the loaded history, so its movements are incomplete.
    const partial = index === 0 ? ' The history before the first file is not loaded, so this cycle is partial.' : '';
    const movements = mine
      .filter(e => e.date >= cycle.start && e.date <= cycle.end)
      .reduce((sum, e) => sum + e.amountPen, 0);
    if (cycle.end >= last) {
      return { cycle, status: 'open', movements, interest: null, note: `Interest is known once the cycle closes.${partial}` };
    }
    const single = estimates.find(e => e.kind === 'interest' && e.closings[0] === cycle.end);
    if (single) {
      return {
        cycle, status: 'closed', movements, interest: single.interest,
        note: `Owed ${formatMoney(-single.from.balance!)} on ${single.from.statementDate}, ${formatMoney(-single.to.balance!)} on ${single.to.statementDate}.${partial}`,
      };
    }
    const combined = estimates.find(e => e.kind === 'spans' && e.closings.includes(cycle.end));
    if (combined) {
      const lastClosing = combined.closings[combined.closings.length - 1];
      return cycle.end === lastClosing
        ? { cycle, status: 'closed', movements, interest: combined.interest,
            note: `Combined with the ${combined.closings.length - 1} cycle(s) before it: no balance was declared in between.${partial}` }
        : { cycle, status: 'closed', movements, interest: null, note: `Included in the figure of the cycle ending ${lastClosing}.${partial}` };
    }
    const before = declared.some(s => s.statementDate < cycle.end);
    const after = declared.some(s => s.statementDate >= cycle.end);
    const missing = !before && !after ? 'before or after' : !before ? 'before' : 'after';
    return { cycle, status: 'closed', movements, interest: null,
      note: `No balance was declared ${missing} this closing, so the interest cannot be worked out.${partial}` };
  });
}

/**
 * The statements whose balances can decide a cycle's interest: those dated in the cycle or the one after it,
 * plus the last one before and the first one after the closing when they are further away. Oldest first.
 */
export function statementsAround(card: Account, cycle: Cycle, statements: Statement[]): Statement[] {
  const mine = statements
    .filter(s => s.accountId === card.id)
    .sort((a, b) => a.statementDate.localeCompare(b.statementDate) || a.importedAt.localeCompare(b.importedAt));
  const nextEnd = cycleContaining(card.closingDay ?? DEFAULT_CLOSING_DAY, addDays(cycle.end, 1)).end;
  const nearest = new Set([
    [...mine].reverse().find(s => s.statementDate < cycle.end),
    mine.find(s => s.statementDate >= cycle.end),
  ]);
  return mine.filter(s => nearest.has(s) || (s.statementDate >= cycle.start && s.statementDate <= nextEnd));
}

/** One sentence for the import result. */
export function describeEstimate(estimate: CycleEstimate | undefined): string {
  if (!estimate) return 'no earlier declared balance to compare with';
  const { kind, interest, gap, closings, cycle } = estimate;
  if (kind === 'check') {
    return `no cycle closed since ${estimate.from.statementDate}; the movements differ from the balances by ${formatMoney(gap)}`;
  }
  const where = kind === 'interest'
    ? `the cycle ending ${cycle!.end}`
    : `the ${closings.length} cycles ending ${closings[0]} to ${closings[closings.length - 1]} (not split)`;
  if (interest > 0) return `interest ≈ ${formatMoney(interest)} for ${where}`;
  return gap > 0
    ? `no interest for ${where}: the debt is ${formatMoney(gap)} lower than the movements explain`
    : `no interest detected for ${where}`;
}
