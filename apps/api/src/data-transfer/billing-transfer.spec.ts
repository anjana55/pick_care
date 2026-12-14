import { BillingTransferService, PAYMENT_COLUMNS } from './billing-transfer.service';
import type { Database } from '../database/database.module';
import type { InvoicesService } from '../billing/invoices.service';
import type { AuthenticatedUser } from '../common/decorators/current-user.decorator';

/**
 * A database stand-in: every query chain resolves, when awaited, to the next
 * queued answer, in the order the service asks.
 */
function fakeDb(answers: unknown[][]) {
  const queue = [...answers];
  const chain = (): unknown =>
    new Proxy(
      {},
      {
        get: (_t, prop) => {
          if (prop === 'then') return (resolve: (v: unknown) => void) => resolve(queue.shift() ?? []);
          return () => chain();
        },
      },
    );
  return { select: () => chain(), remaining: () => queue.length } as unknown as Database & { remaining: () => number };
}

const actor = { userId: 'u1', role: 'ADMIN' } as AuthenticatedUser;
const account = { id: 'acc1', bankName: 'BOC', branch: null, accountName: 'Pick Care', accountNumber: '0012-3456-7890', active: true };
const invoice = (over: Record<string, string> = {}) => ({
  id: 'inv1',
  status: 'ISSUED',
  total: '15000.00',
  amountPaid: '0.00',
  clientName: 'Kamala Silva',
  ...over,
});
const header = 'Invoice number,Amount,Paid on,Payment type,Detail,Bank account,Reference,Note';

function service(answers: unknown[][], recordPayment = jest.fn().mockResolvedValue({})) {
  const db = fakeDb(answers);
  return { svc: new BillingTransferService(db, { recordPayment } as unknown as InvoicesService), recordPayment, db };
}

describe('payments import', () => {
  it('checks part-payments of one invoice against the balance left after the rows above', async () => {
    const csv = [header, 'INV-1,"10,000",2026-12-01,BANK,BANK_TRANSFER,001234567890,Slip 1,', 'INV-1,6000,02/12/2026,Cash,,,,'].join('\n');
    const { svc } = service([[account], [invoice()], [], [invoice()], []]);
    const report = await svc.importPayments(csv, true, actor, true);
    expect(report.rows.map((r) => r.outcome)).toEqual(['READY', 'ERROR']);
    expect(report.rows[1].errors).toEqual([{ code: 'overBalance', column: 'Amount', params: { balance: '5000.00' } }]);
    expect(report.ready).toBe(1);
  });

  it('marks the row that pays an invoice in full', async () => {
    const csv = [header, 'INV-1,15000,2026-12-01,CASH,,,,'].join('\n');
    const { svc } = service([[account], [invoice()], []]);
    const report = await svc.importPayments(csv, true, actor, true);
    expect(report.rows[0]).toMatchObject({ outcome: 'READY', settles: true, name: 'INV-1 · Kamala Silva' });
  });

  it('skips a payment already recorded - also on an invoice it has since settled', async () => {
    const csv = [header, 'INV-1,15000,2026-12-01,CASH,,,R-9,'].join('\n');
    const { svc } = service([[account], [invoice({ status: 'PAID', amountPaid: '15000.00' })], [{ id: 'pay1' }]]);
    const report = await svc.importPayments(csv, true, actor, true);
    expect(report.rows[0].outcome).toBe('DUPLICATE');
    expect(report.duplicates).toBe(1);
  });

  it('refuses a new payment on a paid invoice, an unknown or draft invoice, bad amounts and future dates', async () => {
    const csv = [
      header,
      'INV-1,100,2026-12-01,CASH,,,,',
      'INV-404,100,2026-12-01,CASH,,,,',
      'INV-2,100,2026-12-01,CASH,,,,',
      'INV-3,abc,2999-01-01,CASH,,,,',
    ].join('\n');
    const { svc } = service([
      [account],
      [invoice({ status: 'PAID', amountPaid: '15000.00' })],
      [],
      [],
      [invoice({ id: 'inv2', status: 'DRAFT' })],
      [invoice({ id: 'inv3' })],
    ]);
    const report = await svc.importPayments(csv, true, actor, true);
    expect(report.rows.map((r) => r.errors.map((e) => e.code))).toEqual([['alreadyPaid'], ['notFound'], ['notPayable'], ['notNumber', 'futureDate']]);
    expect(report.errors).toBe(4);
  });

  it('flags a bank account it cannot find, and a bank payment without one', async () => {
    const csv = [header, 'INV-1,100,2026-12-01,BANK,,9999999,,', 'INV-1,100,2026-12-02,BANK,,,,'].join('\n');
    const { svc } = service([[account], [invoice()], [invoice()], []]);
    const report = await svc.importPayments(csv, true, actor, true);
    expect(report.rows[0].errors).toEqual([{ code: 'notFound', column: 'Bank account', value: '9999999' }]);
    expect(report.rows[1].warnings).toEqual([{ code: 'noAccount', column: 'Bank account' }]);
  });

  it('records each payment through the invoice page path, with the receipt setting', async () => {
    const csv = [header, 'INV-1,"Rs. 2,500.5",2026-12-01,BANK,CHEQUE,0012-3456-7890,Chq 55,December'].join('\n');
    const { svc, recordPayment } = service([[account], [invoice()], []]);
    const report = await svc.importPayments(csv, false, actor, false);
    expect(report.created).toBe(1);
    expect(recordPayment).toHaveBeenCalledWith(
      'inv1',
      {
        amount: '2500.50',
        paymentType: 'BANK',
        method: 'CHEQUE',
        bankAccountId: 'acc1',
        paidOn: '2026-12-01',
        reference: 'Chq 55',
        note: 'December',
        kind: 'PAYMENT',
        notify: false,
      },
      actor,
    );
  });

  it('only needs the invoice, amount, day and type', () => {
    expect(PAYMENT_COLUMNS.filter((c) => c.required).map((c) => c.header)).toEqual(['Invoice number', 'Amount', 'Paid on', 'Payment type']);
  });
});
