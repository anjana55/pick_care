import type { BookingStatus, ScheduleType, ShiftStatus } from './bookings';

/**
 * The staff schedule board: every booking's shifts over one stretch of days,
 * side by side, so the office can see everything going on at once.
 *
 * Days are Colombo dates ('YYYY-MM-DD'); `to` is the last day shown (inclusive).
 */
export const SCHEDULE_MAX_DAYS = 31;
/** Most shifts one board returns; past this the response says it was cut short. */
export const SCHEDULE_MAX_SHIFTS = 3000;

export interface ScheduleBooking {
  id: string;
  reference: string;
  status: BookingStatus;
  scheduleType: ScheduleType;
  client: { id: string; fullName: string; recipientName: string | null; area: string | null };
  /** The booked caregiver; a shift may be covered by someone else. */
  caregiver: { id: string; fullName: string };
  /** Visits paused for an unpaid advance invoice. */
  paused: boolean;
}

export interface ScheduleShift {
  id: string;
  bookingId: string;
  startsAt: string;
  endsAt: string;
  status: ShiftStatus;
  caregiver: { id: string; fullName: string };
  isCover: boolean;
  /** The caregiver said they can't make it and nobody has taken it yet. */
  cantMake: boolean;
}

export interface BookingSchedule {
  from: string;
  to: string;
  truncated: boolean;
  bookings: ScheduleBooking[];
  shifts: ScheduleShift[];
}

export interface PackedItem<T> {
  item: T;
  lane: number;
}

/**
 * Puts overlapping time ranges on separate lanes (first lane that is free), so
 * no two bars in one row of the board sit on top of each other.
 */
export function packLanes<T extends { startsAt: string; endsAt: string }>(items: readonly T[]): { packed: PackedItem<T>[]; lanes: number } {
  const sorted = [...items].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt) || Date.parse(a.endsAt) - Date.parse(b.endsAt));
  const laneEnds: number[] = [];
  const packed = sorted.map((item) => {
    const start = Date.parse(item.startsAt);
    let lane = laneEnds.findIndex((end) => end <= start);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(0);
    }
    laneEnds[lane] = Date.parse(item.endsAt);
    return { item, lane };
  });
  return { packed, lanes: Math.max(1, laneEnds.length) };
}
