import { BOOKING_COLUMNS, parseDays, parseTime } from './booking-transfer.service';

describe('bookings spreadsheet', () => {
  it('reads the days of the week the ways people write them', () => {
    expect(parseDays('Mon, Wed, Fri')).toEqual([1, 3, 5]);
    expect(parseDays('monday tuesday')).toEqual([1, 2]);
    expect(parseDays('1,2,3')).toEqual([1, 2, 3]);
    expect(parseDays('Mon-Fri')).toEqual([1, 2, 3, 4, 5]);
    expect(parseDays('Sat-Mon')).toEqual([1, 6, 7]);
    expect(parseDays('Every day')).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(parseDays('Daily')).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(parseDays('Weekdays')).toEqual([1, 2, 3, 4, 5]);
    expect(parseDays('weekends')).toEqual([6, 7]);
    expect(parseDays('Mon; Mon')).toEqual([1]);
  });

  it("refuses days it can't read", () => {
    expect(parseDays('')).toBeNull();
    expect(parseDays('Mon, Funday')).toBeNull();
    expect(parseDays('8')).toBeNull();
  });

  it('reads times with one-digit hours or a dot', () => {
    expect(parseTime('8:00')).toBe('08:00');
    expect(parseTime('08.30')).toBe('08:30');
    expect(parseTime('23:59')).toBe('23:59');
    expect(parseTime('24:00')).toBeNull();
    expect(parseTime('8am')).toBeNull();
  });

  it('asks for the caregiver and the pattern, and only exports what it cannot import', () => {
    expect(BOOKING_COLUMNS.filter((c) => c.required).map((c) => c.header)).toEqual([
      'Caregiver registration number',
      'Schedule type',
      'Days',
      'Shift start',
      'Shift end',
      'Start date',
      'End date',
    ]);
    expect(BOOKING_COLUMNS.filter((c) => c.exportOnly).map((c) => c.key)).toEqual([
      'reference',
      'status',
      'recipientName',
      'caregiverName',
      'shiftCount',
      'shiftsDone',
      'nextShift',
      'createdAt',
    ]);
  });
});
