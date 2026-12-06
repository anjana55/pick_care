'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-react';
import { colomboToday, isValidDate, type ScheduleShift } from '@care-platform/shared';
import { useTranslation } from '@/lib/i18n/provider';
import { useAuth } from '@/lib/api/auth-context';
import { useBookingSchedule } from '@/lib/hooks/use-bookings';
import { fmtTime, localeTag } from '@/lib/colombo-time';
import {
  SCHEDULE_GROUPS,
  SCHEDULE_VIEWS,
  alignStart,
  boardWindow,
  buildRows,
  spanDays,
  stepStart,
  summarize,
  type BoardRow,
  type ScheduleGroup,
  type ScheduleView,
} from '@/lib/schedule-board';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { HelpHint } from '@/components/help/help-button';

/** Width of one day column, per view, so a busy day stays readable and the board scrolls sideways instead. */
const DAY_WIDTH: Record<ScheduleView, number> = { day: 1200, week: 150, fortnight: 96, month: 56 };
const LANE_HEIGHT = 26;
const LABEL_WIDTH = 248;

/** How one shift looks on the board: what needs action stands out, drafts are outlined, past work is quieter. */
function barClass(s: ScheduleShift): string {
  if (s.status === 'MISSED') return 'bg-danger text-white';
  if (s.cantMake && s.status === 'SCHEDULED') return 'bg-accent text-white';
  if (s.status === 'DRAFT') return 'border border-dashed border-brand bg-white text-brand-dark';
  if (s.status === 'COMPLETED') return 'border border-brand/40 bg-brand-light text-brand-dark';
  return 'bg-brand text-white';
}

/**
 * The schedule board: every booking's shifts side by side over a day, a week,
 * two weeks or a month - one screen to see everything going on. Rows are
 * bookings, caregivers or clients; each shift is a bar at its Colombo time.
 * Click a bar for its booking.
 */
