import { Injectable } from '@angular/core';
import { RawImportRow } from '../models/import-batch.model';
import { Transaction, AccountType } from '../models/transaction.model';
import { DuplicationCollection } from '../models/duplication-collection.model';

export type DuplicationFlag = 'NONE' | 'AUTO_DUPLICATE' | 'POTENTIAL_DUPLICATE';

export interface AnnotatedImportRow {
  raw: RawImportRow;
  flag: DuplicationFlag;
  matchingTransaction?: Transaction;
  subcategoryId?: string;
  note?: string;
  pendingFlag?: boolean;
  checked: boolean;
}

@Injectable({ providedIn: 'root' })
export class DuplicationLogicService {

  annotate(
    incoming: RawImportRow[],
    existing: Transaction[],
    collections: DuplicationCollection[],
    accountId: string,
    accountType: AccountType,
    boolP2Enabled: boolean
  ): AnnotatedImportRow[] {
    // ACTIVE and PENDING rows of this account: a re-exported pending row must not be imported twice
    const candidates = existing.filter(
      t => t.accountId === accountId && (t.strStatus === 'ACTIVE' || t.strStatus === 'PENDING')
    );
    // Multiset matching: each stored row can explain at most one incoming row,
    // so legitimate identical same-day rows are not collapsed.
    const consumed = new Set<string>();
    return incoming.map(row =>
      this.annotateRow(row, candidates, consumed, collections, accountType, boolP2Enabled)
    );
  }

  /**
   * Warns when the import may leave a gap: the oldest imported row is newer than
   * the newest stored row of the account (exports are capped, so snapshots must overlap).
   */
  coverageGap(incoming: RawImportRow[], existing: Transaction[], accountId: string): string | null {
    const stored = existing
      .filter(t => t.accountId === accountId && t.strStatus !== 'DELETED')
      .map(t => t.dateTransaction);
    if (stored.length === 0 || incoming.length === 0) return null;
    const newestStored  = stored.reduce((a, b) => (a > b ? a : b));
    const oldestIncoming = incoming.map(r => r.dateTransaction).reduce((a, b) => (a < b ? a : b));
    return oldestIncoming > newestStored
      ? `Possible gap: the oldest row in this file (${oldestIncoming}) is newer than the latest stored transaction (${newestStored}). Movements in between may be missing.`
      : null;
  }

  /** Operation numbers like 00000001/2/3 (interest, maintenance, ITF) repeat; they identify nothing. */
  isConstantOperationNumber(op: string): boolean {
    return op.replace(/^0+/, '').length <= 2;
  }

  private annotateRow(
    row: RawImportRow,
    existing: Transaction[],
    consumed: Set<string>,
    collections: DuplicationCollection[],
    accountType: AccountType,
    boolP2Enabled: boolean
  ): AnnotatedImportRow {
    const take = (pred: (t: Transaction) => boolean): Transaction | undefined => {
      const hit = existing.find(t => !consumed.has(t.id) && pred(t));
      if (hit) consumed.add(hit.id);
      return hit;
    };

    // D1: debit only, keyed on operation number + date + amount
    if (accountType === 'DEBIT_ACCOUNT' && row.strOperationNumber &&
        !this.isConstantOperationNumber(row.strOperationNumber)) {
      const d1 = take(t =>
        t.strOperationNumber === row.strOperationNumber &&
        t.dateTransaction    === row.dateTransaction &&
        this.amountsMatch(t.decAmount, row.amount)
      );
      if (d1) return { raw: row, flag: 'AUTO_DUPLICATE', matchingTransaction: d1, checked: false };
    }

    // A1: exact match
    const a1 = take(t =>
      t.dateTransaction === row.dateTransaction &&
      t.strDescription  === row.description &&
      t.strCurrency     === row.currency &&
      this.amountsMatch(t.decAmount, row.amount)
    );
    if (a1) return { raw: row, flag: 'AUTO_DUPLICATE', matchingTransaction: a1, checked: false };

    // A2: USD floating date
    if (row.currency === 'USD') {
      const a2 = take(t =>
        t.strCurrency    === 'USD' &&
        t.strDescription === row.description &&
        this.amountsMatch(t.decAmount, row.amount) &&
        this.daysDiff(t.dateTransaction, row.dateTransaction) <= 3
      );
      if (a2) return { raw: row, flag: 'AUTO_DUPLICATE', matchingTransaction: a2, checked: false };
    }

    // P1: prefix + amount + date
    const desc10 = row.description.slice(0, 10).toLowerCase();
    const p1 = take(t =>
      this.amountsMatch(t.decAmount, row.amount) &&
      t.strDescription.slice(0, 10).toLowerCase() === desc10 &&
      this.daysDiff(t.dateTransaction, row.dateTransaction) <= 3
    );
    if (p1) return { raw: row, flag: 'POTENTIAL_DUPLICATE', matchingTransaction: p1, checked: true };

    // P2: amount + date (opt-in)
    if (boolP2Enabled) {
      const p2 = take(t =>
        this.amountsMatch(t.decAmount, row.amount) &&
        this.daysDiff(t.dateTransaction, row.dateTransaction) <= 3
      );
      if (p2) return { raw: row, flag: 'POTENTIAL_DUPLICATE', matchingTransaction: p2, checked: true };
    }

    // P3: collection-based
    for (const col of collections) {
      const inHit = col.strings.find(s => row.description.toLowerCase().includes(s.toLowerCase()));
      if (inHit) {
        const p3 = take(t => {
          const exHit = col.strings.some(s => t.strDescription.toLowerCase().includes(s.toLowerCase()));
          return exHit &&
            this.amountsMatch(t.decAmount, row.amount) &&
            t.strCurrency === row.currency &&
            this.daysDiff(t.dateTransaction, row.dateTransaction) <= 3;
        });
        if (p3) return { raw: row, flag: 'POTENTIAL_DUPLICATE', matchingTransaction: p3, checked: true };
      }
    }

    return { raw: row, flag: 'NONE', checked: true };
  }

  private amountsMatch(a: number, b: number): boolean {
    return Math.abs(a - b) < 0.001;
  }

  private daysDiff(dateA: string, dateB: string): number {
    return Math.abs(new Date(dateA).getTime() - new Date(dateB).getTime()) / 86_400_000;
  }
}
