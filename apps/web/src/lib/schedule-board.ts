import { addDays, colomboToUtc, isoWeekday, packLanes, type BookingSchedule, type ScheduleBooking, type ScheduleShift } from '@care-platform/shared';

/**
 * The layout behind the staff schedule board, kept apart from the page so it
 * can be tested: which days a view shows, and how shifts are grouped into rows.
 */
export type ScheduleView = 'day' | 'week' | 'fortnight' | 'month';
export type ScheduleGroup = 'booking' | 'caregiver' | 'client';

export const SCHEDULE_VIEWS: readonly ScheduleView[] = ['day', 'week', 'fortnight', 'month'];
export const SCHEDULE_GROUPS: readonly ScheduleGroup[] = ['booking', 'caregiver', 'client'];

const DAY_MS = 86_400_000;

const daysInMonth = (date: string) => {
  const [y, m] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};

/** The first day a view shows when it is opened on `date`: the day itself, its Monday, or the 1st of its month. */
export function alignStart(view: ScheduleView, date: string): string {
  if (view === 'day') return date;
  if (view === 'month') return `${date.slice(0, 7)}-01`;
  return addDays(date, 1 - isoWeekday(date));
}

/** How many days a view starting on `from` shows. */
export function spanDays(view: ScheduleView, from: string): number {
  return view === 'day' ? 1 : view === 'week' ? 7 : view === 'fortnight' ? 14 : daysInMonth(from);
}

/** The start of the previous (-1) or next (+1) stretch. */
export function stepStart(view: ScheduleView, from: string, dir: -1 | 1): string {
  if (view !== 'month') return addDays(from, dir * spanDays(view, from));
  const [y, m] = from.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + dir, 1));
  return d.toISOString().slice(0, 10);
}

/** The board's time window as instants, and where an instant falls across it (0-100%, clamped). */
export function boardWindow(from: string, days: number) {
  const start = colomboToUtc(from, '00:00').getTime();
  const end = start + days * DAY_MS;
  const pct = (iso: string | number) => {
    const t = typeof iso === 'number' ? iso : Date.parse(iso);
    return Math.min(100, Math.max(0, ((t - start) / (end - start)) * 100));
  };
  const dates = Array.from({ length: days }, (_, i) => addDays(from, i));
  return { start, end, pct, dates };
}

export interface BoardRow {
  key: string;
  kind: ScheduleGroup;
  /** The booking, when the row is one booking. */
  booking?: ScheduleBooking;
  title: string;
  subtitle: string | null;
  href: string;
  shifts: ScheduleShift[];
  lanes: number;
  lane: Map<string, number>;
  hours: number;
}

const hoursOf = (shifts: ScheduleShift[]) => shifts.reduce((sum, s) => sum + (Date.parse(s.endsAt) - Date.parse(s.startsAt)) / 3_600_000, 0);

/** Shifts grouped into the board's rows, sorted by name, each with its overlapping shifts spread over lanes. */
export function buildRows(data: BookingSchedule, group: ScheduleGroup, opts: { drafts: boolean; search: string }): BoardRow[] {
  const bookings = new Map(data.bookings.map((b) => [b.id, b]));
  const q = opts.search.trim().toLowerCase();
  const matches = (s: ScheduleShift) => {
    const b = bookings.get(s.bookingId);
    if (!b) return false;
    if (!opts.drafts && (s.status === 'DRAFT' || b.status === 'DRAFT')) return false;
    if (!q) return true;
    return [b.reference, b.client.fullName, b.client.recipientName, b.client.area, b.caregiver.fullName, s.caregiver.fullName].some((v) =>
      v?.toLowerCase().includes(q),
    );
  };

  const groups = new Map<string, { shifts: ScheduleShift[]; first: ScheduleShift }>();
  for (const s of data.shifts) {
    if (!matches(s)) continue;
    const b = bookings.get(s.bookingId)!;
    const key = group === 'booking' ? b.id : group === 'caregiver' ? s.caregiver.id : b.client.id;
    const g = groups.get(key);
    if (g) g.shifts.push(s);
    else groups.set(key, { shifts: [s], first: s });
  }

  const rows: BoardRow[] = [...groups.entries()].map(([key, { shifts, first }]) => {
    const b = bookings.get(first.bookingId)!;
    const { packed, lanes } = packLanes(shifts);
    const lane = new Map(packed.map((p) => [p.item.id, p.lane]));
    const base = { key, kind: group, shifts, lanes, lane, hours: hoursOf(shifts) };
    if (group === 'booking') {
      return {
        ...base,
        booking: b,
        title: b.client.recipientName ? `${b.client.recipientName} (${b.client.fullName})` : b.client.fullName,
        subtitle: `${b.reference} · ${b.caregiver.fullName}`,
        href: `/bookings/${b.id}`,
      };
    }
    if (group === 'caregiver') {
      return { ...base, title: first.caregiver.fullName, subtitle: null, href: `/caregivers/${first.caregiver.id}` };
    }
    return { ...base, title: b.client.fullName, subtitle: b.client.area, href: `/clients/${b.client.id}` };
  });
  return rows.sort((a, b) => a.title.localeCompare(b.title) || a.key.localeCompare(b.key));
}

/** Counts for the strip above the board, over the shifts shown. */
export function summarize(rows: BoardRow[]) {
  const shifts = rows.flatMap((r) => r.shifts);
  return {
    bookings: new Set(shifts.map((s) => s.bookingId)).size,
    caregivers: new Set(shifts.map((s) => s.caregiver.id)).size,
    shifts: shifts.length,
    hours: Math.round(hoursOf(shifts)),
    cantMake: shifts.filter((s) => s.cantMake && s.status === 'SCHEDULED').length,
    missed: shifts.filter((s) => s.status === 'MISSED').length,
    cover: shifts.filter((s) => s.isCover).length,
    drafts: shifts.filter((s) => s.status === 'DRAFT').length,
  };
}
