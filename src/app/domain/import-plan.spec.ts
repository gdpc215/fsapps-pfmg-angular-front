import { addOneYear, buildPreview, ImportRefused, LedgerState, needsNoDecision, planImport, planUndo } from './import-plan';
import { bank, card, emptyState, file, row } from './testing';
import { Account } from './types';

/** Imports a file, accepting every suggestion, and returns the new state. */
function load(state: LedgerState, account: Account, date: string, rows: ReturnType<typeof row>[]) {
  const preview = buildPreview(account, file(date, rows, `${account.id}-${date}`), state);
  for (const item of preview.items) item.action ??= 'update';
  const changes = planImport(preview, state, { usdRate: 3.5, todayDate: date });
  const entries = new Map(state.entries.map(e => [e.id, e]));
  changes.entries.forEach(e => entries.set(e.id, e));
  return {
    changes,
    preview,
    state: {
      ...state,
      entries: [...entries.values()],
      lines: [...state.lines, ...changes.lines],
      statements: [...state.statements, changes.statement],
      matches: [...state.matches, ...changes.matches],
    },
  };
}

describe('import plan', () => {
  it('updates a pending movement in place and keeps its note and category', () => {
    const first = load(emptyState(), card, '2026-10-20', [row({ description: 'UBER TRIP' })]).state;
    first.entries[0] = { ...first.entries[0], note: 'airport' };
    const second = load(first, card, '2026-10-22', [row({ description: 'UBER TRIP   LIMA PE', amount: -1300 })]).state;

    expect(second.entries.length).toBe(1);
    expect(second.entries[0]).toEqual(jasmine.objectContaining({
      id: first.entries[0].id, amount: -1300, note: 'airport', categoryId: first.entries[0].categoryId,
    }));
    expect(second.entries[0].categoryId).toBeTruthy();
  });

  it('adds nothing when the same movements arrive again', () => {
    const first = load(emptyState(), card, '2026-10-20', [row(), row()]).state;
    const second = load(first, card, '2026-10-21', [row(), row()]);
    expect(second.state.entries.length).toBe(2);
    expect(needsNoDecision(second.preview)).toBeTrue();
  });

  it('refuses a repeated file and an older statement', () => {
    const state = load(emptyState(), card, '2026-10-20', [row()]).state;
    expect(() => buildPreview(card, file('2026-10-20', [row()], 'card-2026-10-20'), state)).toThrowError(ImportRefused);
    expect(() => buildPreview(card, file('2026-10-01', [row()], 'other'), state)).toThrowError(/date order/);
  });

  it('detects a file whose year is one behind and can correct it', () => {
    const wrong = file('2026-10-21', [row({ date: '2025-10-20' })]);
    const preview = buildPreview(card, wrong, emptyState());
    expect(preview.yearBehind).toBeTrue();
    expect(needsNoDecision(preview)).toBeFalse();
    expect(buildPreview(card, addOneYear(wrong), emptyState()).yearBehind).toBeFalse();
  });

  it('requires a USD rate', () => {
    const preview = buildPreview(card, file('2026-10-20', [row({ currency: 'USD' })]), emptyState());
    expect(() => planImport(preview, emptyState(), {})).toThrowError(/exchange rate/);
  });

  it('pairs transfers between own accounts', () => {
    const a = load(emptyState(), bank, '2026-10-20', [row({ amount: -80000, operationNumber: '01110772' })]).state;
    const other: Account = { ...bank, id: 'bank2' };
    const b = load(a, other, '2026-10-20', [row({ amount: 80000, operationNumber: '01110772' })]).state;
    expect(new Set(b.entries.map(e => e.transferGroupId)).size).toBe(1);
    expect(b.entries.every(e => e.categorySource === 'transfer')).toBeTrue();
  });

  it('undo reverses additions and updates', () => {
    const first = load(emptyState(), card, '2026-10-20', [row()]).state;
    const second = load(first, card, '2026-10-22', [row({ amount: -1300 }), row({ description: 'NEW', amount: -5 })]);
    const undo = planUndo(second.changes.statement, second.state.entries);
    expect(undo.deleteEntryIds.length).toBe(1);
    expect(undo.restoreEntries[0].amount).toBe(-1250);
  });
});
