import { HttpException, Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, gte, isNull, lte, or, sql, type SQL, like } from 'drizzle-orm';
import { bankAccountLabel, colomboToday, fromCents, isoToColomboLocal, toCents } from '@care-platform/shared';
import { DRIZZLE, type Database } from '../database/database.module';
import { bankAccounts, bookings, invoicePayments, invoices, patients, users } from '../database/schema';
import type { AuthenticatedUser } from '../common/decorators/current-user.decorator';
import { InvoicesService } from '../billing/invoices.service';
import { headerKey, parseDate, parseEnum, readCsv, toCsv, type CsvColumn } from './csv.util';
import { MAX_IMPORT_ROWS, textCell, type ColumnSpec, type ImportIssue, type ImportReport, type ImportRowResult } from './import-types';
import type { BillingExportDto } from './dto/transfer.dto';

/** The ways a payment is recorded by hand (PayHere payments come from PayHere itself). */
const PAYMENT_TYPES = ['CASH', 'BANK', 'ONLINE'] as const;
const PAYMENT_DETAILS = ['CASH', 'BANK_TRANSFER', 'CHEQUE', 'CARD', 'OTHER'] as const;
const AMOUNT = /^\d{1,10}(\.\d{1,2})?$/;

/**
 * The payments spreadsheet, for recording many payments at once (a bank
 * statement, a day's cash book): one payment per row against an issued
 * invoice, found by its number.
 */
export const PAYMENT_COLUMNS: ColumnSpec[] = [
  { key: 'invoiceNumber', header: 'Invoice number', required: true, max: 24 },
  { key: 'clientName', header: 'Client name', exportOnly: true },
  { key: 'amount', header: 'Amount', required: true },
  { key: 'paidOn', header: 'Paid on', required: true },
  { key: 'paymentType', header: 'Payment type', required: true },
  { key: 'method', header: 'Detail' },
  { key: 'bankAccount', header: 'Bank account', max: 200 },
  { key: 'reference', header: 'Reference', max: 120 },
  { key: 'note', header: 'Note', max: 500 },
  { key: 'source', header: 'Recorded by', exportOnly: true },
  { key: 'externalId', header: 'PayHere payment id', exportOnly: true },
  { key: 'recordedAt', header: 'Recorded at', exportOnly: true },
];

/** One row per invoice, with what has been paid and what is still due. */
const INVOICE_COLUMNS: CsvColumn<Record<string, unknown>>[] = [
  { header: 'Invoice number', value: (r) => r.number ?? '(draft)' },
  { header: 'Status', value: (r) => r.status },
  { header: 'Client name', value: (r) => r.clientName },
  { header: 'Bill to', value: (r) => r.billToName },
  { header: 'Client email', value: (r) => r.clientEmail },
  { header: 'Client phone', value: (r) => r.clientPhone },
  { header: 'Booking reference', value: (r) => r.bookingReference },
  { header: 'Basis', value: (r) => r.basis },
  { header: 'Period start', value: (r) => r.periodStart },
  { header: 'Period end', value: (r) => r.periodEnd },
  { header: 'Issue date', value: (r) => r.issueDate },
  { header: 'Due date', value: (r) => r.dueDate },
  { header: 'Subtotal', value: (r) => r.subtotal },
  { header: 'Discount', value: (r) => r.discountAmount },
  { header: 'Tax name', value: (r) => r.taxName },
  { header: 'Tax', value: (r) => r.taxAmount },
  { header: 'Total', value: (r) => r.total },
  { header: 'Paid', value: (r) => r.amountPaid },
  { header: 'Balance', value: (r) => r.balance },
  { header: 'Days overdue', value: (r) => r.daysOverdue },
  { header: 'Paid at', value: (r) => r.paidAtText },
  { header: 'Void reason', value: (r) => r.voidReason },
];

const col = (key: string) => PAYMENT_COLUMNS.find((c) => c.key === key)!;
const keyOf = (c: ColumnSpec) => headerKey(c.header);
const digits = (s: string) => s.replace(/\D/g, '');

const TEMPLATE_EXAMPLE: Record<string, string> = {
  invoiceNumber: 'INV-2026-0001',
  amount: '15000.00',
  paidOn: '2026-12-10',
  paymentType: 'BANK',
  method: 'BANK_TRANSFER',
  bankAccount: '1234567890',
  reference: 'Slip 4471',
  note: 'From the December bank statement',
};

