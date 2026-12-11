import { categorize } from './categorize';
import { addDays, daysBetween, makeDate, today } from './dates';
import { newId } from './ids';
import { LineResult, matchStatement } from './match';
import { toPen } from './money';
import { findRecurringMatches } from './recurring';
import { linkTransfers } from './transfers';
import { Account, Alias, Category, Entry, Line, ParsedRow, Recurring, RecurringMatch, Rule, Statement } from './types';

/** Everything already stored that an import reads. */
export interface LedgerState {
  entries: Entry[];
  lines: Line[];
  statements: Statement[];
  categories: Category[];
  rules: Rule[];
  aliases: Alias[];
  recurrings: Recurring[];
  matches: RecurringMatch[];
}

export interface StatementFile {
  fileName: string;
  fileHash: string;
  statementDate: string;
  rows: ParsedRow[];
  sheetCount: number;
}

export type Action = 'add' | 'pending' | 'skip' | 'same' | 'update';

export interface PreviewItem {
  result: LineResult;
  /** Undefined while the user still has to choose. */
  action?: Action;
  categoryId: string | null;
  categoryTouched: boolean;
  note: string;
}

export interface Preview {
  accountId: string;
  file: StatementFile;
  items: PreviewItem[];
  vanished: { entry: Entry; remove: boolean }[];
  warnings: string[];
  /** The file looks wrong; a batch run must not import it on its own. */
  suspicious: boolean;
  /** Every date seems to carry last year; see `addOneYear`. */
  yearBehind: boolean;
}

export class ImportRefused extends Error {
  constructor(message: string, readonly alreadyImported = false) {
    super(message);
  }
}

const STALE_DAYS = 7;
const YEAR_BEHIND_WINDOW_DAYS = 14;

const nextYear = (date: string) => {
  const [y, m, d] = date.split('-').map(Number);
  return makeDate(y + 1, m, d) ?? makeDate(y + 1, m, d - 1)!; // 29 February
};

/** Some saved exports carry last year in every date: the newest row sits a year before the statement. */
function looksOneYearBehind(newest: string, statementDate: string): boolean {
  const shifted = nextYear(newest);
  return shifted <= statementDate && daysBetween(shifted, statementDate) <= YEAR_BEHIND_WINDOW_DAYS;
}

export function addOneYear(file: StatementFile): StatementFile {
  return { ...file, rows: file.rows.map(r => ({ ...r, date: nextYear(r.date) })) };
}

export function buildPreview(account: Account, file: StatementFile, state: LedgerState): Preview {
  const statements = state.statements.filter(s => s.accountId === account.id);
  if (statements.some(s => s.fileHash === file.fileHash)) {
    throw new ImportRefused('This file was already imported.', true);
  }
  const latest = statements.reduce((max, s) => (s.statementDate > max ? s.statementDate : max), '');
  if (file.statementDate < latest) {
    throw new ImportRefused(
      `A newer statement (${latest}) is already imported for ${account.name}. Import files in date order.`);
  }

  const history = state.lines.filter(l => l.accountId === account.id);
  const { results, vanished } = matchStatement({
    rows: file.rows,
    entries: state.entries.filter(e => e.accountId === account.id),
    history,
    aliases: state.aliases,
  });

  const items = results.map<PreviewItem>(result => ({
    result,
    action: defaultAction(result),
    categoryId: categorize(result.line.description, state.rules),
    categoryTouched: false,
    note: '',
  }));

  const dates = file.rows.map(r => r.date).sort();
  const newest = dates[dates.length - 1];
  const newestStored = history.reduce((max, l) => (l.date > max ? l.date : max), '');
  const warnings: string[] = [];
  let suspicious = false;
  const yearBehind = looksOneYearBehind(newest, file.statementDate);
  if (yearBehind) {
    warnings.push(`The newest movement is ${newest}, a year before the statement date ${file.statementDate}.`);
    suspicious = true;
  } else if (newestStored && newest < addDays(newestStored, -STALE_DAYS)) {
    warnings.push(`This file looks old: its newest movement is ${newest}, but ${newestStored} is already stored.`);
    suspicious = true;
  } else if (newestStored && dates[0] > newestStored) {
    warnings.push(`Possible gap: nothing between ${newestStored} and ${dates[0]}.`);
  }
  if (file.sheetCount > 1) warnings.push(`The file has ${file.sheetCount} sheets; only the first was read.`);

  return {
    accountId: account.id,
    file,
    items,
    // A suspicious file says nothing reliable about what disappeared.
    vanished: suspicious ? [] : vanished.map(entry => ({ entry, remove: false })),
    warnings,
    suspicious,
    yearBehind,
  };
}

function defaultAction(result: LineResult): Action | undefined {
  switch (result.kind) {
    case 'same': return 'same';
    case 'skipped': return 'skip';
    case 'new': return 'add';
    default: return undefined; // changed and unsure must be decided
  }
}

/** True when the file can be imported without asking anything. */
export function needsNoDecision(preview: Preview): boolean {
  return !preview.suspicious && !preview.vanished.length && preview.items.every(i => i.action !== undefined);
}

export interface ImportOptions {
  balance?: number;
  usdRate?: number;
  todayDate?: string;
}

export interface ImportChanges {
  statement: Statement;
  lines: Line[];
  /** New and changed entries. */
  entries: Entry[];
  matches: RecurringMatch[];
}

