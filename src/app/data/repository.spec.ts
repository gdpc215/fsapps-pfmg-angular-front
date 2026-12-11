import { compareAccounts } from '../domain/accounts';
import { buildPreview, ImportRefused, planImport } from '../domain/import-plan';
import { seedData } from '../domain/seed';
import { file, row } from '../domain/testing';
import { LedgerDb } from './db';
import { Repository } from './repository';

describe('Repository', () => {
  let repository: Repository;

  beforeEach(async () => {
    repository = new Repository(new LedgerDb(`pfmg-test-${Math.random()}`));
    await repository.seedIfEmpty();
  });
  afterEach(() => repository.db.delete());

  const importFile = async (date: string, rows: ReturnType<typeof row>[], hash = date) => {
    const state = await repository.load();
    const account = state.accounts.find(a => a.kind === 'card')!;
    const preview = buildPreview(account, file(date, rows, hash), state);
    for (const item of preview.items) item.action ??= 'update';
    const changes = planImport(preview, state, { todayDate: date });
    await repository.commitImport(changes);
    return changes;
  };

  const ledger = async () => {
    const { entries, lines, statements } = await repository.load();
    return { entries: entries.sort((a, b) => a.id.localeCompare(b.id)), lines: lines.length, statements: statements.length };
  };

  it('import then undo leaves the ledger as before', async () => {
    await importFile('2026-10-20', [row()]);
    const before = await ledger();
    const second = await importFile('2026-10-22', [row({ amount: -1300 }), row({ description: 'NEW', amount: -5 })]);
    await repository.undoImport(second.statement.id);
    expect(await ledger()).toEqual(before);
  });

  it('only undoes the latest import of an account', async () => {
    const first = await importFile('2026-10-20', [row()]);
    await new Promise(resolve => setTimeout(resolve, 5));
    await importFile('2026-10-22', [row()]);
    await expectAsync(repository.undoImport(first.statement.id)).toBeRejectedWithError(/newer imports/);
  });

  it('refuses to commit the same file twice, writing nothing', async () => {
    const changes = await importFile('2026-10-20', [row()]);
    const before = await ledger();
    await expectAsync(repository.commitImport(changes)).toBeRejectedWithError(ImportRefused);
    expect(await ledger()).toEqual(before);
  });

  it('restores a backup and rejects other files', async () => {
    await importFile('2026-10-20', [row()]);
    const backup = JSON.parse(JSON.stringify(await repository.exportBackup()));
    await repository.reset();
    expect((await repository.load()).entries.length).toBe(0);
    await repository.restoreBackup(backup);
    expect((await repository.load()).entries.length).toBe(1);
    await expectAsync(repository.restoreBackup({ pfmg_transactions: [] })).toBeRejectedWithError(/backup/);
  });

  it('stores the account order and lists new accounts last', async () => {
    const reversed = (await repository.load()).accounts.sort(compareAccounts).reverse();
    await repository.orderAccounts(reversed.map(a => a.id));
    await repository.put('accounts', { id: 'new', name: 'AAA', kind: 'bank', currency: 'PEN', fileNamePatterns: [] });

    const stored = (await repository.load()).accounts.sort(compareAccounts);
    expect(stored.map(a => a.name)).toEqual([...reversed.map(a => a.name), 'AAA']);
    expect(stored[0].fileNamePatterns).toEqual(reversed[0].fileNamePatterns);
  });

  it('lists accounts in seed order after a reset', async () => {
    const names = async () => (await repository.load()).accounts.sort(compareAccounts).map(a => a.name);
    const seeded = seedData().accounts.map(a => a.name);
    await repository.orderAccounts((await repository.load()).accounts.map(a => a.id).reverse());
    await repository.reset();
    expect(await names()).toEqual(seeded);
  });

  it('uncategorizes entries when their category is deleted', async () => {
    await importFile('2026-10-20', [row({ description: 'NETFLIX' })]);
    const [e] = (await repository.load()).entries;
    expect(e.categoryId).toBeTruthy();
    await repository.deleteCategory(e.categoryId!);
    expect((await repository.load()).entries[0].categoryId).toBeNull();
  });
});
