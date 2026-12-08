import { ExcelParserService, normalizeHeader } from './excel-parser.service';

describe('ExcelParserService', () => {
  describe('normalizeHeader', () => {
    it('strips accents, case and punctuation', () => {
      expect(normalizeHeader('N° Operación')).toBe('noperacion');
      expect(normalizeHeader('Numero de Operacion')).toBe('numerodeoperacion');
      expect(normalizeHeader(' Descripción ')).toBe('descripcion');
    });
  });

  describe('mapRows', () => {
    it('reads the bank export (Numero de Operacion)', () => {
      const rows = ExcelParserService.mapRows([
        { Fecha: '2026-10-21', Descripcion: 'TRANSF', Moneda: 'S/', Monto: '-2,751.20', 'Numero de Operacion': '01110772' },
      ], 1);
      expect(rows).toEqual([jasmine.objectContaining({
        dateTransaction: '2026-10-21',
        amount: -2751.2,
        currency: 'PEN',
        strOperationNumber: '01110772',
      })]);
    });

    it('parses DD/MM/YYYY dates', () => {
      const rows = ExcelParserService.mapRows([
        { Fecha: '21/10/2026', Descripcion: 'X', Moneda: 'S/', Monto: 1 },
      ], 1);
      expect(rows[0].dateTransaction).toBe('2026-10-21');
    });

    it('reads the card export (ISO dates, no operation number)', () => {
      const rows = ExcelParserService.mapRows([
        { Fecha: '2026-10-20', Descripcion: 'QUMA_PSIS 4', Moneda: 'S/', Monto: -12.5 },
      ], 1);
      expect(rows[0].dateTransaction).toBe('2026-10-20');
      expect(rows[0].strOperationNumber).toBeUndefined();
    });

    it('still accepts the legacy N° Operacion header and converts USD', () => {
      const rows = ExcelParserService.mapRows([
        { Fecha: '2026-10-20', Descripcion: 'X', Moneda: '$', Monto: 10, 'N° Operacion': '77' },
      ], 3.5);
      expect(rows[0].strOperationNumber).toBe('77');
      expect(rows[0].currency).toBe('USD');
      expect(rows[0].amountPen).toBe(35);
    });

    it('skips rows missing required columns', () => {
      expect(ExcelParserService.mapRows([{ Fecha: '2026-10-20', Descripcion: 'X' }], 1)).toEqual([]);
    });
  });
});
