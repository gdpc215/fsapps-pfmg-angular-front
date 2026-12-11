import { closingDatesBetween, cycleEstimates, cycleLedger, describeEstimate, estimateEndingAt, statementsAround } from './interest';
import { card, entry } from './testing';
import { Statement } from './types';

describe('interest estimate', () => {
  let n = 0;
  const statement = (statementDate: string, balance: number, importedAt = `t${++n}`): Statement =>
    ({ id: `s${statementDate}${importedAt}`, accountId: 'card', statementDate, balance, importedAt }) as Statement;
  const spend = (date: string, amount: number, status: 'posted' | 'pending' = 'posted') =>
    entry({ date, amount, amountPen: amount, status });

  it('reads the gap across one closing as the interest of that cycle', () => {
    const [estimate] = cycleEstimates(card,
      [statement('2026-10-16', -50000), statement('2026-11-20', -80500)],
      [spend('2026-10-20', -20000), spend('2026-11-05', -10000)]);
    expect(estimate.kind).toBe('interest');
    expect(estimate.cycle).toEqual({ start: '2026-10-16', end: '2026-11-15' });
    expect(estimate.interest).toBe(500);
  });

  it('does not call a gap interest when no closing fell between the balances', () => {
    const [estimate] = cycleEstimates(card,
      [statement('2026-10-01', -50000), statement('2026-10-10', -52000)], [spend('2026-10-05', -1000)]);
    expect(estimate.kind).toBe('check');
    expect(estimate.interest).toBe(0);
    expect(estimate.gap).toBe(-1000);
  });

  it('reports several closings as one combined figure', () => {
    const [estimate] = cycleEstimates(card,
      [statement('2026-09-01', -10000), statement('2026-11-20', -13000)], []);
    expect(estimate.kind).toBe('spans');
    expect(estimate.closings).toEqual(['2026-09-15', '2026-10-15', '2026-11-15']);
    expect(estimate.interest).toBe(3000);
  });

  it('never reports a gap in the owner\'s favor as interest', () => {
    const [estimate] = cycleEstimates(card,
      [statement('2026-10-16', -50000), statement('2026-11-20', -48000)], []);
    expect(estimate.gap).toBe(2000);
    expect(estimate.interest).toBe(0);
  });

  it('counts pending entries and ignores void ones', () => {
    const [estimate] = cycleEstimates(card,
      [statement('2026-10-16', -50000), statement('2026-11-20', -53000)],
      [spend('2026-11-01', -3000, 'pending'), entry({ date: '2026-11-02', amount: -9999, amountPen: -9999, status: 'void' })]);
    expect(estimate.interest).toBe(0);
  });

  it('keeps one balance per date and compares only consecutive balances', () => {
    const estimates = cycleEstimates(card,
      [statement('2026-10-16', -1, 'a'), statement('2026-10-16', -50000, 'b'), statement('2026-11-20', -50400)], []);
    expect(estimates.length).toBe(1);
    expect(estimates[0].interest).toBe(400);
  });

  it('puts a balance dated on the closing day after the closing', () => {
    expect(closingDatesBetween(15, '2026-10-15', '2026-11-14')).toEqual([]);
    expect(closingDatesBetween(15, '2026-10-14', '2026-10-15')).toEqual(['2026-10-15']);
  });

  it('finds the estimate that ends at a statement', () => {
    const second = statement('2026-11-20', -50400);
    const estimates = cycleEstimates(card, [statement('2026-10-16', -50000), second], []);
    expect(estimateEndingAt(second.id, estimates)?.interest).toBe(400);
    expect(estimateEndingAt('none', estimates)).toBeUndefined();
  });
});

describe('describeEstimate', () => {
  it('words each case', () => {
    const base = { from: { statementDate: '2026-10-16' }, to: {}, movements: 0, expected: 0 } as never;
    const one = { ...(base as object), kind: 'interest', closings: ['2026-11-15'], cycle: { start: '2026-10-16', end: '2026-11-15' }, gap: -500, interest: 500 };
    expect(describeEstimate(one as never)).toBe('interest ≈ S/ 5.00 for the cycle ending 2026-11-15');
    expect(describeEstimate(undefined)).toContain('no earlier declared balance');
    expect(describeEstimate({ ...one, kind: 'check', gap: -100, interest: 0 } as never)).toContain('no cycle closed since 2026-10-16');
    expect(describeEstimate({ ...one, kind: 'spans', closings: ['2026-10-15', '2026-11-15'] } as never)).toContain('2 cycles');
  });
});

