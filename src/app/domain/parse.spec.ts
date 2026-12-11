import { normalizeHeader, ParseError, parseRows } from './parse';

const base = { Fecha: '2026-10-20', Descripcion: 'X', Moneda: 'S/', Monto: -12.5 };

describe('parse', () => {
  it('normalizes headers', () => {
    expect(normalizeHeader('N° Operación')).toBe('noperacion');
    expect(normalizeHeader(' Descripción ')).toBe('descripcion');
  });

  it('reads the bank layout with an operation number', () => {
    const [r] = parseRows([{ ...base, Fecha: '21/10/2026', Monto: '-2,751.20', 'Numero de Operacion': '01110772' }]);
    expect(r).toEqual(jasmine.objectContaining({ date: '2026-10-21', amount: -275120, operationNumber: '01110772' }));
  });

  it('reads date cells and USD', () => {
    const [r] = parseRows([{ ...base, Fecha: new Date(2026, 8, 4, 0, 0, 36), Moneda: '$', Monto: 10 }]);
    expect(r).toEqual(jasmine.objectContaining({ date: '2026-09-04', currency: 'USD', amount: 1000 }));
  });

  it('rejects the whole file when a date is a bare number, naming the row', () => {
    expect(() => parseRows([base, { ...base, Fecha: 24 }])).toThrowError(ParseError, /row 3: date "24"/);
    expect(() => parseRows([{ ...base, Fecha: '26' }])).toThrowError(ParseError);
  });

  it('rejects impossible dates, bad amounts and unknown currencies', () => {
    expect(() => parseRows([{ ...base, Fecha: '31/02/2026' }])).toThrowError(ParseError);
    expect(() => parseRows([{ ...base, Monto: 'abc' }])).toThrowError(ParseError, /amount/);
    expect(() => parseRows([{ ...base, Moneda: 'EUR' }])).toThrowError(ParseError, /currency/);
  });

  it('skips blank rows and refuses files without the columns', () => {
    expect(parseRows([base, { Fecha: null, Descripcion: null, Moneda: null, Monto: null }]).length).toBe(1);
    expect(() => parseRows([{ Foo: 1 }])).toThrowError(ParseError, /missing column|no movements/);
  });
});