export function planImport(preview: Preview, state: LedgerState, options: ImportOptions): ImportChanges {
  if (preview.items.some(i => i.action === undefined)) throw new Error('Some rows still need a decision.');

  const { accountId, file } = preview;
  const statementId = newId();
  const importedAt = new Date().toISOString();
  const before = new Map(state.entries.map(e => [e.id, e]));
  const changed = new Map<string, Entry>();
  const inserted: Entry[] = [];

  const lines = preview.items.map<Line>(item => {
    const row = item.result.line;
    const matched = 'entry' in item.result ? item.result.entry : undefined;
    const operation = row.operationNumber ? { operationNumber: row.operationNumber } : {};
    let entryId: string | null = null;

    if (item.action === 'add' || item.action === 'pending') {
      const entry: Entry = {
        id: newId(),
        accountId,
        date: row.date,
        description: row.description,
        currency: row.currency,
        amount: row.amount,
        amountPen: toPen(row.amount, row.currency, options.usdRate),
        categoryId: item.categoryId,
        categorySource: item.categoryTouched ? 'manual' : item.categoryId ? 'rule' : null,
        note: item.note,
        status: item.action === 'pending' ? 'pending' : 'posted',
        source: 'statement',
        createdAt: importedAt,
        ...operation,
      };
      inserted.push(entry);
      entryId = entry.id;
    } else if (matched && item.action === 'update') {
      const updated: Entry = {
        ...matched,
        date: row.date,
        description: row.description,
        currency: row.currency,
        amount: row.amount,
        amountPen: toPen(row.amount, row.currency, options.usdRate),
        status: 'posted',
        source: 'statement',
        keptWhenVanished: false,
        ...operation,
        ...(item.note ? { note: item.note } : {}),
      };
      if (item.categoryTouched) {
        updated.categoryId = item.categoryId;
        updated.categorySource = 'manual';
      } else if (!updated.categoryId && updated.categorySource !== 'manual') {
        updated.categoryId = item.categoryId;
        updated.categorySource = item.categoryId ? 'rule' : null;
      }
      changed.set(updated.id, updated);
      entryId = updated.id;
    } else if (matched && item.action === 'same') {
      // A hand-made or pending entry the bank now lists behaves like any statement entry.
      if (matched.source === 'manual' || matched.keptWhenVanished) {
        changed.set(matched.id, { ...matched, source: 'statement', keptWhenVanished: false });
      }
      entryId = matched.id;
    }

    return {
      id: newId(),
      statementId,
      accountId,
      entryId,
      row: row.row,
      date: row.date,
      description: row.description,
      currency: row.currency,
      amount: row.amount,
      ...operation,
    };
  });

  for (const { entry, remove } of preview.vanished) {
    changed.set(entry.id, remove ? { ...entry, status: 'void' } : { ...entry, keptWhenVanished: true });
  }

  const all = new Map(before);
  for (const e of [...inserted, ...changed.values()]) all.set(e.id, e);
  const insertedIds = new Set(inserted.map(e => e.id));
  const transferCategory =
    state.categories.find(c => c.kind === 'transfer' && c.name === 'Transfer') ??
    state.categories.find(c => c.kind === 'transfer');
  for (const e of linkTransfers(inserted, [...all.values()], transferCategory?.id ?? null)) {
    all.set(e.id, e);
    changed.set(e.id, e);
  }

  const touched = [...new Set([...insertedIds, ...changed.keys()])].map(id => all.get(id)!);
  const matches = findRecurringMatches(
    state.recurrings, state.matches, [...all.values()], touched.map(e => e.date), options.todayDate ?? today());

  const dates = file.rows.map(r => r.date).sort();
  const statement: Statement = {
    id: statementId,
    accountId,
    statementDate: file.statementDate,
    fileName: file.fileName,
    fileHash: file.fileHash,
    importedAt,
    oldestDate: dates[0],
    newestDate: dates[dates.length - 1],
    ...(options.balance === undefined ? {} : { balance: options.balance }),
    ...(options.usdRate === undefined ? {} : { usdRate: options.usdRate }),
    undo: {
      insertedEntryIds: [...insertedIds],
      previousEntries: [...changed.keys()].filter(id => !insertedIds.has(id)).map(id => before.get(id)!),
      insertedMatchIds: matches.map(m => m.id),
    },
  };

  return { statement, lines, entries: touched, matches };
}

export interface UndoChanges {
  deleteEntryIds: string[];
  restoreEntries: Entry[];
  deleteMatchIds: string[];
}

/**
 * Reverses an import. Restores what the import changed; category and note edits the user made
 * since then are kept.
 */
export function planUndo(statement: Statement, entries: Entry[]): UndoChanges {
  const current = new Map(entries.map(e => [e.id, e]));
  const removed = new Set(statement.undo.insertedEntryIds);
  const restore = new Map<string, Entry>();

  for (const previous of statement.undo.previousEntries) {
    const now = current.get(previous.id);
    if (!now) continue;
    const keepUserCategory = now.categorySource === 'manual';
    restore.set(previous.id, {
      ...previous,
      note: now.note,
      categoryId: keepUserCategory ? now.categoryId : previous.categoryId,
      categorySource: keepUserCategory ? 'manual' : previous.categorySource,
    });
  }

  // Unpair transfers whose other side disappears.
  const removedGroups = new Set([...removed].map(id => current.get(id)?.transferGroupId).filter(Boolean));
  for (const e of entries) {
    if (removed.has(e.id) || restore.has(e.id) || !e.transferGroupId || !removedGroups.has(e.transferGroupId)) continue;
    const { transferGroupId: _, ...rest } = e;
    restore.set(e.id, e.categorySource === 'transfer' ? { ...rest, categoryId: null, categorySource: null } : rest);
  }

  return {
    deleteEntryIds: [...removed],
    restoreEntries: [...restore.values()],
    deleteMatchIds: statement.undo.insertedMatchIds,
  };
}
