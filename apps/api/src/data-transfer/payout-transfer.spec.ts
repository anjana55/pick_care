import { PayoutTransferService } from './payout-transfer.service';
import type { Database } from '../database/database.module';
import type { PayoutsService } from '../billing/payouts.service';
import type { PayoutAccountsService } from '../billing/payout-accounts.service';
import type { AuthenticatedUser } from '../common/decorators/current-user.decorator';

/** Each awaited query chain resolves to the next queued answer, in the order the service asks. */
function fakeDb(answers: unknown[][]) {
  const queue = [...answers];
  const chain = (): unknown =>
    new Proxy(
      {},
      {
        get: (_t, prop) => (prop === 'then' ? (resolve: (v: unknown) => void) => resolve(queue.shift() ?? []) : () => chain()),
      },
    );
  return { select: () => chain() } as unknown as Database;
}

const actor = { userId: 'u1', role: 'ADMIN' } as AuthenticatedUser;
const business = { id: 'biz1', bankName: 'BOC', branch: null, accountName: 'Pick Care', accountNumber: '0012-3456-7890', active: true };
const statement = (over: Record<string, unknown> = {}) => ({
  id: 'ps1',
  status: 'APPROVED',
  total: '42500.00',
  paidOn: null,
  caregiverName: 'Nimali Perera',
  ...over,
});
const header = 'Statement reference,Paid on,Amount,Payment type,Paid from,Payment reference';

function service(answers: unknown[][], payees = new Map()) {
  const pay = jest.fn().mockResolvedValue({});
  const svc = new PayoutTransferService(
    fakeDb(answers),
    { pay } as unknown as PayoutsService,
    { forCaregivers: jest.fn().mockResolvedValue(payees) } as unknown as PayoutAccountsService,
  );
  return { svc, pay };
}

describe('payouts transfer list', () => {
  it("lists each statement with the caregiver's bank account, and says when it is missing", async () => {
    const s = (id: string, cg: string, ref: string) => ({
      s: {
        id,
        caregiverId: cg,
        reference: ref,
        status: 'APPROVED',
        periodStart: '2026-12-01',
        periodEnd: '2026-12-15',
        total: '42500.00',
        bankAccountId: null,
        paidOn: null,
        paymentReference: null,
      },
      caregiverName: cg === 'cg1' ? 'Nimali Perera' : 'Sunil Fernando',
      registrationNumber: cg.toUpperCase(),
      nic: '199012345678',
      phone: '0771234567',
    });
    const payees = new Map([
      ['cg1', { caregiverId: 'cg1', bankName: 'Sampath Bank', branch: 'Nugegoda', accountName: 'N Perera', accountNumber: '100200300400' }],
    ]);
    const { svc } = service([[s('ps1', 'cg1', 'PS-1'), s('ps2', 'cg2', 'PS-2')], [business]], payees);
    const { csv, count } = await svc.export({ status: 'APPROVED' });
    const lines = csv.replace(/^\uFEFF/, '').trim().split(/\r?\n/);
    expect(count).toBe(2);
    expect(lines[0]).toMatch(/^Statement reference,Payee name,Bank,Branch,Account number,Amount,Narration,Bank details,/);
    expect(lines[1]).toMatch(/^PS-1,N Perera,Sampath Bank,Nugegoda,100200300400,42500.00,PS-1 pay 2026-12-01 to 2026-12-15,OK,/);
    expect(lines[2]).toMatch(/^PS-2,,,,,42500.00,PS-2 pay 2026-12-01 to 2026-12-15,MISSING,/);
  });
});

describe('payout results import', () => {
  it('marks approved statements paid through the Mark paid path', async () => {
    const csv = [header, 'ps-1,15/11/2026,"42,500.00",,001234567890,CEFT 88213'].join('\n');
    const { svc, pay } = service([[business], [statement()]]);
    const check = await svc.importResults(csv, true, actor, true);
    expect(check.rows[0]).toMatchObject({ outcome: 'READY', name: 'PS-1 · Nimali Perera' });

    const { svc: svc2, pay: pay2 } = service([[business], [statement()]]);
    const done = await svc2.importResults(csv, false, actor, false);
    expect(done.created).toBe(1);
    expect(pay).not.toHaveBeenCalled();
    expect(pay2).toHaveBeenCalledWith(
      'ps1',
      { paidOn: '2026-11-15', paymentType: 'BANK', method: 'BANK_TRANSFER', bankAccountId: 'biz1', reference: 'CEFT 88213', notify: false },
      actor,
    );
  });

  it('refuses a different amount, a draft, and a statement paid on another day; skips one already paid that day', async () => {
    const csv = [header, 'PS-1,2026-11-15,40000,,,', 'PS-2,2026-11-15,,,,', 'PS-3,2026-11-15,,,,', 'PS-4,2026-11-15,,,,'].join('\n');
    const { svc } = service([
      [business],
      [statement()],
      [statement({ id: 'ps2', status: 'DRAFT' })],
      [statement({ id: 'ps3', status: 'PAID', paidOn: '2026-11-01' })],
      [statement({ id: 'ps4', status: 'PAID', paidOn: '2026-11-15' })],
    ]);
    const report = await svc.importResults(csv, true, actor, true);
    expect(report.rows.map((r) => [r.outcome, r.errors.map((e) => e.code)])).toEqual([
      ['ERROR', ['amountDiffers']],
      ['ERROR', ['notPayable']],
      ['ERROR', ['alreadyPaid']],
      ['DUPLICATE', ['duplicate']],
    ]);
  });

  it('leaves rows of a transfer list sent back without a paid date, and warns when the paying account is missing', async () => {
    const csv = [header, 'PS-1,,,,,', 'PS-2,2026-11-15,,,,'].join('\n');
    const { svc } = service([[business], [statement({ id: 'ps2' })]]);
    const report = await svc.importResults(csv, true, actor, true);
    expect(report.rows[0].errors).toEqual([{ code: 'notPaidYet' }]);
    expect(report.rows[1]).toMatchObject({ outcome: 'READY', warnings: [{ code: 'noAccount', column: 'Paid from' }] });
  });
});
