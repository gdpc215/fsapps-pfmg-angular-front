import { Injectable } from '@angular/core';
import * as XLSX from 'xlsx';
import { RawImportRow, ParseFileResult } from '../models/import-batch.model';

/** Normalized header names (see normalizeHeader) */
const COL_FECHA       = 'fecha';
const COL_DESCRIPCION = 'descripcion';
const COL_MONEDA      = 'moneda';
const COL_MONTO       = 'monto';
const COLS_OPERACION  = ['numerodeoperacion', 'noperacion', 'numoperacion', 'nrooperacion', 'operacion'];

/** Lowercase, strip accents, and drop everything but letters/digits ("N° Operación" -> "noperacion"). */
export function normalizeHeader(header: string): string {
  return header
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

export class ParseValidationError extends Error {
  constructor(message: string) { super(message); }
}

@Injectable({ providedIn: 'root' })
export class ExcelParserService {

  async parseFile(file: File, usdExchangeRate: number): Promise<ParseFileResult> {
    if (!file.name.toLowerCase().endsWith('.xlsx')) {
      throw new ParseValidationError('Only .xlsx files are supported.');
    }
    if (file.size > 10 * 1024 * 1024) {
      throw new ParseValidationError('File is too large (max 10 MB).');
    }

    const buffer   = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: 'array', cellDates: true });
    const hasMultipleSheets = workbook.SheetNames.length > 1;

    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    const rawRows: any[] = XLSX.utils.sheet_to_json(sheet, { defval: null });

    const rows = ExcelParserService.mapRows(rawRows, usdExchangeRate);

    return {
      rows,
      hasMultipleSheets,
      hasUsdRows: rows.some(r => r.currency === 'USD'),
    };
  }

  /** Maps raw sheet rows (any supported header variant) to import rows. */
  static mapRows(rawRows: Record<string, any>[], usdExchangeRate: number): RawImportRow[] {
    const svc = new ExcelParserService();
    return rawRows
      .map(raw => {
        const r: Record<string, any> = {};
        for (const key of Object.keys(raw)) r[normalizeHeader(key)] = raw[key];
        return r;
      })
      .filter(r =>
        r[COL_FECHA]       != null &&
        r[COL_DESCRIPCION] != null &&
        r[COL_MONEDA]      != null &&
        r[COL_MONTO]       != null
      )
      .map(r => {
        const currency = String(r[COL_MONEDA]).trim() === '$' ? 'USD' : 'PEN';
        const amount   = svc.parseAmount(r[COL_MONTO]);
        const opKey    = COLS_OPERACION.find(k => r[k] != null && String(r[k]).trim() !== '');
        return {
          dateTransaction: svc.parseDate(r[COL_FECHA]),
          description:     String(r[COL_DESCRIPCION]).trim(),
          currency,
          amount,
          amountPen: currency === 'PEN' ? amount : amount * usdExchangeRate,
          strOperationNumber: opKey ? String(r[opKey]).trim() : undefined,
        } satisfies RawImportRow;
      });
  }

  private parseDate(value: any): string {
    if (value instanceof Date) {
      const y = value.getFullYear();
      const m = String(value.getMonth() + 1).padStart(2, '0');
      const d = String(value.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
    const str = String(value).trim();
    // DD/MM/YYYY (common Peruvian bank format)
    const ddmm = str.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (ddmm) return `${ddmm[3]}-${ddmm[2]}-${ddmm[1]}`;
    // YYYY-MM-DD passthrough
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
    return str; // unknown; will fail row-level validation downstream
  }

  private parseAmount(raw: any): number {
    if (raw == null) return 0;
    const cleaned = String(raw).replace(/,/g, '');
    const n = Number(cleaned);
    return isNaN(n) ? 0 : n;
  }
}
