import { addDays, daysBetween } from './dates';
import { Alias, Entry, Line, ParsedRow } from './types';

/** Tunable limits for "probably changed". */
export const CHANGED_AMOUNT_TOLERANCE = 0.1;
export const CHANGED_PREFIX_LENGTH = 8;
export const CHANGED_DAYS = 5;

export type LineResult =
  | { kind: 'same'; line: ParsedRow; entry: Entry }
  | { kind: 'skipped'; line: ParsedRow }
  | { kind: 'new'; line: ParsedRow }
  | { kind: 'changed'; line: ParsedRow; entry: Entry }
  | { kind: 'unsure'; line: ParsedRow; entry: Entry };

export interface MatchInput {
  rows: ParsedRow[];
  /** All entries of the account. */
  entries: Entry[];
  /** All stored lines of the account. */
  history: Line[];
  aliases: Alias[];
}

export interface MatchOutput {
  /** One result per row, in file order. */
  results: LineResult[];
  /** Entries earlier statements showed that this file no longer does. */
  vanished: Entry[];
}

/** Operation numbers like 00000001/2/3 (interest, maintenance, ITF) repeat; they identify nothing. */
export function isConstantOperationNumber(op: string): boolean {
  return op.replace(/^0+/, '').length <= 2;
}

export function normalizeDescription(text: string): string {
  return text.toLowerCase().replace(/\s+/g, ' ').trim();
}

function similarDescription(a: string, b: string, aliases: Alias[]): boolean {
  const x = normalizeDescription(a);
  const y = normalizeDescription(b);
  if (x.slice(0, CHANGED_PREFIX_LENGTH) === y.slice(0, CHANGED_PREFIX_LENGTH)) return true;
  return aliases.some(alias => {
    const has = (text: string) => alias.strings.some(s => s && text.includes(normalizeDescription(s)));
    return has(x) && has(y);
  });
}

type Accepts = (row: ParsedRow, entry: Entry) => boolean;

/**
 * Sorts the rows of a file against the ledger. Passes run over the whole file, strongest first,
 * and each entry explains at most one row, so identical same-day purchases stay separate.
 */
export function matchStatement({ rows, entries, history, aliases }: MatchInput): MatchOutput {
  const results: (LineResult | undefined)[] = rows.map(() => undefined);
  const used = new Set<string>();
  const pool = entries.filter(e => e.source !== 'interest');
  const oldest = rows.reduce((min, r) => (r.date < min ? r.date : min), rows[0]?.date ?? '');

  /** Assigns the closest pairs first, so one row cannot take another row's better match. */
  const run = (candidates: Entry[], accepts: Accepts, toResult: (row: ParsedRow, entry: Entry) => LineResult) => {
    const pairs: { i: number; entry: Entry; amountGap: number; dayGap: number }[] = [];
    rows.forEach((row, i) => {
      if (results[i]) return;
      for (const entry of candidates) {
        if (!used.has(entry.id) && accepts(row, entry)) {
          pairs.push({ i, entry, amountGap: Math.abs(entry.amount - row.amount), dayGap: daysBetween(entry.date, row.date) });
        }
      }
    });
    pairs.sort((a, b) => a.amountGap - b.amountGap || a.dayGap - b.dayGap || a.i - b.i);
    for (const { i, entry } of pairs) {
      if (results[i] || used.has(entry.id)) continue;
      used.add(entry.id);
      results[i] = toResult(rows[i], entry);
    }
  };

  const same = (line: ParsedRow, entry: Entry): LineResult => ({ kind: 'same', line, entry });

  run(pool, (r, e) =>
    !!r.operationNumber && !isConstantOperationNumber(r.operationNumber) &&
    e.operationNumber === r.operationNumber && e.date === r.date && e.amount === r.amount, same);

  run(pool, (r, e) =>
    e.date === r.date && e.currency === r.currency && e.amount === r.amount &&
    normalizeDescription(e.description) === normalizeDescription(r.description), same);

  run(pool, (r, e) =>
    r.currency === 'USD' && e.currency === 'USD' && e.amount === r.amount &&
    normalizeDescription(e.description) === normalizeDescription(r.description) &&
    daysBetween(e.date, r.date) <= 3, same);

  matchSkipped(rows, history, results);

  // Fuzzy passes only consider entries the file could still be showing. A movement may post a few
  // days later than its pending date, so the window reaches back that far.
  const from = oldest ? addDays(oldest, -CHANGED_DAYS) : '';
  const open = pool.filter(e => e.status !== 'void' && e.date >= from);

  run(open, (r, e) =>
    e.currency === r.currency && Math.sign(e.amount) === Math.sign(r.amount) &&
    daysBetween(e.date, r.date) <= CHANGED_DAYS &&
    Math.abs(e.amount - r.amount) <= Math.abs(e.amount) * CHANGED_AMOUNT_TOLERANCE &&
    similarDescription(e.description, r.description, aliases),
  (line, entry) => ({ kind: 'changed', line, entry }));

  run(open, (r, e) => e.currency === r.currency && e.amount === r.amount && daysBetween(e.date, r.date) <= 3,
    (line, entry) => ({ kind: 'unsure', line, entry }));

  const seen = new Set(history.map(l => l.entryId));
  const vanished = open.filter(e =>
    !used.has(e.id) && e.source === 'statement' && !e.keptWhenVanished && seen.has(e.id) && e.date > oldest);

  return {
    results: results.map((r, i) => r ?? { kind: 'new', line: rows[i] }),
    vanished,
  };
}

/** A line the user skipped earlier must not be offered again. */
function matchSkipped(rows: ParsedRow[], history: Line[], results: (LineResult | undefined)[]): void {
  const key = (l: { date: string; description: string; currency: string; amount: number }) =>
    `${l.date}|${normalizeDescription(l.description)}|${l.currency}|${l.amount}`;

  // A skipped movement appears once per statement; count it by its highest count in any one.
  const perStatement = new Map<string, number>();
  for (const line of history) {
    if (line.entryId !== null) continue;
    const k = `${line.statementId}#${key(line)}`;
    perStatement.set(k, (perStatement.get(k) ?? 0) + 1);
  }
  const available = new Map<string, number>();
  for (const [k, count] of perStatement) {
    const movement = k.slice(k.indexOf('#') + 1);
    available.set(movement, Math.max(available.get(movement) ?? 0, count));
  }

  rows.forEach((row, i) => {
    const left = available.get(key(row)) ?? 0;
    if (!results[i] && left > 0) {
      available.set(key(row), left - 1);
      results[i] = { kind: 'skipped', line: row };
    }
  });
}
