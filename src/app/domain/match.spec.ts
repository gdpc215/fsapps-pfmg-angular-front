import { matchStatement } from './match';
import { entry, row } from './testing';
import { Entry, Line, ParsedRow } from './types';

const match = (rows: ParsedRow[], entries: Entry[], history: Line[] = []) =>
  matchStatement({ rows, entries, history, aliases: [{ id: 'a', name: 'air', strings: ['LP AIR', 'AIRLINE PE'] }] });
const kinds = (rows: ParsedRow[], entries: Entry[]) => match(rows, entries).results.map(r => r.kind);
const seen = (e: Entry): Line => ({
  id: `l${e.id}`, statementId: 's', accountId: e.accountId, entryId: e.id, row: 1, date: e.date,
  description: e.description, currency: e.currency, amount: e.amount,
});

describe('matchStatement', () => {
  it('uses each entry once, so identical same-day purchases stay separate', () => {
    expect(kinds([row(), row()], [entry()])).toEqual(['same', 'new']);
    expect(kinds([row(), row()], [entry(), entry()])).toEqual(['same', 'same']);
  });

  it('gives an exact row its entry even when a fuzzy row comes first', () => {
    const rows = [row({ date: '2026-10-21' }), row()];
    expect(kinds(rows, [entry()])).toEqual(['new', 'same']);
  });

  it('matches by operation number although the description changed', () => {
    expect(kinds([row({ operationNumber: '01110772', description: 'OTHER' })],
      [entry({ operationNumber: '01110772' })])).toEqual(['same']);
  });

  it('ignores constant operation numbers', () => {
    expect(kinds([row({ operationNumber: '00000003', description: 'ITF B', amount: -50 })],
      [entry({ operationNumber: '00000003', description: 'ITF A', amount: -70 })])).toEqual(['new']);
  });

  it('reports a posted version with another description or amount as changed', () => {
    expect(kinds([row({ description: 'SHOP ONE   LIMA PE', date: '2026-10-22' })], [entry()])).toEqual(['changed']);
    expect(kinds([row({ amount: -1300 })], [entry()])).toEqual(['changed']);
    expect(kinds([row({ description: 'AIRLINE PE', amount: -1250, date: '2026-10-19' })],
      [entry({ description: 'LP AIR LIMA' })])).toEqual(['changed']);
  });

  it('reports same amount with an unrelated description as unsure', () => {
    expect(kinds([row({ description: 'ZZZ' })], [entry()])).toEqual(['unsure']);
  });

  it('lists entries that disappeared, except on the oldest day and interest', () => {
    const gone = entry({ description: 'GONE', amount: -999, date: '2026-10-19' });
    const oldest = entry({ description: 'CUT OFF', amount: -888, date: '2026-10-18' });
    const interest = entry({ source: 'interest', amount: -777, date: '2026-10-19' });
    const result = match([row({ date: '2026-10-18', description: 'FIRST', amount: -1 })],
      [gone, oldest, interest], [seen(gone), seen(oldest)]);
    expect(result.vanished.map(e => e.id)).toEqual([gone.id]);
  });

  it('does not offer a skipped line again', () => {
    const skipped: Line = { ...seen(entry()), entryId: null };
    expect(match([row(), row()], [], [skipped]).results.map(r => r.kind)).toEqual(['skipped', 'new']);
  });
});