describe('cycleLedger', () => {
  const stmt = (statementDate: string, balance?: number) =>
    ({ id: `s${statementDate}`, accountId: 'card', statementDate, importedAt: statementDate, ...(balance === undefined ? {} : { balance }) }) as Statement;
  const spend = (date: string, amount: number) => entry({ date, amount, amountPen: amount });

  it('creates a cycle for every date and keeps the newest open', () => {
    const rows = cycleLedger(card, [stmt('2026-11-20')], [spend('2026-10-20', -200), spend('2026-11-05', -100)]);
    expect(rows.map(r => [r.cycle.end, r.status])).toEqual([['2026-11-15', 'closed'], ['2026-12-15', 'open']]);
    expect(rows[0].movements).toBe(-300);
    expect(rows[0].interest).toBeNull();
  });

  it('closes the cycle a file crosses and fills in its interest', () => {
    const entries = [spend('2026-10-20', -20000), spend('2026-11-05', -10000)];
    const rows = cycleLedger(card, [stmt('2026-10-16', -5000), stmt('2026-11-20', -35500)], entries);
    expect(rows.map(r => r.status)).toEqual(['closed', 'open']);
    const closed = rows.find(r => r.cycle.end === '2026-11-15')!;
    expect(closed.interest).toBe(500);
    expect(rows[rows.length - 1].interest).toBeNull();
  });

  it('puts a combined figure on the last of several cycles', () => {
    const rows = cycleLedger(card, [stmt('2026-09-01', -10000), stmt('2026-11-20', -13000)], []);
    const byEnd = Object.fromEntries(rows.map(r => [r.cycle.end, r]));
    expect(byEnd['2026-11-15'].interest).toBe(3000);
    expect(byEnd['2026-10-15'].interest).toBeNull();
    expect(byEnd['2026-10-15'].note).toContain('2026-11-15');
  });

  it('works out every closed cycle once a balance is declared at each import', () => {
    const entries = [spend('2026-10-20', -1000), spend('2026-11-20', -2000)];
    const rows = cycleLedger(card,
      [stmt('2026-10-10', -10000), stmt('2026-11-10', -11100), stmt('2026-12-10', -13300)], entries);
    const interest = Object.fromEntries(rows.map(r => [r.cycle.end, r.interest]));
    expect(interest).toEqual({ '2026-10-15': 100, '2026-11-15': 200, '2026-12-15': null });
    expect(rows[0].note).toContain('partial');
  });

  it('says which side lacks a declared balance', () => {
    const rows = cycleLedger(card, [stmt('2026-11-20', -5000)], [spend('2026-10-20', -100)]);
    expect(rows.find(r => r.cycle.end === '2026-11-15')!.note).toContain('declared before this closing');
    const later = cycleLedger(card, [stmt('2026-10-10', -5000), stmt('2026-10-12')], [spend('2026-11-20', -100)]);
    expect(later.find(r => r.cycle.end === '2026-10-15')!.note).toContain('after this closing');
  });

  it('has no cycles without any date', () => {
    expect(cycleLedger(card, [], [])).toEqual([]);
  });
});

describe('statementsAround', () => {
  const stmt = (statementDate: string, accountId = 'card') =>
    ({ id: `${accountId}${statementDate}`, accountId, statementDate, importedAt: statementDate }) as Statement;
  const cycle = { start: '2026-10-16', end: '2026-11-15' };
  const dates = (list: Statement[]) => statementsAround(card, cycle, list).map(s => s.statementDate);

  it('takes the files of the cycle and of the one after it', () => {
    expect(dates([stmt('2026-09-01'), stmt('2026-10-01'), stmt('2026-10-20'), stmt('2026-11-20'), stmt('2026-12-15'),
      stmt('2026-12-20'), stmt('2026-11-01', 'bank')])).toEqual(['2026-10-20', '2026-11-20', '2026-12-15']);
  });

  it('reaches further when no file is near the closing', () => {
    expect(dates([stmt('2026-08-01'), stmt('2026-09-01'), stmt('2027-03-01'), stmt('2027-04-01')]))
      .toEqual(['2026-09-01', '2027-03-01']);
  });
});
