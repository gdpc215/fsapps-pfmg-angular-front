import * as XLSX from 'xlsx';
import { isoDate, makeDate } from './dates';
import { toCents } from './money';
import { Currency, ParsedRow } from './types';

const REQUIRED = ['fecha', 'descripcion', 'moneda', 'monto'] as const;
const OPERATION_COLUMNS = ['numerodeoperacion', 'noperacion', 'numoperacion', 'nrooperacion', 'operacion'];

export class ParseError extends Error {
  constructor(message: string, readonly problems: string[] = []) {
    super(problems.length ? `${message} ${problems.slice(0, 8).join('; ')}${problems.length > 8 ? '; …' : ''}` : message);
  }
}

export interface ParsedFile {
  rows: ParsedRow[];
  sheetCount: number;
}

/** Lowercase, strip accents, keep only letters and digits ("N° Operación" -> "noperacion"). */
export function normalizeHeader(header: string): string {
  return header.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function parseWorkbook(data: ArrayBuffer | Uint8Array): ParsedFile {
  const workbook = XLSX.read(data, { type: 'array', cellDates: true });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: null, blankrows: true });
  return { rows: parseRows(raw), sheetCount: workbook.SheetNames.length };
}

/** Parses sheet rows. Rejects the whole file when any row is invalid. */
export function parseRows(rawRows: Record<string, unknown>[]): ParsedRow[] {
  const rows: ParsedRow[] = [];
  const problems: string[] = [];
  const headers = new Set<string>();

  rawRows.forEach((raw, index) => {
    const r: Record<string, unknown> = {};
    for (const key of Object.keys(raw)) {
      const name = normalizeHeader(key);
      headers.add(name);
      r[name] = raw[key];
    }
    if (REQUIRED.every(c => isBlank(r[c]))) return;

    const rowNumber = index + 2; // the header is row 1
    const date = parseDate(r['fecha']);
    const amount = parseAmount(r['monto']);
    const currency = parseCurrency(r['moneda']);
    const description = isBlank(r['descripcion']) ? '' : String(r['descripcion']).trim();

    const bad: string[] = [];
    if (!date) bad.push(`date "${String(r['fecha'] ?? '')}"`);
    if (amount === undefined) bad.push(`amount "${String(r['monto'] ?? '')}"`);
    if (!currency) bad.push(`currency "${String(r['moneda'] ?? '')}"`);
    if (!description) bad.push('empty description');
    if (bad.length) {
      problems.push(`row ${rowNumber}: ${bad.join(', ')}`);
      return;
    }

    const op = OPERATION_COLUMNS.map(c => r[c]).find(v => !isBlank(v));
    rows.push({
      row: rowNumber,
      date: date!,
      description,
      currency: currency!,
      amount: amount!,
      ...(op === undefined ? {} : { operationNumber: String(op).trim() }),
    });
  });

  const missing = REQUIRED.filter(c => !headers.has(c));
  if (rawRows.length && missing.length) throw new ParseError(`Not a statement file: missing column ${missing.join(', ')}.`);
  if (problems.length) throw new ParseError('Invalid rows:', problems);
  if (!rows.length) throw new ParseError('The file has no movements.');
  return rows;
}

function isBlank(value: unknown): boolean {
  return value === null || value === undefined || String(value).trim() === '';
}

function parseDate(value: unknown): string | undefined {
  if (value instanceof Date) {
    // Excel date cells can sit a few seconds off midnight; nudging by an hour is safe.
    const [y, m, d] = isoDate(new Date(value.getTime() + 3_600_000)).split('-').map(Number);
    return makeDate(y, m, d);
  }
  if (typeof value !== 'string') return undefined;
  const text = value.trim();
  const dmy = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (dmy) return makeDate(+dmy[3], +dmy[2], +dmy[1]);
  const ymd = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (ymd) return makeDate(+ymd[1], +ymd[2], +ymd[3]);
  return undefined;
}

function parseAmount(value: unknown): number | undefined {
  if (isBlank(value)) return undefined;
  const n = typeof value === 'number' ? value : Number(String(value).replace(/,/g, '').trim());
  return Number.isFinite(n) ? toCents(n) : undefined;
}

function parseCurrency(value: unknown): Currency | undefined {
  const text = String(value ?? '').trim().toUpperCase();
  if (text === 'S/' || text === 'S/.' || text === 'PEN') return 'PEN';
  if (text === '$' || text === 'US$' || text === 'USD') return 'USD';
  return undefined;
}
