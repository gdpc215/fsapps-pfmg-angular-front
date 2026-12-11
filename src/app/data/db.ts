import Dexie, { Table } from 'dexie';
import { LedgerState } from '../domain/import-plan';
import { Account, Alias, Category, Entry, Line, Recurring, RecurringMatch, Rule, Statement } from '../domain/types';

export const DB_NAME = 'pfmg';

export class LedgerDb extends Dexie {
  accounts!: Table<Account, string>;
  statements!: Table<Statement, string>;
  lines!: Table<Line, string>;
  entries!: Table<Entry, string>;
  categories!: Table<Category, string>;
  rules!: Table<Rule, string>;
  aliases!: Table<Alias, string>;
  recurrings!: Table<Recurring, string>;
  matches!: Table<RecurringMatch, string>;

  constructor(name = DB_NAME) {
    super(name);
    this.version(1).stores({
      accounts: 'id',
      statements: 'id, accountId',
      lines: 'id, statementId, accountId',
      entries: 'id, accountId, date',
      categories: 'id',
      rules: 'id',
      aliases: 'id',
      recurrings: 'id',
      matches: 'id, recurringId',
    });
    // Cycle closes were typed by hand; interest is now estimated from the statements.
    this.version(2).stores({ cycleCloses: null });
  }
}

export interface Snapshot extends LedgerState {
  accounts: Account[];
}

export const EMPTY_SNAPSHOT: Snapshot = {
  accounts: [], statements: [], lines: [], entries: [], categories: [], rules: [], aliases: [],
  recurrings: [], matches: [],
};

export type TableName = keyof Snapshot;
export const TABLE_NAMES = Object.keys(EMPTY_SNAPSHOT) as TableName[];
