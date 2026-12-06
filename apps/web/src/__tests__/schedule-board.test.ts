import type { BookingSchedule } from '@care-platform/shared';
import { alignStart, boardWindow, buildRows, spanDays, stepStart, summarize } from '@/lib/schedule-board';

describe('schedule board ranges', () => {
  it('opens a week or fortnight on its Monday, a month on the 1st', () => {
    // 2026-12-06 is a Sunday.
    expect(alignStart('day', '2026-12-06')).toBe('2026-12-06');
    expect(alignStart('week', '2026-12-06')).toBe('2026-11-30');
    expect(alignStart('fortnight', '2026-12-09')).toBe('2026-12-07');
    expect(alignStart('month', '2026-12-06')).toBe('2026-12-01');
  });

  it('spans and steps each view', () => {
    expect(spanDays('week', '2026-11-30')).toBe(7);
    expect(spanDays('month', '2027-02-01')).toBe(28);
    expect(stepStart('month', '2026-12-01', 1)).toBe('2027-01-01');
    expect(stepStart('month', '2027-01-01', -1)).toBe('2026-12-01');
    expect(stepStart('fortnight', '2026-12-07', -1)).toBe('2026-11-23');
  });

  it('places Colombo times across the window', () => {
    const w = boardWindow('2026-12-07', 1);
    // 06:00 Colombo = 00:30 UTC: a quarter of the day.
    expect(w.pct('2026-12-07T00:30:00.000Z')).toBeCloseTo(25);
    expect(w.pct('2026-12-01T00:00:00.000Z')).toBe(0);
  });
});

const data: BookingSchedule = {
  from: '2026-12-07',
  to: '2026-12-13',
  truncated: false,
  bookings: [
    {
      id: 'b1',
      reference: 'BK-AAAAAA',
      status: 'CONFIRMED',
      scheduleType: 'DAY',
      client: { id: 'p1', fullName: 'Nimal Perera', recipientName: null, area: 'Kandy' },
      caregiver: { id: 'c1', fullName: 'Kumari' },
      paused: false,
    },
    {
      id: 'b2',
      reference: 'BK-BBBBBB',
      status: 'DRAFT',
      scheduleType: 'NIGHT',
      client: { id: 'p2', fullName: 'Anula Silva', recipientName: null, area: null },
      caregiver: { id: 'c1', fullName: 'Kumari' },
      paused: false,
    },
  ],
  shifts: [
    {
      id: 's1',
      bookingId: 'b1',
      startsAt: '2026-12-07T02:30:00.000Z',
      endsAt: '2026-12-07T10:30:00.000Z',
      status: 'SCHEDULED',
      caregiver: { id: 'c1', fullName: 'Kumari' },
      isCover: false,
      cantMake: true,
    },
    {
      id: 's2',
      bookingId: 'b2',
      startsAt: '2026-12-07T08:30:00.000Z',
      endsAt: '2026-12-07T14:30:00.000Z',
      status: 'DRAFT',
      caregiver: { id: 'c1', fullName: 'Kumari' },
      isCover: false,
      cantMake: false,
    },
  ],
};

describe('schedule board rows', () => {
  it('one row per booking, sorted by client', () => {
    const rows = buildRows(data, 'booking', { drafts: true, search: '' });
    expect(rows.map((r) => r.title)).toEqual(['Anula Silva', 'Nimal Perera']);
  });

  it('puts a double-booked caregiver on two lanes', () => {
    const [row] = buildRows(data, 'caregiver', { drafts: true, search: '' });
    expect(row.lanes).toBe(2);
    expect(row.hours).toBe(14);
  });

  it('hides drafts and filters by search', () => {
    expect(buildRows(data, 'booking', { drafts: false, search: '' })).toHaveLength(1);
    expect(buildRows(data, 'client', { drafts: true, search: 'kandy' }).map((r) => r.title)).toEqual(['Nimal Perera']);
  });

  it('counts what needs attention', () => {
    const totals = summarize(buildRows(data, 'booking', { drafts: true, search: '' }));
    expect(totals).toMatchObject({ bookings: 2, caregivers: 1, shifts: 2, cantMake: 1, drafts: 1 });
  });
});
