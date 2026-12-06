import { BadRequestException } from '@nestjs/common';
import { packLanes } from '@care-platform/shared';
import { resolveScheduleRange } from './booking-schedule.service';

describe('resolveScheduleRange', () => {
  // 2026-12-06 20:00 UTC is already 7 Dec in Colombo (UTC+5:30).
  const now = new Date('2026-12-06T20:00:00Z');

  it('defaults to a week from today in Colombo', () => {
    expect(resolveScheduleRange(undefined, undefined, now)).toEqual({ from: '2026-12-07', to: '2026-12-13' });
  });

  it('counts days inclusively, across a month end', () => {
    expect(resolveScheduleRange('2026-12-30', 3, now)).toEqual({ from: '2026-12-30', to: '2027-01-01' });
    expect(resolveScheduleRange('2026-12-30', 1, now)).toEqual({ from: '2026-12-30', to: '2026-12-30' });
  });

  it('refuses bad dates and ranges', () => {
    expect(() => resolveScheduleRange('2026-02-30', 7, now)).toThrow(BadRequestException);
    expect(() => resolveScheduleRange('2026-12-01', 0, now)).toThrow(BadRequestException);
    expect(() => resolveScheduleRange('2026-12-01', 32, now)).toThrow(BadRequestException);
  });
});

describe('packLanes', () => {
  const s = (start: string, end: string) => ({ startsAt: `2026-12-07T${start}:00Z`, endsAt: `2026-12-07T${end}:00Z` });

  it('keeps back-to-back shifts on one lane', () => {
    const { lanes, packed } = packLanes([s('08:00', '12:00'), s('12:00', '16:00')]);
    expect(lanes).toBe(1);
    expect(packed.map((p) => p.lane)).toEqual([0, 0]);
  });

  it('moves overlapping shifts to the next free lane', () => {
    const { lanes, packed } = packLanes([s('08:00', '12:00'), s('10:00', '14:00'), s('13:00', '15:00')]);
    expect(lanes).toBe(2);
    expect(packed.map((p) => p.lane)).toEqual([0, 1, 0]);
  });

  it('has one lane when empty', () => {
    expect(packLanes([]).lanes).toBe(1);
  });
});
