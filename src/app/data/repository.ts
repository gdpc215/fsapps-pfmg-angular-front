import { applyRules } from '../domain/categorize';
import { today } from '../domain/dates';
import { newId } from '../domain/ids';
import { ImportChanges, ImportRefused, planUndo } from '../domain/import-plan';
import { findRecurringMatches } from '../domain/recurring';
import { seedData } from '../domain/seed';
import { Entry } from '../domain/types';
import { EMPTY_SNAPSHOT, LedgerDb, Snapshot, TABLE_NAMES, TableName } from './db';

const BACKUP_VERSION = 2;

export interface Backup {
  app: 'pfmg';
  version: number;
  exportedAt: string;
  tables: Snapshot;
}

/** Every write to the database goes through here. Multi-table writes are single transactions. */
export class Repository {
  constructor(readonly db: LedgerDb = new LedgerDb()) {}

  async load(): Promise<Snapshot> {
    const snapshot: Snapshot = { ...EMPTY_SNAPSHOT };
    await this.db.transaction('r', this.db.tables, async () => {
      for (const name of TABLE_NAMES) {
        (snapshot as unknown as Record<string, unknown>)[name] = await this.db.table(name).toArray();
      }
    });
    return snapshot;
  }

  async seedIfEmpty(): Promise<void> {
    await this.db.transaction('rw', this.db.tables, async () => {
      if ((await this.db.accounts.count()) || (await this.db.categories.count())) return;
      const seed = seedData();
      await this.db.accounts.bulkAdd(seed.accounts);
      await this.db.categories.bulkAdd(seed.categories);
      await this.db.rules.bulkAdd(seed.rules);
      await this.db.aliases.bulkAdd(seed.aliases);
    });
  }

  put<T extends { id: string }>(table: TableName, ...records: T[]): Promise<unknown> {
    return this.db.table(table).bulkPut(records);
  }

  remove(table: TableName, ...ids: string[]): Promise<void> {
    return this.db.table(table).bulkDelete(ids);
  }

  async commitImport(changes: ImportChanges): Promise<void> {
    const { statement, lines, entries, matches } = changes;
    await this.db.transaction('rw', this.db.statements, this.db.lines, this.db.entries, this.db.matches, async () => {
      const repeated = await this.db.statements
        .where('accountId').equals(statement.accountId)
        .filter(s => s.fileHash === statement.fileHash).count();
      if (repeated) throw new ImportRefused('This file was already imported.', true);
      await this.db.statements.add(statement);
      await this.db.lines.bulkAdd(lines);
      await this.db.entries.bulkPut(entries);
      await this.db.matches.bulkPut(matches);
    });
  }

  /** Only the latest import of an account can be undone. */
  async undoImport(statementId: string): Promise<void> {
    await this.db.transaction('rw', this.db.statements, this.db.lines, this.db.entries, this.db.matches, async () => {
      const statement = await this.db.statements.get(statementId);
      if (!statement) return;
      const newer = await this.db.statements
        .where('accountId').equals(statement.accountId)
        .filter(s => s.importedAt > statement.importedAt).count();
      if (newer) throw new Error('Undo the newer imports of this account first.');

      const changes = planUndo(statement, await this.db.entries.toArray());
      await this.db.entries.bulkDelete(changes.deleteEntryIds);
      await this.db.entries.bulkPut(changes.restoreEntries);
      await this.db.matches.bulkDelete(changes.deleteMatchIds);
      await this.db.matches.filter(m => !!m.entryId && changes.deleteEntryIds.includes(m.entryId)).delete();
      await this.db.lines.where('statementId').equals(statementId).delete();
      await this.db.statements.delete(statementId);
    });
  }

  async deleteEntry(id: string): Promise<void> {
    await this.db.transaction('rw', this.db.entries, this.db.matches, async () => {
      await this.db.entries.delete(id);
      await this.db.matches.filter(m => m.entryId === id).delete();
    });
  }

  async applyRulesToUncategorized(): Promise<number> {
    return this.db.transaction('rw', this.db.entries, this.db.rules, async () => {
      const changed = applyRules(await this.db.entries.toArray(), await this.db.rules.toArray());
      await this.db.entries.bulkPut(changed);
      return changed.length;
    });
  }

  /** Runs automatic recurring matching over the whole ledger. */
  async matchRecurrings(): Promise<void> {
    await this.db.transaction('rw', this.db.recurrings, this.db.matches, this.db.entries, async () => {
      const entries = await this.db.entries.toArray();
      const found = findRecurringMatches(
        await this.db.recurrings.toArray(), await this.db.matches.toArray(), entries, entries.map(e => e.date), today());
      await this.db.matches.bulkPut(found);
    });
  }

  async deleteRecurring(id: string): Promise<void> {
    await this.db.transaction('rw', this.db.recurrings, this.db.matches, async () => {
      await this.db.recurrings.delete(id);
      await this.db.matches.where('recurringId').equals(id).delete();
    });
  }

  /** Stores each account's position in `ids`, leaving its other fields alone. */
  async orderAccounts(ids: string[]): Promise<void> {
    await this.db.transaction('rw', this.db.accounts, async () => {
      for (const [order, id] of ids.entries()) await this.db.accounts.update(id, { order });
    });
  }

  async deleteAccount(id: string): Promise<void> {
    await this.db.transaction('rw', this.db.accounts, this.db.entries, this.db.statements, this.db.recurrings, async () => {
      const used =
        (await this.db.entries.where('accountId').equals(id).count()) +
        (await this.db.statements.where('accountId').equals(id).count()) +
        (await this.db.recurrings.filter(r => r.accountId === id).count());
      if (used) throw new Error('This account has data and cannot be deleted.');
      await this.db.accounts.delete(id);
    });
  }

  /** Deletes a category and its subcategories; their entries become uncategorized. */
  async deleteCategory(id: string): Promise<void> {
    await this.db.transaction('rw', this.db.categories, this.db.entries, this.db.rules, async () => {
      const ids = new Set([id, ...(await this.db.categories.filter(c => c.parentId === id).primaryKeys())]);
      await this.db.entries
        .filter(e => !!e.categoryId && ids.has(e.categoryId))
        .modify({ categoryId: null, categorySource: null });
      await this.db.rules.filter(r => ids.has(r.categoryId)).delete();
      await this.db.categories.bulkDelete([...ids]);
    });
  }

  async exportBackup(): Promise<Backup> {
    return { app: 'pfmg', version: BACKUP_VERSION, exportedAt: new Date().toISOString(), tables: await this.load() };
  }

  /** Replaces everything with the content of a backup. */
  async restoreBackup(data: unknown): Promise<void> {
    const backup = data as Partial<Backup> | null;
    if (backup?.app !== 'pfmg' || backup.version !== BACKUP_VERSION ||
        !TABLE_NAMES.every(name => Array.isArray(backup.tables?.[name]))) {
      throw new Error('Not a PFMG backup file.');
    }
    await this.db.transaction('rw', this.db.tables, async () => {
      for (const name of TABLE_NAMES) {
        await this.db.table(name).clear();
        await this.db.table(name).bulkAdd(backup.tables![name] as object[]);
      }
    });
  }

  async reset(): Promise<void> {
    await this.db.transaction('rw', this.db.tables, async () => {
      for (const table of this.db.tables) await table.clear();
    });
    await this.seedIfEmpty();
  }
}
