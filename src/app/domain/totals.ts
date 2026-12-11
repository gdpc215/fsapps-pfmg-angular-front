import { balanceGap, declaredStatements } from './interest';
import { Account, Category, Entry, Statement } from './types';

export function isTransfer(entry: Entry, categories: Map<string, Category>): boolean {
  return !!entry.categoryId && categories.get(entry.categoryId)?.kind === 'transfer';
}

export interface CategoryTotal {
  categoryId: string | null;
  total: number;
  count: number;
}

export interface Totals {
  income: number;
  expense: number;
  pendingCount: number;
  byCategory: CategoryTotal[];
}

/** Income and expense by sign, in PEN. Void entries and transfers are left out. */
export function totals(entries: Entry[], categories: Map<string, Category>): Totals {
  const counted = entries.filter(e => e.status !== 'void' && !isTransfer(e, categories));
  const byCategory = new Map<string | null, CategoryTotal>();
  let income = 0;
  let expense = 0;
  for (const e of counted) {
    if (e.amountPen > 0) income += e.amountPen;
    else expense += e.amountPen;
    const row = byCategory.get(e.categoryId) ?? { categoryId: e.categoryId, total: 0, count: 0 };
    row.total += e.amountPen;
    row.count++;
    byCategory.set(e.categoryId, row);
  }
  return {
    income,
    expense,
    pendingCount: counted.filter(e => e.status === 'pending').length,
    byCategory: [...byCategory.values()].sort((a, b) => Math.abs(b.total) - Math.abs(a.total)),
  };
}

/** The most recent statement of an account that carries a balance. */
export function latestBalance(accountId: string, statements: Statement[]): Statement | undefined {
  return declaredStatements(accountId, statements).pop();
}

export interface BalanceCheck {
  from: Statement;
  to: Statement;
  expected: number;
  /** Bank balance minus the expected one. */
  difference: number;
}

/**
 * Compares the last two entered balances with the movements between them. Same-day timing can
 * cause false differences, so this only reports.
 */
export function balanceCheck(account: Account, statements: Statement[], entries: Entry[]): BalanceCheck | undefined {
  const [from, to] = declaredStatements(account.id, statements).slice(-2);
  if (!to) return undefined;
  const { expected, gap } = balanceGap(account, from, to, entries);
  return { from, to, expected, difference: gap };
}
