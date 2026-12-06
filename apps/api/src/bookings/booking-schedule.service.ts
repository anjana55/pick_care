import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, gt, inArray, lt, ne } from 'drizzle-orm';
import { alias } from 'drizzle-orm/mysql-core';
import {
  SCHEDULE_MAX_DAYS,
  SCHEDULE_MAX_SHIFTS,
  addDays,
  colomboToUtc,
  colomboToday,
  isValidDate,
  type BookingSchedule,
  type ScheduleBooking,
} from '@care-platform/shared';
import { DRIZZLE, type Database } from '../database/database.module';
import { bookings, bookingShifts, caregivers, cities, districts, patients } from '../database/schema';

/** 'from' + a number of days -> the first and last Colombo day shown. Defaults: today, 7 days. */
export function resolveScheduleRange(from: string | undefined, days: number | undefined, now = new Date()): { from: string; to: string } {
  const start = from ?? colomboToday(now);
  if (!isValidDate(start)) throw new BadRequestException('from must be a date (YYYY-MM-DD)');
  const n = days ?? 7;
  if (!Number.isInteger(n) || n < 1 || n > SCHEDULE_MAX_DAYS) throw new BadRequestException(`days must be 1 to ${SCHEDULE_MAX_DAYS}`);
  return { from: start, to: addDays(start, n - 1) };
}

/**
 * The staff schedule board: every live booking's shifts in a stretch of days.
 * Drafts are included (staff are shaping them and they hold the plan); shifts
 * and bookings that were cancelled are not.
 */
@Injectable()
export class BookingScheduleService {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  async board(fromDate?: string, days?: number, now = new Date()): Promise<BookingSchedule> {
    const { from, to } = resolveScheduleRange(fromDate, days, now);
    const windowStart = colomboToUtc(from, '00:00');
    const windowEnd = colomboToUtc(addDays(to, 1), '00:00');
    const booked = alias(caregivers, 'booked_caregiver');

    const rows = await this.db
      .select({
        shiftId: bookingShifts.id,
        startsAt: bookingShifts.startsAt,
        endsAt: bookingShifts.endsAt,
        shiftStatus: bookingShifts.status,
        cantMakeAt: bookingShifts.cantMakeAt,
        caregiverId: caregivers.id,
        caregiverName: caregivers.fullName,
        bookingId: bookings.id,
        reference: bookings.reference,
        bookingStatus: bookings.status,
        scheduleType: bookings.scheduleType,
        paused: bookings.paymentHoldInvoiceId,
        bookedCaregiverId: bookings.caregiverId,
        bookedCaregiverName: booked.fullName,
        patientId: patients.id,
        patientName: patients.fullName,
        recipientName: patients.recipientName,
        city: cities.nameEn,
        district: districts.nameEn,
      })
      .from(bookingShifts)
      .innerJoin(bookings, eq(bookingShifts.bookingId, bookings.id))
      .innerJoin(patients, eq(bookings.patientId, patients.id))
      .innerJoin(caregivers, eq(bookingShifts.caregiverId, caregivers.id))
      .innerJoin(booked, eq(bookings.caregiverId, booked.id))
      .leftJoin(cities, eq(patients.cityId, cities.id))
      .leftJoin(districts, eq(patients.districtId, districts.id))
      .where(
        and(
          inArray(bookingShifts.status, ['DRAFT', 'SCHEDULED', 'COMPLETED', 'MISSED']),
          ne(bookings.status, 'CANCELLED'),
          lt(bookingShifts.startsAt, windowEnd),
          gt(bookingShifts.endsAt, windowStart),
        ),
      )
      .orderBy(asc(bookingShifts.startsAt), asc(bookings.reference))
      // One more than shown, to know whether the stretch had more.
      .limit(SCHEDULE_MAX_SHIFTS + 1);

    const truncated = rows.length > SCHEDULE_MAX_SHIFTS;
    if (truncated) rows.length = SCHEDULE_MAX_SHIFTS;

    const byBooking = new Map<string, ScheduleBooking>();
    for (const r of rows) {
      if (byBooking.has(r.bookingId)) continue;
      byBooking.set(r.bookingId, {
        id: r.bookingId,
        reference: r.reference,
        status: r.bookingStatus,
        scheduleType: r.scheduleType,
        client: {
          id: r.patientId,
          fullName: r.patientName,
          recipientName: r.recipientName,
          area: [r.city, r.district].filter(Boolean).join(', ') || null,
        },
        caregiver: { id: r.bookedCaregiverId, fullName: r.bookedCaregiverName },
        paused: Boolean(r.paused),
      });
    }

    return {
      from,
      to,
      truncated,
      bookings: [...byBooking.values()].sort((a, b) => a.client.fullName.localeCompare(b.client.fullName) || a.reference.localeCompare(b.reference)),
      shifts: rows.map((r) => ({
        id: r.shiftId,
        bookingId: r.bookingId,
        startsAt: new Date(r.startsAt).toISOString(),
        endsAt: new Date(r.endsAt).toISOString(),
        status: r.shiftStatus,
        caregiver: { id: r.caregiverId, fullName: r.caregiverName },
        isCover: r.caregiverId !== r.bookedCaregiverId,
        cantMake: Boolean(r.cantMakeAt),
      })),
    };
  }
}
