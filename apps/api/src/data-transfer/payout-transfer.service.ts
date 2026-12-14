import { HttpException, Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, gte, lte, or, type SQL, like } from 'drizzle-orm';
import { bankAccountLabel, colomboToday, toCents } from '@care-platform/shared';
import { DRIZZLE, type Database } from '../database/database.module';
import { bankAccounts, caregivers, payoutStatements } from '../database/schema';
import type { AuthenticatedUser } from '../common/decorators/current-user.decorator';
import { PayoutsService } from '../billing/payouts.service';
import { PayoutAccountsService } from '../billing/payout-accounts.service';
import { headerKey, parseDate, parseEnum, readCsv, toCsv, type CsvColumn } from './csv.util';
import { MAX_IMPORT_ROWS, textCell, type ColumnSpec, type ImportIssue, type ImportReport, type ImportRowResult } from './import-types';
import type { PayoutExportDto } from './dto/transfer.dto';

const PAYMENT_TYPES = ['BANK', 'CASH', 'ONLINE'] as const;
const AMOUNT = /^\d{1,10}(\.\d{1,2})?$/;
const digits = (s: string) => s.replace(/\D/g, '');

/**
 * The transfer list: one row per pay statement, with where the money goes -
 * what to hand the bank (or key into its bulk-payment screen) after approving
 * the statements. Columns a bank needs are first; a row without the
 * caregiver's bank details says so in "Bank details".
 */
const TRANSFER_COLUMNS: CsvColumn<Record<string, unknown>>[] = [
  { header: 'Statement reference', value: (r) => r.reference },
  { header: 'Payee name', value: (r) => r.accountName },
  { header: 'Bank', value: (r) => r.bankName },
  { header: 'Branch', value: (r) => r.branch },
  { header: 'Account number', value: (r) => r.accountNumber },
  { header: 'Amount', value: (r) => r.total },
  { header: 'Narration', value: (r) => r.narration },
  { header: 'Bank details', value: (r) => (r.accountNumber ? 'OK' : 'MISSING') },
  { header: 'Caregiver registration number', value: (r) => r.registrationNumber },
  { header: 'Caregiver name', value: (r) => r.caregiverName },
  { header: 'NIC', value: (r) => r.nic },
  { header: 'Phone', value: (r) => r.phone },
  { header: 'Status', value: (r) => r.status },
  { header: 'Period start', value: (r) => r.periodStart },
  { header: 'Period end', value: (r) => r.periodEnd },
  { header: 'Paid on', value: (r) => r.paidOn },
  { header: 'Paid from', value: (r) => r.paidFrom },
  { header: 'Payment reference', value: (r) => r.paymentReference },
];

/** The bank's results back: which statements were paid, when, with what reference. */
export const PAYOUT_RESULT_COLUMNS: ColumnSpec[] = [
  { key: 'reference', header: 'Statement reference', required: true, max: 16 },
  { key: 'paidOn', header: 'Paid on', required: true },
  { key: 'amount', header: 'Amount' },
  { key: 'paymentType', header: 'Payment type' },
  { key: 'paidFrom', header: 'Paid from', max: 200 },
  { key: 'paymentReference', header: 'Payment reference', max: 120 },
];

const col = (key: string) => PAYOUT_RESULT_COLUMNS.find((c) => c.key === key)!;
const keyOf = (c: ColumnSpec) => headerKey(c.header);

const TEMPLATE_EXAMPLE: Record<string, string> = {
  reference: 'PS-2026-0001',
  paidOn: '2026-12-15',
  amount: '42500.00',
  paymentType: 'BANK',
  paidFrom: '001234567890',
  paymentReference: 'CEFT 88213',
};

/**
 * Caregiver payouts out (the transfer list) and back in (marking statements
 * paid from the bank's results). Marking paid goes through
 * PayoutsService.pay - the same checks and the same "you've been paid"
 * message as the button on the statement.
 */
