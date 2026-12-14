import { HttpException, Inject, Injectable } from '@nestjs/common';
import { and, asc, count, eq, gte, inArray, lte, ne, or, sql, type SQL, like } from 'drizzle-orm';
import { BILLING_TIMINGS, isoToColomboLocal, toColombo } from '@care-platform/shared';
import { DRIZZLE, type Database } from '../database/database.module';
import {
  bookingShifts,
  bookings,
  careRequestLanguageEnum,
  careRequests,
  caregivers,
  patients,
  rateTypeEnum,
  scheduleTypeEnum,
  users,
} from '../database/schema';
import { normalizePhone, phoneVariants } from '../common/utils/phone.util';
import type { AuthenticatedUser } from '../common/decorators/current-user.decorator';
import { BookingsService } from '../bookings/bookings.service';
import type { CreateBookingDto } from '../bookings/dto/booking.dto';
import { WhatsappSettingsService } from '../whatsapp/whatsapp-settings.service';
import { headerKey, parseDate, parseEnum, readCsv, sameText, toCsv, type CsvColumn } from './csv.util';
import { MAX_IMPORT_ROWS, textCell, type ColumnSpec, type ImportIssue, type ImportReport, type ImportRowResult } from './import-types';
import type { BookingExportDto } from './dto/transfer.dto';

/**
 * The bookings spreadsheet: one row per booking - who, the repeating pattern
 * its shifts come from, the rates and billing. Same columns out and in;
 * export-only columns (reference, status, shift counts...) are ignored on import.
 *
 * The client is found by email or phone, the caregiver by registration
 * number, so a file can be filled in from the clients and caregivers exports.
 */
export const BOOKING_COLUMNS: ColumnSpec[] = [
  { key: 'reference', header: 'Reference', exportOnly: true },
  { key: 'status', header: 'Status', exportOnly: true },
  { key: 'clientName', header: 'Client name', max: 255 },
  { key: 'clientEmail', header: 'Client email', max: 255 },
  { key: 'clientPhone', header: 'Client phone', max: 20 },
  { key: 'recipientName', header: 'Care recipient', exportOnly: true },
  { key: 'caregiverRegistrationNumber', header: 'Caregiver registration number', required: true, max: 40 },
  { key: 'caregiverName', header: 'Caregiver name', exportOnly: true },
  { key: 'requestReference', header: 'Request reference', max: 16 },
  { key: 'scheduleType', header: 'Schedule type', required: true },
  { key: 'days', header: 'Days', required: true },
  { key: 'shiftStartTime', header: 'Shift start', required: true },
  { key: 'shiftEndTime', header: 'Shift end', required: true },
  { key: 'startDate', header: 'Start date', required: true },
  { key: 'endDate', header: 'End date', required: true },
  { key: 'rateType', header: 'Client rate type' },
  { key: 'rateAmount', header: 'Client rate' },
  { key: 'payRateType', header: 'Caregiver pay type' },
  { key: 'payRateAmount', header: 'Caregiver pay' },
  { key: 'billingTiming', header: 'Billing' },
  { key: 'language', header: 'Language' },
  { key: 'notes', header: 'Notes', max: 2000 },
  { key: 'shiftCount', header: 'Shifts', exportOnly: true },
  { key: 'shiftsDone', header: 'Shifts completed', exportOnly: true },
  { key: 'nextShift', header: 'Next shift', exportOnly: true },
  { key: 'createdAt', header: 'Created', exportOnly: true },
];

/** One row per shift: what payroll, billing checks and rosters need. */
const SHIFT_COLUMNS: CsvColumn<Record<string, unknown>>[] = [
  { header: 'Booking reference', value: (r) => r.reference },
  { header: 'Booking status', value: (r) => r.bookingStatus },
  { header: 'Client name', value: (r) => r.clientName },
  { header: 'Care recipient', value: (r) => r.recipientName },
  { header: 'Caregiver registration number', value: (r) => r.registrationNumber },
  { header: 'Caregiver name', value: (r) => r.caregiverName },
  { header: 'Date', value: (r) => r.date },
  { header: 'Start', value: (r) => r.start },
  { header: 'End', value: (r) => r.end },
  { header: 'Hours', value: (r) => r.hours },
  { header: 'Shift status', value: (r) => r.status },
  { header: 'Client rate type', value: (r) => r.rateType },
  { header: 'Client rate', value: (r) => r.rateAmount },
  { header: 'Caregiver pay type', value: (r) => r.payRateType },
  { header: 'Caregiver pay', value: (r) => r.payRateAmount },
  { header: 'Note', value: (r) => r.note },
];

