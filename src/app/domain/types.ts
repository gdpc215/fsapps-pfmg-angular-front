/** Domain model. Money is integer cents; dates are local `YYYY-MM-DD` strings. */

export type Currency = 'PEN' | 'USD';
export type AccountKind = 'bank' | 'card';
export type EntryStatus = 'posted' | 'pending' | 'void';
export type EntrySource = 'statement' | 'manual' | 'interest';
export type CategoryKind = 'expense' | 'income' | 'transfer';
export type MatchType = 'startsWith' | 'contains' | 'endsWith' | 'equals';

export interface Account {
  id: string;
  name: string;
  kind: AccountKind;
  currency: Currency;
  /** Text fragments that identify this account in an export file name. */
  fileNamePatterns: string[];
  closingDay?: number;
  paymentDay?: number;
  /** Card only: the total credit line, in cents. When set, balances are entered as the available line. */
  creditLimit?: number;
  /** Position in lists; unset until the user reorders. */
  order?: number;
}

/** One imported bank file. */
export interface Statement {
  id: string;
  accountId: string;
  statementDate: string;
  fileName: string;
  fileHash: string;
  importedAt: string;
  oldestDate: string;
  newestDate: string;
  /** Signed, in the account currency. A card debt is negative. */
  balance?: number;
  usdRate?: number;
  undo: UndoJournal;
}

export interface UndoJournal {
  insertedEntryIds: string[];
  previousEntries: Entry[];
  insertedMatchIds: string[];
}

/** What the bank said in one file. Never edited. */
export interface Line {
  id: string;
  statementId: string;
  accountId: string;
  /** null when the user chose to skip the line. */
  entryId: string | null;
  row: number;
  date: string;
  description: string;
  currency: Currency;
  amount: number;
  operationNumber?: string;
}

/** What actually happened. Collects one line from every statement that shows it. */
export interface Entry {
  id: string;
  accountId: string;
  date: string;
  description: string;
  currency: Currency;
  amount: number;
  amountPen: number;
  categoryId: string | null;
  categorySource: 'rule' | 'manual' | 'transfer' | null;
  note: string;
  status: EntryStatus;
  source: EntrySource;
  createdAt: string;
  operationNumber?: string;
  transferGroupId?: string;
  /** The user chose to keep this entry although a later statement no longer shows it. */
  keptWhenVanished?: boolean;
}

export interface Category {
  id: string;
  name: string;
  parentId: string | null;
  kind: CategoryKind;
}

export interface Rule {
  id: string;
  categoryId: string;
  text: string;
  matchType: MatchType;
  priority: number;
}

/** Descriptions that mean the same merchant. */
export interface Alias {
  id: string;
  name: string;
  strings: string[];
}

export interface Recurring {
  id: string;
  name: string;
  note: string;
  accountId: string;
  frequency: 'monthly' | 'yearly';
  mode: 'manual' | 'auto';
  currency?: Currency;
  /** Signed approximate amount. */
  amount?: number;
  amountRange?: number;
  text?: string;
  day?: number;
  month?: number;
  dayRange?: number;
}

export interface RecurringMatch {
  id: string;
  recurringId: string;
  /** `YYYY-MM` or `YYYY`. */
  period: string;
  entryId?: string;
  doneOn: string;
  mode: 'manual' | 'auto';
}

/** A parsed row of a bank file. */
export interface ParsedRow {
  row: number;
  date: string;
  description: string;
  currency: Currency;
  amount: number;
  operationNumber?: string;
}