@Injectable()
export class PayoutTransferService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    private readonly payouts: PayoutsService,
    private readonly accounts: PayoutAccountsService,
  ) {}

  resultTemplate(): string {
    return toCsv<Record<string, string>>(
      PAYOUT_RESULT_COLUMNS.map((c) => ({ header: c.header, value: (r) => r[c.key] ?? '' })),
      [TEMPLATE_EXAMPLE],
    );
  }

  /** Statements by status (the page asks for APPROVED - those waiting to be paid), search, and pay period ending from..to. */
  async export(filter: PayoutExportDto): Promise<{ csv: string; count: number }> {
    const conditions: SQL[] = [];
    if (filter.status) conditions.push(eq(payoutStatements.status, filter.status));
    if (filter.from) conditions.push(gte(payoutStatements.periodEnd, filter.from));
    if (filter.to) conditions.push(lte(payoutStatements.periodEnd, filter.to));
    if (filter.search?.trim()) {
      const t = `%${filter.search.trim()}%`;
      conditions.push(or(like(payoutStatements.reference, t), like(caregivers.fullName, t), like(caregivers.registrationNumber, t))!);
    }
    const rows = await this.db
      .select({
        s: payoutStatements,
        caregiverName: caregivers.fullName,
        registrationNumber: caregivers.registrationNumber,
        nic: caregivers.nic,
        phone: caregivers.primaryPhone,
      })
      .from(payoutStatements)
      .innerJoin(caregivers, eq(payoutStatements.caregiverId, caregivers.id))
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(asc(caregivers.fullName), asc(payoutStatements.periodStart));

    const payees = await this.accounts.forCaregivers(rows.map((r) => r.s.caregiverId));
    const business = new Map((await this.db.select().from(bankAccounts)).map((a) => [a.id, a]));
    const data = rows.map(({ s, caregiverName, registrationNumber, nic, phone }) => {
      const payee = payees.get(s.caregiverId);
      const from = s.bankAccountId ? business.get(s.bankAccountId) : undefined;
      return {
        ...s,
        caregiverName,
        registrationNumber: registrationNumber ?? '',
        nic: nic ?? '',
        phone: phone ?? '',
        accountName: payee?.accountName ?? '',
        bankName: payee?.bankName ?? '',
        branch: payee?.branch ?? '',
        accountNumber: payee?.accountNumber ?? '',
        // What the caregiver sees on their bank statement. Banks cut narrations short, so the reference comes first.
        narration: `${s.reference} pay ${s.periodStart} to ${s.periodEnd}`,
        paidOn: s.paidOn ?? '',
        paidFrom: from ? bankAccountLabel(from) : '',
        paymentReference: s.paymentReference ?? '',
      };
    });
    return { csv: toCsv(TRANSFER_COLUMNS, data), count: data.length };
  }

  /**
   * Marks approved statements paid from the bank's results. An Amount, when
   * given, must be the statement's total - a part-paid transfer is not a
   * paid statement. A statement already paid on that day is skipped.
   */
  async importResults(text: string, dryRun: boolean, actor: AuthenticatedUser, notify: boolean): Promise<ImportReport> {
    const { headers, records } = readCsv(text);
    const known = new Set(PAYOUT_RESULT_COLUMNS.map(keyOf));
    // The transfer list itself can come back with the results filled in: its other columns are fine to leave.
    const transferHeaders = new Set(TRANSFER_COLUMNS.map((c) => headerKey(c.header)));
    const report: ImportReport = {
      dryRun,
      total: records.length,
      ready: 0,
      created: 0,
      duplicates: 0,
      errors: 0,
      ignoredColumns: headers.filter((h) => h && !known.has(h) && !transferHeaders.has(h)),
      missingColumns: PAYOUT_RESULT_COLUMNS.filter((c) => c.required && !headers.includes(keyOf(c))).map((c) => c.header),
      rows: [],
    };
    if (report.missingColumns.length || records.length > MAX_IMPORT_ROWS) return report;

    const business = await this.db.select().from(bankAccounts);
    const seen = new Map<string, number>();
    const today = colomboToday();

    for (const record of records) {
      const errors: ImportIssue[] = [];
      const warnings: ImportIssue[] = [];
      const v = record.values;
      const text = (key: string) => textCell(v, col(key), errors, keyOf);
      const result: ImportRowResult = { row: record.rowNumber, name: v[keyOf(col('reference'))] || '', outcome: 'READY', errors, warnings };
      report.rows.push(result);

      const reference = text('reference')?.toUpperCase() ?? null;
      const paidRaw = text('paidOn');
      // A transfer list sent back unpaid (no "Paid on") is not an error, just nothing to do.
      if (reference && !paidRaw) {
        errors.length = 0;
        errors.push({ code: 'notPaidYet' });
        result.outcome = 'ERROR';
        report.errors++;
        continue;
      }
      const paidOn = paidRaw ? parseDate(paidRaw) : null;
      if (paidRaw && !paidOn) errors.push({ code: 'invalid', column: col('paidOn').header, value: paidRaw });
      if (paidOn && paidOn > today) errors.push({ code: 'futureDate', column: col('paidOn').header, value: paidRaw! });

      const typeRaw = text('paymentType');
      const paymentType = typeRaw ? parseEnum(typeRaw, PAYMENT_TYPES) : 'BANK';
      if (typeRaw && !paymentType)
        errors.push({ code: 'invalid', column: col('paymentType').header, value: typeRaw, params: { allowed: PAYMENT_TYPES.join(', ') } });

      const fromRaw = text('paidFrom');
      let bankAccountId: string | undefined;
      if (fromRaw) {
        const want = digits(fromRaw);
        const matches = business.filter(
          (a) => (want.length >= 4 && digits(a.accountNumber) === want) || bankAccountLabel(a).toLowerCase() === fromRaw.toLowerCase(),
        );
        if (matches.length === 1) bankAccountId = matches[0].id;
        else errors.push({ code: 'notFound', column: col('paidFrom').header, value: fromRaw });
      }
      const paymentReference = text('paymentReference') ?? undefined;
      const amountRaw =
        text('amount')
          ?.replace(/,/g, '')
          .replace(/^(rs\.?|lkr)\s*/i, '') ?? null;
      if (amountRaw && !AMOUNT.test(amountRaw)) errors.push({ code: 'notNumber', column: col('amount').header, value: amountRaw });

      let statement: { id: string; status: string; total: string; paidOn: string | null; caregiverName: string } | null = null;
      if (reference) {
        const [row] = await this.db
          .select({
            id: payoutStatements.id,
            status: payoutStatements.status,
            total: payoutStatements.total,
            paidOn: payoutStatements.paidOn,
            caregiverName: caregivers.fullName,
          })
          .from(payoutStatements)
          .innerJoin(caregivers, eq(payoutStatements.caregiverId, caregivers.id))
          .where(eq(payoutStatements.reference, reference))
          .limit(1);
        if (!row) errors.push({ code: 'notFound', column: col('reference').header, value: reference });
        else {
          statement = row;
          result.name = `${reference} · ${row.caregiverName}`;
          result.id = row.id;
        }
      }

      if (statement && !errors.length) {
        const earlier = seen.get(statement.id);
        if (earlier !== undefined) errors.push({ code: 'duplicateFile', params: { row: earlier } });
        else seen.set(statement.id, record.rowNumber);
      }
      if (statement && !errors.length) {
        if (statement.status === 'PAID') {
          if (statement.paidOn === paidOn) {
            result.outcome = 'DUPLICATE';
            errors.push({ code: 'duplicate', column: col('reference').header, params: { match: reference! } });
          } else errors.push({ code: 'alreadyPaid', column: col('reference').header, value: reference! });
        } else if (statement.status !== 'APPROVED') {
          errors.push({ code: 'notPayable', column: col('reference').header, value: reference!, params: { status: statement.status } });
        } else if (amountRaw && AMOUNT.test(amountRaw) && toCents(amountRaw) !== toCents(statement.total)) {
          errors.push({ code: 'amountDiffers', column: col('amount').header, value: amountRaw, params: { total: statement.total } });
        }
        if (!errors.length && paymentType === 'BANK' && !bankAccountId && business.some((a) => a.active)) {
          warnings.push({ code: 'noAccount', column: col('paidFrom').header });
        }
      }

      if (result.outcome === 'DUPLICATE') {
        report.duplicates++;
        continue;
      }
      if (errors.length || !statement || !paidOn || !paymentType) {
        result.outcome = 'ERROR';
        report.errors++;
        continue;
      }
      if (dryRun) {
        report.ready++;
        continue;
      }
      try {
        await this.payouts.pay(
          statement.id,
          {
            paidOn,
            paymentType,
            method: paymentType === 'BANK' ? 'BANK_TRANSFER' : undefined,
            bankAccountId,
            reference: paymentReference,
            notify,
          },
          actor,
        );
        result.outcome = 'CREATED';
        report.created++;
      } catch (err) {
        result.outcome = 'ERROR';
        errors.push(
          err instanceof HttpException
            ? { code: 'rule', params: { message: err.message } }
            : { code: 'failed', params: { message: (err as Error).message?.slice(0, 200) ?? '' } },
        );
        report.errors++;
      }
    }
    return report;
  }
}