const col = (key: string) => BOOKING_COLUMNS.find((c) => c.key === key)!;
const keyOf = (c: ColumnSpec) => headerKey(c.header);
const MONEY = /^\d{1,8}(\.\d{1,2})?$/;
const TIME = /^([01]?\d|2[0-3])[:.]([0-5]\d)$/;
const WEEKDAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const TEMPLATE_EXAMPLE: Record<string, string> = {
  clientName: 'Example Silva',
  clientEmail: 'example.silva@example.com',
  clientPhone: '0771234567',
  caregiverRegistrationNumber: 'CG-2026-0001',
  scheduleType: 'DAY',
  days: 'Mon, Tue, Wed, Thu, Fri',
  shiftStartTime: '08:00',
  shiftEndTime: '17:00',
  startDate: '2027-01-04',
  endDate: '2027-01-31',
  rateType: 'DAILY',
  rateAmount: '3500',
  payRateType: 'DAILY',
  payRateAmount: '2500',
  billingTiming: 'AFTER',
  language: 'en',
  notes: 'Imported from the old roster',
};

/**
 * "Mon, Wed, Fri", "1,3,5", "Mon-Fri", "Every day" / "Daily" / "Weekdays" /
 * "Weekends" as ISO weekdays (1 = Monday). Null when any part can't be read.
 */
export function parseDays(value: string): number[] | null {
  const v = value.trim().toUpperCase();
  if (/^(EVERY ?DAY|DAILY|ALL|7 DAYS)$/.test(v)) return [1, 2, 3, 4, 5, 6, 7];
  if (/^WEEKDAYS?$/.test(v)) return [1, 2, 3, 4, 5];
  if (/^WEEKENDS?$/.test(v)) return [6, 7];
  const out = new Set<number>();
  const day = (s: string): number | null => {
    const t = s.trim();
    if (/^[1-7]$/.test(t)) return Number(t);
    const i = WEEKDAYS.findIndex((w) => t.startsWith(w));
    return i >= 0 ? i + 1 : null;
  };
  for (const part of v.split(/[;,/|\s]+/).filter(Boolean)) {
    const range = /^([A-Z0-9]+)-([A-Z0-9]+)$/.exec(part);
    if (range) {
      const [a, b] = [day(range[1]), day(range[2])];
      if (!a || !b) return null;
      for (let d = a; ; d = (d % 7) + 1) {
        out.add(d);
        if (d === b) break;
      }
      continue;
    }
    const d = day(part);
    if (!d) return null;
    out.add(d);
  }
  return out.size ? [...out].sort((a, b) => a - b) : null;
}

/** "8:00", "08.00" -> "08:00". */
export function parseTime(value: string): string | null {
  const m = TIME.exec(value.trim());
  return m ? `${m[1].padStart(2, '0')}:${m[2]}` : null;
}

interface PreparedBooking {
  dto: CreateBookingDto;
  label: string;
}

