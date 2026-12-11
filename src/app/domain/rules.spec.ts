import { owedFor, usesAvailableLine } from './accounts';
import { categorize } from './categorize';
import { cycleContaining, cyclesBetween, lastFinishedCycle, openCycle } from './cycles';
import { findRecurringMatches, recurringStatus } from './recurring';
import { seedData } from './seed';
import { bank, entry } from './testing';
import { balanceCheck, totals } from './totals';
import { Category, Recurring, Statement } from './types';

describe('cycles', () => {
  it('closes the most recent finished cycle', () => {
    expect(lastFinishedCycle(15, '2026-10-14')).toEqual({ start: '2026-08-16', end: '2026-09-15' });
    expect(lastFinishedCycle(15, '2026-10-15')).toEqual({ start: '2026-09-16', end: '2026-10-15' });
    expect(openCycle(15, '2026-10-20')).toEqual({ start: '2026-10-16', end: '2026-11-15' });
  });

  it('clamps day 31 and crosses years', () => {
    expect(lastFinishedCycle(31, '2026-03-15')).toEqual({ start: '2026-02-01', end: '2026-02-28' });
    expect(lastFinishedCycle(10, '2026-01-05')).toEqual({ start: '2025-11-11', end: '2025-12-10' });
  });

  it('finds the cycle a date falls in', () => {
    expect(cycleContaining(15, '2026-10-15')).toEqual({ start: '2026-09-16', end: '2026-10-15' });
    expect(cycleContaining(15, '2026-10-16')).toEqual({ start: '2026-10-16', end: '2026-11-15' });
    expect(cycleContaining(31, '2026-02-10')).toEqual({ start: '2026-02-01', end: '2026-02-28' });
    expect(cycleContaining(10, '2026-12-20')).toEqual({ start: '2026-12-11', end: '2027-01-10' });
  });
});

describe('totals', () => {
  const transfer: Category = { id: 't', name: 'Transfer', parentId: null, kind: 'transfer' };

  it('leaves out transfers and removed entries', () => {
    const result = totals(
      [entry({ amount: -100 }), entry({ amount: 300 }), entry({ amount: -5000, categoryId: 't' }), entry({ status: 'void' })],
      new Map([['t', transfer]]));
    expect(result.expense).toBe(-100);
    expect(result.income).toBe(300);
  });

  it('checks the movements between two balances', () => {
    const statement = (statementDate: string, balance: number) =>
      ({ accountId: 'bank', statementDate, balance, importedAt: statementDate }) as Statement;
    const check = balanceCheck(bank, [statement('2026-10-01', 10000), statement('2026-10-20', 7000)],
      [entry({ accountId: 'bank', date: '2026-10-10', amount: -2500 })]);
    expect(check!.difference).toBe(-500);
  });
});

describe('recurring', () => {
  const rent: Recurring = {
    id: 'r', name: 'Rent', note: '', accountId: 'card', frequency: 'monthly', mode: 'auto',
    text: 'rent', day: 5, dayRange: 3,
  };

  it('matches one entry per period', () => {
    const found = findRecurringMatches([rent], [],
      [entry({ date: '2026-10-04', description: 'RENT A' }), entry({ date: '2026-10-06', description: 'RENT B' })],
      ['2026-10-04'], '2026-10-20');
    expect(found.length).toBe(1);
    expect(found[0].period).toBe('2026-10');
  });

  it('reports the status', () => {
    expect(recurringStatus(rent, '2026-10', [], '2026-10-01')).toBe('notYetDue');
    expect(recurringStatus(rent, '2026-10', [], '2026-10-02')).toBe('pending');
  });
});

describe('seed rules', () => {
  const seed = seedData();
  const nameOf = (description: string) =>
    seed.categories.find(c => c.id === categorize(description, seed.rules))?.name;

  it('keeps own card payments and own transfers out of spending', () => {
    expect(nameOf('PAG.T.PROP.VISA.BM')).toBe('Credit Card Payment');
    expect(nameOf('PAG.DIR.T.PROP.VIS')).toBe('Credit Card Payment');
    expect(nameOf('TRAN.CTAS.PROP.HK')).toBe('Transfer');
    expect(nameOf('TRAN.CTAS.TERC.BM')).toBeUndefined();
  });
});

describe('credit line', () => {
  const card = { id: 'c', name: 'Card', kind: 'card' as const, currency: 'PEN' as const, fileNamePatterns: [] };

  it('works out the debt from the available line', () => {
    const withLine = { ...card, creditLimit: 1_000_000 };
    expect(usesAvailableLine(withLine)).toBeTrue();
    expect(owedFor(withLine, 640_000)).toBe(360_000);
    expect(owedFor(withLine, 1_000_000)).toBe(0);
  });

  it('takes the typed figure as the debt when there is no credit line', () => {
    expect(usesAvailableLine(card)).toBeFalse();
    expect(owedFor(card, 360_000)).toBe(360_000);
  });
});

describe('cyclesBetween', () => {
  it('lists every cycle between two dates', () => {
    expect(cyclesBetween(15, '2026-10-20', '2026-10-25')).toEqual([{ start: '2026-10-16', end: '2026-11-15' }]);
    expect(cyclesBetween(15, '2026-10-10', '2026-11-20').map(c => c.end)).toEqual(['2026-10-15', '2026-11-15', '2026-12-15']);
    expect(cyclesBetween(15, '2026-10-15', '2026-10-15').map(c => c.end)).toEqual(['2026-10-15']);
  });
});
