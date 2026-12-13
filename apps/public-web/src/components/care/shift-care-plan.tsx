'use client';

import { useState } from 'react';
import { AlertTriangle, Check, X } from 'lucide-react';
import type { CareChecklistItem, CareChecklistShift } from '@care-platform/shared';
import { useTranslation } from '@/lib/i18n';
import { ApiError } from '@/lib/api/client';
import { useMarkShiftCareItem, useShiftCarePlan } from '@/lib/hooks/use-caregiver-portal';
import { cn } from '@/lib/utils';

/**
 * What the caregiver is asked to do on one shift, from the booking's care
 * plan, in the order it happens. Once the shift has started the caregiver
 * marks each item Done or Not done as they go; the family sees that and
 * confirms or changes it. An item the family has already marked shows their
 * answer and can't be changed here.
 */
export function ShiftCarePlan({ shiftId }: { shiftId: string }) {
  const { t } = useTranslation();
  const { data, isLoading, error } = useShiftCarePlan(shiftId);
  if (isLoading) return <p className="py-2 text-sm text-muted">{t('common.loading')}</p>;
  if (error || !data) return <p className="py-2 text-sm text-red-700">{error instanceof ApiError && error.message ? error.message : t('care.actionError')}</p>;

  return (
    <div className="mt-2 rounded border border-border bg-paper/50 p-3">
      <p className="text-xs font-semibold text-muted">{t('carePlan.caregiverTitle')}</p>
      <p className="mt-0.5 text-xs text-muted">
        {data.canMark ? t('carePlan.caregiverMarkHint') : data.locked ? t('carePlan.closed') : t('carePlan.caregiverNotStarted')}
      </p>
      {data.planNotes && <p className="mt-2 whitespace-pre-wrap rounded bg-white px-3 py-2 text-sm text-ink">{data.planNotes}</p>}
      {data.items.length === 0 ? (
        <p className="mt-2 text-sm text-muted">{t('carePlan.nothingDue')}</p>
      ) : (
        <ul className="mt-2 divide-y divide-border">
          {data.items.map((i) => (
            <CaregiverItem key={`${i.activityId}-${i.dueKey}`} shift={data} item={i} />
          ))}
        </ul>
      )}
    </div>
  );
}

function CaregiverItem({ shift, item: i }: { shift: CareChecklistShift; item: CareChecklistItem }) {
  const { t } = useTranslation();
  const mark = useMarkShiftCareItem(shift.shiftId);
  const [reasonOpen, setReasonOpen] = useState(false);
  const [reason, setReason] = useState(i.reason ?? '');
  const when = i.timing === 'AT_TIMES' ? i.dueKey : i.timing === 'SLOT' && i.slot ? t(`carePlan.slot.${i.slot}`) : t('carePlan.anyTime');
  // The family (or our team) has the last word: once they have marked it, the caregiver only sees it.
  const familyMarked = i.status !== null && (i.source === 'CLIENT' || i.source === 'STAFF' || i.source === 'AUTO');
  const canMark = shift.canMark && !familyMarked;
  const send = (status: 'DONE' | 'NOT_DONE', why?: string, close = true) =>
    mark.mutate({ activityId: i.activityId, dueKey: i.dueKey, status, reason: why?.trim() || null }, { onSuccess: () => close && setReasonOpen(false) });

  return (
    <li className={cn('py-2', i.isCritical && 'border-l-2 border-l-amber-500 pl-2')}>
      <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
        <span className="w-16 shrink-0 pt-0.5 text-xs tabular-nums text-muted">{when}</span>
        <div className="min-w-[10rem] flex-1">
          <p className="text-sm font-medium text-ink">
            {i.title}
            {i.isCritical && <AlertTriangle size={12} className="ml-1 inline text-amber-600" aria-label={t('carePlan.important')} />}
          </p>
          {i.instructions && <p className="mt-0.5 whitespace-pre-wrap text-xs text-muted">{i.instructions}</p>}
          {i.status === 'NOT_DONE' && i.reason && !reasonOpen && <p className="mt-0.5 text-xs text-muted">“{i.reason}”</p>}
          {familyMarked && i.source !== 'AUTO' && <p className="mt-0.5 text-xs text-muted">{t('carePlan.markedByFamily')}</p>}
        </div>
        {canMark ? (
          <div className="ml-auto flex shrink-0 gap-1.5" role="group" aria-label={i.title}>
            <button
              type="button"
              aria-pressed={i.status === 'DONE'}
              disabled={mark.isPending}
              onClick={() => send('DONE')}
              className={cn(
                'inline-flex h-9 items-center gap-1 rounded border px-3 text-sm font-medium',
                i.status === 'DONE' ? 'border-brand bg-brand text-white' : 'border-border bg-white text-ink hover:bg-paper',
              )}
            >
              <Check size={15} aria-hidden />
              {t('carePlan.done')}
            </button>
            <button
              type="button"
              aria-pressed={i.status === 'NOT_DONE'}
              disabled={mark.isPending}
              onClick={() => {
                setReasonOpen(true);
                if (i.status !== 'NOT_DONE') send('NOT_DONE', undefined, false);
              }}
              className={cn(
                'inline-flex h-9 items-center gap-1 rounded border px-3 text-sm font-medium',
                i.status === 'NOT_DONE' ? 'border-red-700 bg-red-700 text-white' : 'border-border bg-white text-ink hover:bg-paper',
              )}
            >
              <X size={15} aria-hidden />
              {t('carePlan.notDone')}
            </button>
          </div>
        ) : (
          i.status && (
            <span
              className={cn(
                'shrink-0 rounded-full px-2 py-0.5 text-xs',
                i.status === 'NOT_DONE' ? 'bg-red-100 text-red-800' : 'bg-brand-light text-brand-dark',
              )}
            >
              {t(`carePlan.outcome.${i.status === 'NOT_DONE' ? 'notDone' : i.source === 'AUTO' ? 'auto' : 'done'}`)}
            </span>
          )
        )}
      </div>
      {canMark && reasonOpen && i.status === 'NOT_DONE' && (
        <div className="mt-2 flex flex-wrap gap-2 pl-[4.75rem]">
          <input
            className="h-9 min-w-[12rem] flex-1 rounded border border-border px-3 text-sm focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand"
            placeholder={t('carePlan.reasonPlaceholder')}
            aria-label={t('carePlan.reasonPlaceholder')}
            maxLength={300}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <button
            type="button"
            className="h-9 rounded bg-brand px-3 text-sm font-medium text-white hover:bg-brand-dark"
            disabled={mark.isPending}
            onClick={() => send('NOT_DONE', reason)}
          >
            {t('carePlan.saveReason')}
          </button>
        </div>
      )}
      {mark.isError && (
        <p role="alert" className="mt-1 pl-[4.75rem] text-xs text-red-700">
          {mark.error instanceof ApiError && mark.error.message ? mark.error.message : t('care.actionError')}
        </p>
      )}
    </li>
  );
}
