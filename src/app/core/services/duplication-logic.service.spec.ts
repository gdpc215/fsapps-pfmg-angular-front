import { DuplicationLogicService } from './duplication-logic.service';
import { RawImportRow } from '../models/import-batch.model';
import { AccountType, Transaction } from '../models/transaction.model';

const raw = (o: Partial<RawImportRow> = {}): RawImportRow => ({
  dateTransaction: '2026-10-20', description: 'QUMA_PSIS 4', currency: 'PEN',
  amount: -12.5, amountPen: -12.5, ...o,
});

let seq = 0;
const stored = (o: Partial<Transaction> = {}): Transaction => ({
  id: `t${++seq}`, dateCreation: '', dateModification: '',
  accountId: 'acc', accountType: 'CREDIT_CARD',
  dateTransaction: '2026-10-20', strDescription: 'QUMA_PSIS 4', strCurrency: 'PEN',
  decAmount: -12.5, decAmountPen: -12.5, strStatus: 'ACTIVE', ...o,
});

describe('DuplicationLogicService', () => {
  const svc = new DuplicationLogicService();
  const annotate = (incoming: RawImportRow[], existing: Transaction[], type: AccountType = 'CREDIT_CARD') =>
    svc.annotate(incoming, existing, [], 'acc', type, false);

  it('consumes each stored row once (2 incoming vs 1 stored keeps one)', () => {
    const res = annotate([raw(), raw()], [stored()]);
    expect(res.map(r => r.flag)).toEqual(['AUTO_DUPLICATE', 'NONE']);
  });

  it('matches two identical rows against two stored rows', () => {
    const res = annotate([raw(), raw()], [stored(), stored()]);
    expect(res.map(r => r.flag)).toEqual(['AUTO_DUPLICATE', 'AUTO_DUPLICATE']);
  });

  it('imports identical same-day rows when nothing is stored', () => {
    expect(annotate([raw(), raw()], []).map(r => r.flag)).toEqual(['NONE', 'NONE']);
  });

  it('matches against PENDING rows too', () => {
    const res = annotate([raw()], [stored({ strStatus: 'PENDING' })]);
    expect(res[0].flag).toBe('AUTO_DUPLICATE');
  });

  it('ignores DELETED rows and other accounts', () => {
    const res = annotate([raw()], [stored({ strStatus: 'DELETED' }), stored({ accountId: 'other' })]);
    expect(res[0].flag).toBe('NONE');
  });

  describe('D1 (debit operation number)', () => {
    const op = (o: Partial<RawImportRow> = {}) =>
      raw({ description: 'TRANSF A', strOperationNumber: '01110772', ...o });

    it('dedupes by operation number + date + amount even if description changed', () => {
      const ex = stored({ accountType: 'DEBIT_ACCOUNT', strDescription: 'OTHER TEXT', strOperationNumber: '01110772' });
      expect(annotate([op()], [ex], 'DEBIT_ACCOUNT')[0].flag).toBe('AUTO_DUPLICATE');
    });

    it('does not dedupe on constant operation numbers (ITF, interest)', () => {
      const ex = stored({ strDescription: 'ITF', strOperationNumber: '00000003', decAmount: -0.5 });
      const res = annotate(
        [raw({ description: 'ZZZZZZZZZZZ', amount: -1.2, strOperationNumber: '00000003' })], [ex], 'DEBIT_ACCOUNT');
      expect(res[0].flag).toBe('NONE');
    });

    it('does not dedupe same op number with a different amount', () => {
      const ex = stored({ strDescription: 'AAAAAAAAAAA', strOperationNumber: '01110772', decAmount: -800 });
      const res = annotate([op({ description: 'ZZZZZZZZZZZ', amount: -2751.2 })], [ex], 'DEBIT_ACCOUNT');
      expect(res[0].flag).toBe('NONE');
    });
  });

  describe('coverageGap', () => {
    it('warns when the import starts after the newest stored row', () => {
      expect(svc.coverageGap([raw({ dateTransaction: '2026-10-25' })], [stored()], 'acc')).toContain('Possible gap');
    });

    it('is silent when ranges overlap or nothing is stored', () => {
      expect(svc.coverageGap([raw()], [stored()], 'acc')).toBeNull();
      expect(svc.coverageGap([raw()], [], 'acc')).toBeNull();
    });
  });
});