interface PreparedPayment {
  invoiceId: string;
  /** What was still due on the invoice before this import. */
  balanceCents: number;
  /** Already paid in full: nothing more can be recorded. */
  paid: boolean;
  invoiceNumber: string;
  clientName: string;
  cents: number;
  dto: {
    amount: string;
    paymentType: (typeof PAYMENT_TYPES)[number];
    method?: (typeof PAYMENT_DETAILS)[number];
    bankAccountId?: string;
    paidOn: string;
    reference?: string;
    note?: string;
  };
}

/**
 * Invoices and payments out (for the accountant: every invoice with what is
 * paid and due, every payment with how it came in), and payments in (many at
 * once from a bank statement or cash book). Each imported payment goes
 * through InvoicesService.recordPayment - the same checks, history entry and
 * "paid" receipt as recording it on the invoice page.
 */
@Injectable()
export class BillingTransferService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    private readonly invoicesService: InvoicesService,
  ) {}

  paymentTemplate(): string {
    const columns = PAYMENT_COLUMNS.filter((c) => !c.exportOnly);
    return toCsv<Record<string, string>>(
      columns.map((c) => ({ header: c.header, value: (r) => r[c.key] ?? '' })),
      [TEMPLATE_EXAMPLE],
    );
  }

  private search(term: string | undefined): SQL | undefined {
    if (!term?.trim()) return undefined;
    const t = `%${term.trim()}%`;
    return or(like(invoices.number, t), like(invoices.billToName, t), like(patients.fullName, t), like(bookings.reference, t))!;
  }

  /** Invoices by status and search; from/to pick the issue date (drafts, with none, only when no dates are given). */
  async exportInvoices(filter: BillingExportDto): Promise<{ csv: string; count: number }> {
    const conditions: SQL[] = [];
    if (filter.status) conditions.push(eq(invoices.status, filter.status));
    if (filter.from) conditions.push(gte(invoices.issueDate, filter.from));
    if (filter.to) conditions.push(lte(invoices.issueDate, filter.to));
    const s = this.search(filter.search);
    if (s) conditions.push(s);

    const rows = await this.db
      .select({
        inv: invoices,
        clientName: patients.fullName,
        clientPhone: patients.phone,
        accountPhone: users.phone,
        clientEmail: users.email,
        bookingReference: bookings.reference,
      })
      .from(invoices)
      .innerJoin(patients, eq(invoices.patientId, patients.id))
      .innerJoin(users, eq(patients.userId, users.id))
      .leftJoin(bookings, eq(invoices.bookingId, bookings.id))
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(sql`${invoices.issueDate} IS NULL`, asc(invoices.issueDate), asc(invoices.number));

    const today = colomboToday();
    const data = rows.map(({ inv, clientName, clientPhone, accountPhone, clientEmail, bookingReference }) => {
      const balance = toCents(inv.total) - toCents(inv.amountPaid);
      const overdue =
        inv.status === 'ISSUED' && inv.dueDate && inv.dueDate < today && balance > 0
          ? Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${inv.dueDate}T00:00:00Z`)) / 86_400_000)
          : '';
      return {
        ...inv,
        clientName,
        clientEmail: clientEmail ?? '',
        clientPhone: clientPhone ?? accountPhone ?? '',
        bookingReference: bookingReference ?? '',
        balance: inv.status === 'VOID' ? '0.00' : fromCents(balance),
        daysOverdue: overdue,
        paidAtText: inv.paidAt ? isoToColomboLocal(inv.paidAt).replace('T', ' ') : '',
      };
    });
    return { csv: toCsv(INVOICE_COLUMNS, data), count: data.length };
  }

  /** Every payment and refund (negative) recorded, by the day it was paid; status and search apply to the invoice. */
  async exportPayments(filter: BillingExportDto): Promise<{ csv: string; count: number }> {
    const conditions: SQL[] = [];
    if (filter.status) conditions.push(eq(invoices.status, filter.status));
    if (filter.from) conditions.push(gte(invoicePayments.paidOn, filter.from));
    if (filter.to) conditions.push(lte(invoicePayments.paidOn, filter.to));
    const s = this.search(filter.search);
    if (s) conditions.push(s);

    const rows = await this.db
      .select({
        p: invoicePayments,
        invoiceNumber: invoices.number,
        clientName: patients.fullName,
        recordedBy: users.fullName,
      })
      .from(invoicePayments)
      .innerJoin(invoices, eq(invoicePayments.invoiceId, invoices.id))
      .innerJoin(patients, eq(invoices.patientId, patients.id))
      .leftJoin(bookings, eq(invoices.bookingId, bookings.id))
      .leftJoin(users, eq(invoicePayments.recordedByUserId, users.id))
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(asc(invoicePayments.paidOn), asc(invoicePayments.createdAt));

    const accounts = new Map((await this.db.select().from(bankAccounts)).map((a) => [a.id, a]));
    const data: Record<string, unknown>[] = rows.map(({ p, invoiceNumber, clientName, recordedBy }) => {
      const account = p.bankAccountId ? accounts.get(p.bankAccountId) : undefined;
      return {
        invoiceNumber: invoiceNumber ?? '',
        clientName,
        amount: p.amount,
        paidOn: p.paidOn,
        paymentType: p.paymentType,
        method: p.method ?? '',
        bankAccount: account ? bankAccountLabel(account) : '',
        reference: p.reference ?? '',
        note: p.note ?? '',
        source: p.externalId ? 'PayHere' : (recordedBy ?? ''),
        externalId: p.externalId ?? '',
        recordedAt: isoToColomboLocal(p.createdAt).replace('T', ' '),
      };
    });
    const columns: CsvColumn<Record<string, unknown>>[] = PAYMENT_COLUMNS.map((c) => ({ header: c.header, value: (r) => r[c.key] }));
    return { csv: toCsv(columns, data), count: data.length };
  }

  /**
   * Records many payments at once. A row is checked against the invoice's
   * balance after the rows above it in the same file, so two part-payments
   * of one invoice can sit in one file. A payment already recorded (same
   * invoice, amount, day and reference) is skipped, so re-importing a
   * statement never counts it twice.
   */
  async importPayments(text: string, dryRun: boolean, actor: AuthenticatedUser, notify: boolean): Promise<ImportReport> {
    const { headers, records } = readCsv(text);
    const known = new Set(PAYMENT_COLUMNS.map(keyOf));
    const report: ImportReport = {
      dryRun,
      total: records.length,
      ready: 0,
      created: 0,
      duplicates: 0,
      errors: 0,
      ignoredColumns: headers.filter((h) => h && !known.has(h)),
      missingColumns: PAYMENT_COLUMNS.filter((c) => c.required && !headers.includes(keyOf(c))).map((c) => c.header),
      rows: [],
    };
    if (report.missingColumns.length || records.length > MAX_IMPORT_ROWS) return report;

    const accounts = await this.db.select().from(bankAccounts);
    // Balance left per invoice after the rows above, and payments seen earlier in the file.
    const balances = new Map<string, number>();
    const seen = new Map<string, number>();
    const today = colomboToday();

    for (const record of records) {
      const errors: ImportIssue[] = [];
      const warnings: ImportIssue[] = [];
      const v = record.values;
      const result: ImportRowResult = { row: record.rowNumber, name: v[keyOf(col('invoiceNumber'))] || '', outcome: 'READY', errors, warnings };
      report.rows.push(result);

      const prepared = await this.prepare(v, errors, warnings, accounts, today);
      if (prepared) {
        result.name = `${prepared.invoiceNumber} · ${prepared.clientName}`;
        result.id = prepared.invoiceId;
        const key = [prepared.invoiceId, prepared.cents, prepared.dto.paidOn, (prepared.dto.reference ?? '').toLowerCase()].join('|');
        const earlier = seen.get(key);
        if (earlier !== undefined) errors.push({ code: 'duplicateFile', params: { row: earlier } });
        else seen.set(key, record.rowNumber);

        if (!errors.length && (await this.alreadyRecorded(prepared))) {
          result.outcome = 'DUPLICATE';
          errors.push({ code: 'duplicate', column: col('invoiceNumber').header, params: { match: prepared.invoiceNumber } });
        }
        if (!errors.length && prepared.paid) errors.push({ code: 'alreadyPaid', column: col('invoiceNumber').header, value: prepared.invoiceNumber });
        if (!errors.length) {
          const left = balances.get(prepared.invoiceId) ?? prepared.balanceCents;
          if (prepared.cents > left) {
            errors.push({ code: 'overBalance', column: col('amount').header, params: { balance: fromCents(left) } });
          } else {
            balances.set(prepared.invoiceId, left - prepared.cents);
            if (left - prepared.cents === 0) result.settles = true;
          }
        }
      }

      if (result.outcome === 'DUPLICATE') {
        report.duplicates++;
        continue;
      }
      if (errors.length || !prepared) {
        result.outcome = 'ERROR';
        report.errors++;
        continue;
      }
      if (dryRun) {
        report.ready++;
        continue;
      }
      try {
        await this.invoicesService.recordPayment(prepared.invoiceId, { ...prepared.dto, kind: 'PAYMENT', notify }, actor);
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

  private async prepare(
    v: Record<string, string>,
    errors: ImportIssue[],
    warnings: ImportIssue[],
    accounts: (typeof bankAccounts.$inferSelect)[],
    today: string,
  ): Promise<PreparedPayment | null> {
    const text = (key: string) => textCell(v, col(key), errors, keyOf);

    const number = text('invoiceNumber')?.toUpperCase() ?? null;
    let invoice: { id: string; status: string; total: string; amountPaid: string; clientName: string } | null = null;
    if (number) {
      const [row] = await this.db
        .select({ id: invoices.id, status: invoices.status, total: invoices.total, amountPaid: invoices.amountPaid, clientName: patients.fullName })
        .from(invoices)
        .innerJoin(patients, eq(invoices.patientId, patients.id))
        .where(eq(invoices.number, number))
        .limit(1);
      if (!row) errors.push({ code: 'notFound', column: col('invoiceNumber').header, value: number });
      else if (row.status !== 'ISSUED' && row.status !== 'PAID')
        errors.push({ code: 'notPayable', column: col('invoiceNumber').header, value: number, params: { status: row.status } });
      else invoice = row; // a PAID one is kept so a re-imported payment shows as already recorded
    }

    const amountRaw =
      text('amount')
        ?.replace(/,/g, '')
        .replace(/^(rs\.?|lkr)\s*/i, '') ?? null;
    let cents = 0;
    if (amountRaw) {
      if (!AMOUNT.test(amountRaw) || toCents(amountRaw) <= 0) errors.push({ code: 'notNumber', column: col('amount').header, value: amountRaw });
      else cents = toCents(amountRaw);
    }

    const paidRaw = text('paidOn');
    const paidOn = paidRaw ? parseDate(paidRaw) : null;
    if (paidRaw && !paidOn) errors.push({ code: 'invalid', column: col('paidOn').header, value: paidRaw });
    if (paidOn && paidOn > today) errors.push({ code: 'futureDate', column: col('paidOn').header, value: paidRaw! });

    const typeRaw = text('paymentType');
    const paymentType = typeRaw ? parseEnum(typeRaw, PAYMENT_TYPES) : null;
    if (typeRaw && !paymentType)
      errors.push({ code: 'invalid', column: col('paymentType').header, value: typeRaw, params: { allowed: PAYMENT_TYPES.join(', ') } });
    const methodRaw = text('method');
    const method = methodRaw ? parseEnum(methodRaw, PAYMENT_DETAILS) : null;
    if (methodRaw && !method) errors.push({ code: 'invalid', column: col('method').header, value: methodRaw, params: { allowed: PAYMENT_DETAILS.join(', ') } });

    // The business account a bank payment went into: by account number (digits are enough), or its full label.
    const accountRaw = text('bankAccount');
    let bankAccountId: string | undefined;
    if (accountRaw) {
      const want = digits(accountRaw);
      const matches = accounts.filter(
        (a) => (want.length >= 4 && digits(a.accountNumber) === want) || bankAccountLabel(a).toLowerCase() === accountRaw.toLowerCase(),
      );
      if (matches.length === 1) bankAccountId = matches[0].id;
      else errors.push({ code: 'notFound', column: col('bankAccount').header, value: accountRaw });
    }

    const reference = text('reference') ?? undefined;
    const note = text('note') ?? undefined;
    if (errors.length || !invoice || !cents || !paidOn || !paymentType) return null;

    if (paymentType === 'BANK' && !bankAccountId && accounts.some((a) => a.active)) warnings.push({ code: 'noAccount', column: col('bankAccount').header });
    return {
      invoiceId: invoice.id,
      balanceCents: toCents(invoice.total) - toCents(invoice.amountPaid),
      paid: invoice.status === 'PAID',
      invoiceNumber: number!,
      clientName: invoice.clientName,
      cents,
      dto: { amount: fromCents(cents), paymentType, method: method ?? undefined, bankAccountId, paidOn, reference, note },
    };
  }

  /** The same payment already on the invoice: amount, day and (when given) reference. */
  private async alreadyRecorded(p: PreparedPayment): Promise<boolean> {
    const [row] = await this.db
      .select({ id: invoicePayments.id })
      .from(invoicePayments)
      .where(
        and(
          eq(invoicePayments.invoiceId, p.invoiceId),
          eq(invoicePayments.amount, p.dto.amount),
          eq(invoicePayments.paidOn, p.dto.paidOn),
          p.dto.reference ? eq(invoicePayments.reference, p.dto.reference) : isNull(invoicePayments.externalId),
        ),
      )
      .limit(1);
    return Boolean(row);
  }
}
