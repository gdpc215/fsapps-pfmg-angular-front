/** Builders for specs. All values are made up. */
import { LedgerState, StatementFile } from './import-plan';
import { seedData } from './seed';
import { Account, Entry, ParsedRow } from './types';

let seq = 0;

export const row = (o: Partial<ParsedRow> = {}): ParsedRow => ({
  row: ++seq, date: '2026-10-20', description: 'SHOP ONE', currency: 'PEN', amount: -1250, ...o,
});

export const entry = (o: Partial<Entry> = {}): Entry => ({
  id: `e${++seq}`, accountId: 'card', date: '2026-10-20', description: 'SHOP ONE', currency: 'PEN',
  amount: -1250, amountPen: o.amount ?? -1250, categoryId: null, categorySource: null, note: '',
  status: 'posted', source: 'statement', createdAt: '2026-10-20T00:00:00Z', ...o,
});

export const card: Account = {
  id: 'card', name: 'Card', kind: 'card', currency: 'PEN', fileNamePatterns: ['card'], closingDay: 15,
};
export const bank: Account = { id: 'bank', name: 'Bank', kind: 'bank', currency: 'PEN', fileNamePatterns: ['bank'] };

export const emptyState = (): LedgerState => {
  const { categories, rules, aliases } = seedData();
  return { entries: [], lines: [], statements: [], categories, rules, aliases, recurrings: [], matches: [] };
};

export const file = (statementDate: string, rows: ParsedRow[], hash = statementDate): StatementFile => ({
  fileName: `${hash}.xlsx`, fileHash: hash, statementDate, rows, sheetCount: 1,
});