@Injectable()
export class BookingTransferService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    private readonly bookingsService: BookingsService,
    private readonly whatsappSettings: WhatsappSettingsService,
  ) {}

  template(): string {
    const columns = BOOKING_COLUMNS.filter((c) => !c.exportOnly);
    return toCsv<Record<string, string>>(
      columns.map((c) => ({ header: c.header, value: (r) => r[c.key] ?? '' })),
      [TEMPLATE_EXAMPLE],
    );
  }

  private conditions(filter: BookingExportDto): SQL[] {
    const out: SQL[] = [];
    if (filter.status) out.push(eq(bookings.status, filter.status));
    // Bookings running at any point in [from, to].
    if (filter.from) out.push(gte(bookings.endDate, filter.from));
    if (filter.to) out.push(lte(bookings.startDate, filter.to));
    if (filter.search?.trim()) {
      const term = `%${filter.search.trim()}%`;
      out.push(
        or(
          like(bookings.reference, term),
          like(patients.fullName, term),
          like(patients.recipientName, term),
          like(caregivers.fullName, term),
          like(caregivers.registrationNumber, term),
        )!,
      );
    }
    return out;
  }

  async export(filter: BookingExportDto): Promise<{ csv: string; count: number }> {
    const where = and(...this.conditions(filter));
    const rows = await this.db
      .select({
        b: bookings,
        clientName: patients.fullName,
        recipientName: patients.recipientName,
        clientPhone: patients.phone,
        accountPhone: users.phone,
        clientEmail: users.email,
        caregiverName: caregivers.fullName,
        caregiverRegistrationNumber: caregivers.registrationNumber,
        requestReference: careRequests.reference,
      })
      .from(bookings)
      .innerJoin(patients, eq(bookings.patientId, patients.id))
      .innerJoin(users, eq(patients.userId, users.id))
      .innerJoin(caregivers, eq(bookings.caregiverId, caregivers.id))
      .leftJoin(careRequests, eq(bookings.careRequestId, careRequests.id))
      .where(where)
      .orderBy(asc(bookings.startDate), asc(bookings.reference));

    const ids = rows.map((r) => r.b.id);
    const counts = new Map<string, { total: number; done: number; next: Date | null }>();
    for (let i = 0; i < ids.length; i += 500) {
      const chunk = ids.slice(i, i + 500);
      const agg = await this.db
        .select({
          bookingId: bookingShifts.bookingId,
          total: count(),
          done: sql<number>`SUM(CASE WHEN ${bookingShifts.status} = 'COMPLETED' THEN 1 ELSE 0 END)`,
          next: sql<Date | null>`MIN(CASE WHEN ${bookingShifts.status} IN ('DRAFT','SCHEDULED') AND ${bookingShifts.startsAt} > NOW() THEN ${bookingShifts.startsAt} END)`,
        })
        .from(bookingShifts)
        .where(and(inArray(bookingShifts.bookingId, chunk), ne(bookingShifts.status, 'CANCELLED')))
        .groupBy(bookingShifts.bookingId);
      for (const a of agg) counts.set(a.bookingId, { total: Number(a.total), done: Number(a.done ?? 0), next: a.next ? new Date(a.next) : null });
    }

    const data: Record<string, unknown>[] = rows.map((r) => {
      const c = counts.get(r.b.id);
      return {
        ...r.b,
        clientName: r.clientName,
        recipientName: r.recipientName ?? '',
        clientEmail: r.clientEmail ?? '',
        clientPhone: r.clientPhone ?? r.accountPhone ?? '',
        caregiverName: r.caregiverName,
        caregiverRegistrationNumber: r.caregiverRegistrationNumber ?? '',
        requestReference: r.requestReference ?? '',
        days: (r.b.daysOfWeek ?? '')
          .split(',')
          .filter(Boolean)
          .map((d) => DAY_NAMES[Number(d) - 1])
          .join(', '),
        shiftCount: c?.total ?? 0,
        shiftsDone: c?.done ?? 0,
        nextShift: c?.next ? isoToColomboLocal(c.next).replace('T', ' ') : '',
        createdAt: r.b.createdAt ? isoToColomboLocal(r.b.createdAt).replace('T', ' ') : '',
      };
    });
    const columns: CsvColumn<Record<string, unknown>>[] = BOOKING_COLUMNS.map((c) => ({ header: c.header, value: (r) => r[c.key] }));
    return { csv: toCsv(columns, data), count: data.length };
  }

  /** Every shift of the bookings the filter selects (shifts on days in [from, to] when given), in Colombo time. */
  async exportShifts(filter: BookingExportDto): Promise<{ csv: string; count: number }> {
    const conditions = this.conditions({ ...filter, from: undefined, to: undefined });
    const shiftConditions: SQL[] = [];
    if (filter.from) shiftConditions.push(gte(bookingShifts.startsAt, new Date(`${filter.from}T00:00:00+05:30`)));
    if (filter.to) shiftConditions.push(lte(bookingShifts.startsAt, new Date(`${filter.to}T23:59:59+05:30`)));
    const rows = await this.db
      .select({
        reference: bookings.reference,
        bookingStatus: bookings.status,
        clientName: patients.fullName,
        recipientName: patients.recipientName,
        registrationNumber: caregivers.registrationNumber,
        caregiverName: caregivers.fullName,
        startsAt: bookingShifts.startsAt,
        endsAt: bookingShifts.endsAt,
        status: bookingShifts.status,
        shiftRateType: bookingShifts.rateType,
        shiftRateAmount: bookingShifts.rateAmount,
        shiftPayRateType: bookingShifts.payRateType,
        shiftPayRateAmount: bookingShifts.payRateAmount,
        rateType: bookings.rateType,
        rateAmount: bookings.rateAmount,
        payRateType: bookings.payRateType,
        payRateAmount: bookings.payRateAmount,
        note: bookingShifts.note,
      })
      .from(bookingShifts)
      .innerJoin(bookings, eq(bookingShifts.bookingId, bookings.id))
      .innerJoin(patients, eq(bookings.patientId, patients.id))
      // The caregiver who works the shift - a cover, when someone covered it.
      .innerJoin(caregivers, eq(bookingShifts.caregiverId, caregivers.id))
      .where(and(...conditions, ...shiftConditions))
      .orderBy(asc(bookingShifts.startsAt), asc(bookings.reference));

    const data = rows.map((r) => {
      const start = toColombo(r.startsAt);
      const end = toColombo(r.endsAt);
      return {
        ...r,
        recipientName: r.recipientName ?? '',
        registrationNumber: r.registrationNumber ?? '',
        date: start.date,
        start: start.time,
        end: end.date === start.date ? end.time : `${end.date} ${end.time}`,
        hours: ((new Date(r.endsAt).getTime() - new Date(r.startsAt).getTime()) / 3_600_000).toFixed(2),
        // A shift's own rate (an override) when it has one, else the booking's.
        rateType: r.shiftRateType ?? r.rateType ?? '',
        rateAmount: r.shiftRateType ? (r.shiftRateAmount ?? '') : (r.rateAmount ?? ''),
        payRateType: r.shiftPayRateType ?? r.payRateType ?? '',
        payRateAmount: r.shiftPayRateType ? (r.shiftPayRateAmount ?? '') : (r.payRateAmount ?? ''),
        note: r.note ?? '',
      };
    });
    return { csv: toCsv(SHIFT_COLUMNS, data), count: data.length };
  }

  /**
   * Each row becomes a DRAFT booking with its draft shifts, through the same
   * rules as the booking form (BookingsService.create): nobody is notified,
   * nothing is billed, and staff confirm each booking when they have checked
   * it. A row for a booking that already exists (same client, caregiver,
   * first day and start time, not cancelled) is skipped.
   */
  async import(text: string, dryRun: boolean, actor: AuthenticatedUser): Promise<ImportReport> {
    const { headers, records } = readCsv(text);
    const known = new Set(BOOKING_COLUMNS.map(keyOf));
    const report: ImportReport = {
      dryRun,
      total: records.length,
      ready: 0,
      created: 0,
      duplicates: 0,
      errors: 0,
      ignoredColumns: headers.filter((h) => h && !known.has(h)),
      missingColumns: BOOKING_COLUMNS.filter((c) => c.required && !headers.includes(keyOf(c))).map((c) => c.header),
      rows: [],
    };
    // A client column of either kind is needed too.
    if (!headers.includes(keyOf(col('clientEmail'))) && !headers.includes(keyOf(col('clientPhone')))) {
      report.missingColumns.push(`${col('clientEmail').header} / ${col('clientPhone').header}`);
    }
    if (report.missingColumns.length || records.length > MAX_IMPORT_ROWS) return report;

    const cc = await this.whatsappSettings.getDefaultCountryCode();
    const seen = new Map<string, number>();

    for (const record of records) {
      const errors: ImportIssue[] = [];
      const warnings: ImportIssue[] = [];
      const v = record.values;
      const result: ImportRowResult = {
        row: record.rowNumber,
        name: [v[keyOf(col('clientName'))] || v[keyOf(col('clientEmail'))] || v[keyOf(col('clientPhone'))], v[keyOf(col('caregiverRegistrationNumber'))]]
          .filter(Boolean)
          .join(' · '),
        outcome: 'READY',
        errors,
        warnings,
      };
      report.rows.push(result);

      const prepared = await this.prepare(v, errors, warnings, cc);
      if (prepared) {
        result.name = prepared.label;
        const key = [prepared.dto.patientId, prepared.dto.caregiverId, prepared.dto.startDate, prepared.dto.shiftStartTime].join('|');
        const earlier = seen.get(key);
        if (earlier !== undefined) errors.push({ code: 'duplicateFile', params: { row: earlier } });
        else seen.set(key, record.rowNumber);

        if (!errors.length) {
          const existing = await this.findExisting(prepared.dto);
          if (existing) {
            result.outcome = 'DUPLICATE';
            errors.push({ code: 'duplicate', column: col('startDate').header, params: { match: existing } });
          }
        }
        // The booking form's own checks: the pattern makes shifts, at most a year...
        if (!errors.length) {
          try {
            result.shifts = this.bookingsService.validatePattern(prepared.dto).length;
          } catch (err) {
            errors.push({ code: 'rule', params: { message: err instanceof HttpException ? err.message : 'Invalid schedule' } });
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
        const created = await this.bookingsService.create(prepared.dto, actor);
        Object.assign(result, { outcome: 'CREATED', id: created.id, reference: created.reference });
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

  private async prepare(v: Record<string, string>, errors: ImportIssue[], warnings: ImportIssue[], cc: string): Promise<PreparedBooking | null> {
    const text = (key: string) => textCell(v, col(key), errors, keyOf);
    const enumCell = <T extends string>(key: string, allowed: readonly T[]): T | null => {
      const raw = text(key);
      if (!raw) return null;
      const parsed = parseEnum(raw, allowed);
      if (!parsed) errors.push({ code: 'invalid', column: col(key).header, value: raw, params: { allowed: allowed.join(', ') } });
      return parsed;
    };
    const timeCell = (key: string) => {
      const raw = text(key);
      if (!raw) return null;
      const t = parseTime(raw);
      if (!t) errors.push({ code: 'invalid', column: col(key).header, value: raw });
      return t;
    };
    const dateCell = (key: string) => {
      const raw = text(key);
      if (!raw) return null;
      const d = parseDate(raw);
      if (!d) errors.push({ code: 'invalid', column: col(key).header, value: raw });
      return d;
    };
    const moneyCell = (key: string, typeKey: string, type: string | null) => {
      const raw = text(key)?.replace(/,/g, '');
      if (!raw) {
        if (type) errors.push({ code: 'required', column: col(key).header });
        return undefined;
      }
      if (!MONEY.test(raw)) {
        errors.push({ code: 'notNumber', column: col(key).header, value: raw });
        return undefined;
      }
      if (!type) errors.push({ code: 'required', column: col(typeKey).header });
      return raw;
    };

    // Who.
    const patient = await this.findClient(v, errors, warnings, cc);
    const caregiver = await this.findCaregiver(text('caregiverRegistrationNumber'), errors);
    const requestRef = text('requestReference');
    let careRequestId: string | undefined;
    if (requestRef) {
      const [req] = await this.db
        .select({ id: careRequests.id, patientId: careRequests.patientId })
        .from(careRequests)
        .where(eq(careRequests.reference, requestRef.toUpperCase()))
        .limit(1);
      if (!req) warnings.push({ code: 'notFound', column: col('requestReference').header, value: requestRef });
      else if (patient && req.patientId !== patient.id) errors.push({ code: 'invalid', column: col('requestReference').header, value: requestRef });
      else careRequestId = req.id;
    }

    // When.
    const scheduleType = enumCell('scheduleType', scheduleTypeEnum);
    const daysRaw = text('days');
    const daysOfWeek = daysRaw ? parseDays(daysRaw) : null;
    if (daysRaw && !daysOfWeek) errors.push({ code: 'invalid', column: col('days').header, value: daysRaw });
    const shiftStartTime = timeCell('shiftStartTime');
    const shiftEndTime = timeCell('shiftEndTime');
    const startDate = dateCell('startDate');
    const endDate = dateCell('endDate');

    // Money and the rest.
    const rateType = enumCell('rateType', rateTypeEnum);
    const rateAmount = moneyCell('rateAmount', 'rateType', rateType);
    const payRateType = enumCell('payRateType', rateTypeEnum);
    const payRateAmount = moneyCell('payRateAmount', 'payRateType', payRateType);
    const billingTiming = enumCell('billingTiming', BILLING_TIMINGS);
    const language = enumCell('language', careRequestLanguageEnum.map((l) => l.toUpperCase()) as string[]);
    const notes = text('notes');

    if (errors.length || !patient || !caregiver || !scheduleType || !daysOfWeek || !shiftStartTime || !shiftEndTime || !startDate || !endDate) return null;
    return {
      label: `${patient.name} · ${caregiver.name}`,
      dto: {
        careRequestId,
        patientId: patient.id,
        caregiverId: caregiver.id,
        scheduleType,
        daysOfWeek,
        shiftStartTime,
        shiftEndTime,
        startDate,
        endDate,
        rateType: rateType ?? undefined,
        rateAmount,
        payRateType: payRateType ?? undefined,
        payRateAmount,
        billingTiming: billingTiming ?? undefined,
        language: language ? (language.toLowerCase() as CreateBookingDto['language']) : undefined,
        notes: notes ?? undefined,
      },
    };
  }

  /**
   * The client, by email (their login) or phone (their contact number or
   * login). When both are given they must be the same client; a name that
   * doesn't match is only a warning.
   */
  private async findClient(v: Record<string, string>, errors: ImportIssue[], warnings: ImportIssue[], cc: string) {
    const email = (v[keyOf(col('clientEmail'))] ?? '').toLowerCase();
    let phone = v[keyOf(col('clientPhone'))] ?? '';
    const name = v[keyOf(col('clientName'))] ?? '';
    if (!email && !phone) {
      errors.push({ code: 'needsClient' });
      return null;
    }
    const found = new Map<string, { id: string; name: string }>();
    const columns: string[] = [];
    if (email) {
      const rows = await this.db
        .select({ id: patients.id, name: patients.fullName })
        .from(patients)
        .innerJoin(users, eq(patients.userId, users.id))
        .where(eq(users.email, email))
        .limit(2);
      if (!rows.length) errors.push({ code: 'notFound', column: col('clientEmail').header, value: email });
      rows.forEach((r) => found.set(r.id, r));
      columns.push(col('clientEmail').header);
    }
    if (phone) {
      if (/^7\d{8}$/.test(phone)) {
        phone = `0${phone}`;
        warnings.push({ code: 'fixedPhone', column: col('clientPhone').header, value: phone });
      }
      const e164 = normalizePhone(phone, cc);
      if (!e164) {
        errors.push({ code: 'invalid', column: col('clientPhone').header, value: phone });
      } else {
        const variants = phoneVariants(e164, cc);
        const rows = await this.db
          .select({ id: patients.id, name: patients.fullName })
          .from(patients)
          .innerJoin(users, eq(patients.userId, users.id))
          .where(or(inArray(patients.phone, variants), inArray(users.phone, variants)))
          .limit(3);
        if (!rows.length) errors.push({ code: 'notFound', column: col('clientPhone').header, value: phone });
        if (email && rows.length && found.size && !rows.some((r) => found.has(r.id))) {
          errors.push({ code: 'clientMismatch' });
          return null;
        }
        if (!email) rows.forEach((r) => found.set(r.id, r));
        columns.push(col('clientPhone').header);
      }
    }
    if (errors.some((e) => e.code === 'notFound' || e.code === 'invalid')) return null;
    if (found.size > 1) {
      errors.push({ code: 'ambiguous', column: columns.join(' / '), params: { names: [...found.values()].map((f) => f.name).join(', ') } });
      return null;
    }
    const client = [...found.values()][0] ?? null;
    if (client && name && !sameText(client.name, name))
      warnings.push({ code: 'nameDiffers', column: col('clientName').header, value: name, params: { match: client.name } });
    return client;
  }

  private async findCaregiver(registrationNumber: string | null, errors: ImportIssue[]) {
    if (!registrationNumber) return null;
    const [row] = await this.db
      .select({ id: caregivers.id, name: caregivers.fullName, deletedAt: caregivers.deletedAt })
      .from(caregivers)
      .where(eq(caregivers.registrationNumber, registrationNumber.trim().toUpperCase()))
      .limit(1);
    if (!row || row.deletedAt) {
      errors.push({ code: 'notFound', column: col('caregiverRegistrationNumber').header, value: registrationNumber });
      return null;
    }
    return { id: row.id, name: row.name };
  }

  /** The same booking already on the platform: same client and caregiver, first day and start time, not cancelled. */
  private async findExisting(dto: CreateBookingDto): Promise<string | null> {
    const [row] = await this.db
      .select({ reference: bookings.reference })
      .from(bookings)
      .where(
        and(
          eq(bookings.patientId, dto.patientId!),
          eq(bookings.caregiverId, dto.caregiverId!),
          eq(bookings.startDate, dto.startDate),
          eq(bookings.shiftStartTime, dto.shiftStartTime),
          ne(bookings.status, 'CANCELLED'),
        ),
      )
      .limit(1);
    return row?.reference ?? null;
  }
}