export default function ScheduleBoardPage() {
  const { t, locale } = useTranslation();
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const allowed = !!user && (user.role === 'ADMIN' || user.role === 'STAFF');
  useEffect(() => {
    if (!authLoading && user && !allowed) router.replace('/dashboard');
  }, [authLoading, user, allowed, router]);

  const [view, setView] = useState<ScheduleView>('week');
  const [from, setFrom] = useState(() => alignStart('week', colomboToday()));
  const [group, setGroup] = useState<ScheduleGroup>('booking');
  const [drafts, setDrafts] = useState(true);
  const [search, setSearch] = useState('');
  const days = spanDays(view, from);
  const { data, isLoading, isFetching } = useBookingSchedule(from, days, allowed);

  // The red "now" line moves on its own; a minute is plenty.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  const rows = useMemo(() => (data ? buildRows(data, group, { drafts, search }) : []), [data, group, drafts, search]);
  const totals = useMemo(() => summarize(rows), [rows]);
  // The data on screen can be the previous stretch while the next one loads; draw it on its own dates.
  const win = boardWindow(data?.from ?? from, data ? spanDays(view, data.from) : days);
  const today = colomboToday(new Date(now));

  if (authLoading || !allowed) return <div className="flex min-h-[40vh] items-center justify-center text-sm text-ink/50">{t('common.loading')}</div>;

  const changeView = (v: ScheduleView) => {
    setView(v);
    setFrom(alignStart(v, from <= today && today < stepStart(view, from, 1) ? today : from));
  };
  const dayFmt = new Intl.DateTimeFormat(localeTag(locale), {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    ...(view === 'month' ? {} : { month: 'short' }),
  });
  const rangeFmt = new Intl.DateTimeFormat(localeTag(locale), { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
  const toUtc = (d: string) => new Date(`${d}T00:00:00Z`);
  const rangeLabel =
    days === 1 ? rangeFmt.format(toUtc(from)) : `${rangeFmt.format(toUtc(from))} – ${rangeFmt.format(toUtc(win.dates[win.dates.length - 1] ?? from))}`;
  const boardWidth = win.dates.length * DAY_WIDTH[view];
  const nowPct = now >= win.start && now < win.end ? win.pct(now) : null;
  const hourTicks = view === 'day' ? Array.from({ length: 24 }, (_, h) => h) : [];

  return (
    <div>
      <Link href="/bookings" className="mb-3 inline-flex items-center gap-1 text-sm text-ink/60 hover:text-ink">
        <ArrowLeft size={14} aria-hidden />
        {t('schedule.back')}
      </Link>
      <div className="flex items-center gap-1.5">
        <h1 className="text-xl font-semibold text-ink">{t('schedule.title')}</h1>
        <HelpHint topic="schedule-board" />
      </div>
      <p className="mb-4 text-sm text-ink/60">{t('schedule.subtitle')}</p>

      {/* Controls: which stretch, how rows are grouped, and what is shown. */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="inline-flex overflow-hidden rounded border border-border" role="group" aria-label={t('schedule.viewLabel')}>
          {SCHEDULE_VIEWS.map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => changeView(v)}
              className={cn('h-9 px-3 text-sm', view === v ? 'bg-brand font-medium text-white' : 'bg-white text-ink hover:bg-paper')}
            >
              {t(`schedule.views.${v}`)}
            </button>
          ))}
        </div>
        <div className="inline-flex items-center gap-1">
          <Button variant="secondary" size="sm" className="h-9" aria-label={t('schedule.previous')} onClick={() => setFrom(stepStart(view, from, -1))}>
            <ChevronLeft size={16} aria-hidden />
          </Button>
          <Button variant="secondary" size="sm" className="h-9" onClick={() => setFrom(alignStart(view, today))}>
            {t('schedule.today')}
          </Button>
          <Button variant="secondary" size="sm" className="h-9" aria-label={t('schedule.next')} onClick={() => setFrom(stepStart(view, from, 1))}>
            <ChevronRight size={16} aria-hidden />
          </Button>
        </div>
        <Input
          type="date"
          className="h-9 w-40"
          aria-label={t('schedule.jumpTo')}
          value={from}
          onChange={(e) => isValidDate(e.target.value) && setFrom(alignStart(view, e.target.value))}
        />
        <span className="text-sm font-medium text-ink" aria-live="polite">
          {rangeLabel}
          {isFetching && <span className="ml-2 text-xs font-normal text-ink/50">{t('common.loading')}</span>}
        </span>
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm text-ink/70">
          {t('schedule.groupBy')}
          <Select className="h-9 w-40" value={group} onChange={(e) => setGroup(e.target.value as ScheduleGroup)}>
            {SCHEDULE_GROUPS.map((g) => (
              <option key={g} value={g}>
                {t(`schedule.groups.${g}`)}
              </option>
            ))}
          </Select>
        </label>
        <Input
          type="search"
          className="h-9 w-64"
          placeholder={t('schedule.search')}
          aria-label={t('schedule.search')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <label className="flex items-center gap-2 text-sm text-ink/70">
          <input type="checkbox" checked={drafts} onChange={(e) => setDrafts(e.target.checked)} />
          {t('schedule.showDrafts')}
        </label>
      </div>

      {/* What the stretch holds, at a glance. */}
      <dl className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8" data-testid="schedule-totals">
        {(
          [
            ['bookings', totals.bookings, false],
            ['caregivers', totals.caregivers, false],
            ['shifts', totals.shifts, false],
            ['hours', totals.hours, false],
            ['cantMake', totals.cantMake, totals.cantMake > 0],
            ['missed', totals.missed, totals.missed > 0],
            ['cover', totals.cover, false],
            ['drafts', totals.drafts, false],
          ] as const
        ).map(([k, n, alert]) => (
          <div key={k} className={cn('rounded border px-3 py-2', alert ? 'border-accent/40 bg-accent-light' : 'border-border bg-white')}>
            <dt className="text-xs text-ink/60">{t(`schedule.totals.${k}`)}</dt>
            <dd className={cn('text-lg font-semibold tabular-nums', alert ? 'text-accent-dark' : 'text-ink')}>{n}</dd>
          </div>
        ))}
      </dl>

      {data?.truncated && <p className="mb-3 rounded border border-accent/30 bg-accent-light px-3 py-2 text-sm text-ink">{t('schedule.truncated')}</p>}

      <div className="overflow-x-auto rounded-lg border border-border bg-white">
        <div style={{ width: LABEL_WIDTH + boardWidth }} className="relative">
          {/* Day (and, for one day, hour) headings. */}
          <div className="sticky top-0 z-20 flex border-b border-border bg-paper">
            <div
              style={{ width: LABEL_WIDTH }}
              className="sticky left-0 z-30 shrink-0 border-r border-border bg-paper px-3 py-2 text-xs font-semibold text-ink/60"
            >
              {t(`schedule.groups.${group}`)} · {rows.length}
            </div>
            <div className="relative flex" style={{ width: boardWidth }}>
              {view === 'day'
                ? hourTicks.map((h) => (
                    <div key={h} className="shrink-0 border-r border-border/60 px-1 py-2 text-xs tabular-nums text-ink/60" style={{ width: boardWidth / 24 }}>
                      {String(h).padStart(2, '0')}:00
                    </div>
                  ))
                : win.dates.map((d) => {
                    const wd = toUtc(d).getUTCDay();
                    return (
                      <div
                        key={d}
                        className={cn(
                          'shrink-0 truncate border-r border-border/60 px-1.5 py-2 text-xs',
                          d === today ? 'font-semibold text-brand-dark' : wd === 0 || wd === 6 ? 'text-ink/50' : 'text-ink/70',
                        )}
                        style={{ width: DAY_WIDTH[view] }}
                      >
                        {dayFmt.format(toUtc(d))}
                      </div>
                    );
                  })}
            </div>
          </div>

          {isLoading && !data ? (
            <p className="px-4 py-10 text-center text-sm text-ink/50">{t('common.loading')}</p>
          ) : rows.length === 0 ? (
            <p className="px-4 py-10 text-center text-sm text-ink/50">{t('schedule.empty')}</p>
          ) : (
            <div className="relative">
              {/* Grid lines, weekend shading and today's column, behind the rows. */}
              <div className="pointer-events-none absolute inset-y-0 flex" style={{ left: LABEL_WIDTH, width: boardWidth }} aria-hidden>
                {(view === 'day' ? hourTicks.map(String) : win.dates).map((d) => {
                  const wd = view === 'day' ? -1 : toUtc(d).getUTCDay();
                  return (
                    <div
                      key={d}
                      className={cn('h-full shrink-0 border-r border-border/50', d === today ? 'bg-brand-light/40' : wd === 0 || wd === 6 ? 'bg-paper/70' : '')}
                      style={{ width: view === 'day' ? boardWidth / 24 : DAY_WIDTH[view] }}
                    />
                  );
                })}
              </div>
              {nowPct !== null && (
                <div
                  className="pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-danger"
                  style={{ left: LABEL_WIDTH + (boardWidth * nowPct) / 100 }}
                  title={t('schedule.now')}
                  aria-hidden
                />
              )}
              {rows.map((row) => (
                <ScheduleRow key={row.key} row={row} pct={win.pct} boardWidth={boardWidth} compact={view === 'month'} locale={locale} />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Legend */}
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink/70">
        {(
          [
            ['scheduled', 'bg-brand'],
            ['completed', 'border border-brand/40 bg-brand-light'],
            ['draft', 'border border-dashed border-brand bg-white'],
            ['cantMake', 'bg-accent'],
            ['missed', 'bg-danger'],
          ] as const
        ).map(([k, cls]) => (
          <li key={k} className="flex items-center gap-1.5">
            <span className={cn('inline-block h-3 w-5 rounded-sm', cls)} aria-hidden />
            {t(`schedule.legend.${k}`)}
          </li>
        ))}
        <li className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-0.5 bg-danger" aria-hidden />
          {t('schedule.now')}
        </li>
        <li>{t('schedule.legend.coverNote')}</li>
      </ul>
    </div>
  );
}

function ScheduleRow({
  row,
  pct,
  boardWidth,
  compact,
  locale,
}: {
  row: BoardRow;
  pct: (iso: string) => number;
  boardWidth: number;
  compact: boolean;
  locale: Parameters<typeof fmtTime>[1];
}) {
  const { t } = useTranslation();
  const height = row.lanes * LANE_HEIGHT + 8;
  const b = row.booking;

  return (
    <div className="relative flex border-b border-border/70 last:border-b-0 hover:bg-paper/40" style={{ minHeight: Math.max(height, 48) }}>
      <div style={{ width: LABEL_WIDTH }} className="sticky left-0 z-10 shrink-0 border-r border-border bg-white px-3 py-1.5">
        <Link href={row.href} className="block truncate text-sm font-medium text-ink hover:text-brand-dark hover:underline" title={row.title}>
          {row.title}
        </Link>
        <p className="truncate text-xs text-ink/55" title={row.subtitle ?? undefined}>
          {row.subtitle ?? t('schedule.rowCounts', { shifts: row.shifts.length, hours: Math.round(row.hours) })}
        </p>
        {b && (b.status === 'DRAFT' || b.paused) && (
          <span className="mt-0.5 inline-block rounded bg-paper px-1.5 text-[11px] text-ink/70">
            {b.paused ? t('schedule.paused') : t('schedule.draftBooking')}
          </span>
        )}
      </div>
      <div className="relative" style={{ width: boardWidth }}>
        {row.shifts.map((s) => {
          const left = pct(s.startsAt);
          const width = Math.max(pct(s.endsAt) - left, 0.15);
          const time = `${fmtTime(s.startsAt, locale)}–${fmtTime(s.endsAt, locale)}`;
          const who = row.kind === 'caregiver' ? null : s.caregiver.fullName;
          const status = s.cantMake && s.status === 'SCHEDULED' ? t('schedule.legend.cantMake') : t(`schedule.shiftStatus.${s.status}`);
          const label = [time, who, s.isCover ? t('schedule.cover') : null, status].filter(Boolean).join(' · ');
          return (
            <Link
              key={s.id}
              href={`/bookings/${s.bookingId}`}
              title={label}
              aria-label={label}
              className={cn(
                'absolute flex items-center overflow-hidden whitespace-nowrap rounded px-1.5 text-[11px] leading-none shadow-sm hover:z-10 hover:ring-2 hover:ring-ink/40 focus:z-10',
                barClass(s),
                s.isCover && 'border-l-4 border-l-accent-dark',
              )}
              style={{ left: `${left}%`, width: `${width}%`, top: 4 + (row.lane.get(s.id) ?? 0) * LANE_HEIGHT, height: LANE_HEIGHT - 4 }}
            >
              {!compact && (
                <span className="truncate">
                  {time}
                  {who && row.kind !== 'booking' ? ` · ${who}` : s.isCover && who ? ` · ${who}` : ''}
                </span>
              )}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
