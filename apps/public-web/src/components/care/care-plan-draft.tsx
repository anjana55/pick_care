'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle, ClipboardList, Plus, Sparkles, X } from 'lucide-react';
import {
  careSlotValues,
  pickText,
  type CarePlanDraft,
  type CarePlanDraftContext,
  type CareSlot,
  type ClientCareRequest,
  type DraftAnswer,
  type DraftPlanActivity,
  type DraftQuestion,
} from '@care-platform/shared';
import { useTranslation } from '@/lib/i18n';
import { ApiError } from '@/lib/api/client';
import { draftContextFromSearch } from '@/lib/care-intent';
import { useCarePlanDraft, useDraftQuestions, useGenerateDraft } from '@/lib/hooks/use-client-care';
import { Button } from '@/components/ui/button';
import { Label, Select, Textarea } from '@/components/ui/input';
import { cn } from '@/lib/utils';

const NOTES_MAX = 2000;

/**
 * "Help us plan the care": a few questions about the client's day, asked right
 * after they send a request (Contact, "find someone for me", or straight after
 * signing up). The questions come from what they searched for - the help they
 * picked, the shift, any conditions - and each carries a suggested answer.
 * Their answers become a draft care plan that our team checks with them and
 * puts on the booking. Nothing here is in force.
 */
export function DraftCarePlanStep({
  requestId,
  context,
  onDone,
  onSkip,
}: {
  requestId: string;
  context: CarePlanDraftContext;
  onDone?: (draft: CarePlanDraft) => void;
  onSkip?: () => void;
}) {
  const { t, locale } = useTranslation();
  const ask = useDraftQuestions(requestId);
  const generate = useGenerateDraft(requestId);
  const [answers, setAnswers] = useState<Record<string, DraftAnswer>>({});
  const [notes, setNotes] = useState('');

  useEffect(() => {
    ask.mutate(
      { context },
      {
        onSuccess: (qs) => setAnswers(Object.fromEntries(qs.map((q) => [q.ruleId, { include: true, times: q.times, slot: q.slot } satisfies DraftAnswer]))),
      },
    );
    // Asked once, for the context the step opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestId]);

  const questions = ask.data ?? [];
  const set = (ruleId: string, patch: Partial<DraftAnswer>) => setAnswers((a) => ({ ...a, [ruleId]: { ...a[ruleId], ...patch } as DraftAnswer }));
  const submit = () => generate.mutate({ context, answers: { rules: answers, notes: notes.trim() || null } }, { onSuccess: (draft) => onDone?.(draft) });
  const error =
    (generate.error ?? ask.error) instanceof ApiError && (generate.error ?? ask.error)?.message
      ? (generate.error ?? ask.error)!.message
      : generate.error || ask.error
        ? t('draftPlan.error')
        : null;

  if (ask.isPending) return <p className="py-4 text-sm text-muted">{t('common.loading')}</p>;

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!generate.isPending) submit();
      }}
      className="space-y-4"
    >
      <div>
        <h3 className="flex items-center gap-2 text-base font-semibold text-ink">
          <ClipboardList className="h-5 w-5 text-brand" aria-hidden />
          {t('draftPlan.title')}
        </h3>
        <p className="mt-1 text-sm text-muted">{questions.length ? t('draftPlan.intro') : t('draftPlan.introNoQuestions')}</p>
      </div>

      {questions.length > 0 && (
        <ul className="space-y-3">
          {questions.map((q) => (
            <QuestionRow key={q.ruleId} question={q} answer={answers[q.ruleId]} onChange={(patch) => set(q.ruleId, patch)} title={pickText(q.title, locale)} />
          ))}
        </ul>
      )}

      <div>
        <Label htmlFor={`draft-notes-${requestId}`}>{t('draftPlan.notesLabel')}</Label>
        <Textarea
          id={`draft-notes-${requestId}`}
          rows={3}
          maxLength={NOTES_MAX}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder={t('draftPlan.notesPlaceholder')}
        />
      </div>

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {onSkip && (
          <Button type="button" variant="secondary" onClick={onSkip} disabled={generate.isPending}>
            {t('draftPlan.skip')}
          </Button>
        )}
        <Button type="submit" disabled={generate.isPending || (!questions.length && !notes.trim())}>
          {generate.isPending ? t('draftPlan.making') : t('draftPlan.make')}
        </Button>
      </div>
    </form>
  );
}

function QuestionRow({
  question: q,
  answer,
  onChange,
  title,
}: {
  question: DraftQuestion;
  answer: DraftAnswer | undefined;
  onChange: (patch: Partial<DraftAnswer>) => void;
  title: string;
}) {
  const { t } = useTranslation();
  const included = answer?.include !== false;
  const times = answer?.times ?? q.times;
  const id = `q-${q.ruleId}`;
  return (
    <li className={cn('rounded border border-border p-3', !included && 'bg-paper')}>
      <label className="flex items-start gap-2">
        <input
          type="checkbox"
          className="mt-1 h-4 w-4 accent-brand"
          checked={included}
          onChange={(e) => onChange({ include: e.target.checked })}
          aria-describedby={`${id}-hint`}
        />
        <span className={cn('text-sm font-medium', included ? 'text-ink' : 'text-muted line-through')}>
          {title}
          {q.isCritical && <AlertTriangle className="ml-1 inline h-3.5 w-3.5 text-amber-600" aria-label={t('carePlan.important')} />}
        </span>
      </label>
      <p id={`${id}-hint`} className="ml-6 text-xs text-muted">
        {included
          ? q.ask === 'TIMES'
            ? t('draftPlan.askTimes')
            : q.ask === 'SLOT'
              ? t('draftPlan.askSlot')
              : t('draftPlan.askNone')
          : t('draftPlan.notNeeded')}
      </p>

      {included && q.ask === 'TIMES' && (
        <div className="ml-6 mt-2 flex flex-wrap items-center gap-2">
          {times.map((time, i) => (
            <span key={i} className="inline-flex items-center gap-1">
              <input
                type="time"
                aria-label={t('draftPlan.timeN', { n: i + 1 })}
                value={time}
                onChange={(e) => onChange({ times: times.map((x, j) => (j === i ? e.target.value : x)) })}
                className="h-9 rounded border border-border px-2 text-sm focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand"
              />
              <button
                type="button"
                onClick={() => onChange({ times: times.filter((_, j) => j !== i) })}
                aria-label={t('draftPlan.removeTime', { time })}
                className="rounded p-1 text-muted hover:bg-paper hover:text-danger"
              >
                <X className="h-4 w-4" aria-hidden />
              </button>
            </span>
          ))}
          {times.length < 12 && (
            <button
              type="button"
              onClick={() => onChange({ times: [...times, '12:00'] })}
              className="inline-flex h-9 items-center gap-1 rounded border border-dashed border-border px-2 text-sm text-brand hover:bg-paper"
            >
              <Plus className="h-4 w-4" aria-hidden />
              {t('draftPlan.addTime')}
            </button>
          )}
        </div>
      )}

      {included && q.ask === 'SLOT' && (
        <div className="ml-6 mt-2 max-w-[14rem]">
          <Select
            aria-label={t('draftPlan.askSlot')}
            value={answer?.slot ?? q.slot ?? ''}
            onChange={(e) => onChange({ slot: (e.target.value || null) as CareSlot | null })}
          >
            {careSlotValues.map((s) => (
              <option key={s} value={s}>
                {t(`carePlan.slot.${s}`)}
              </option>
            ))}
          </Select>
        </div>
      )}
    </li>
  );
}

/** When an activity happens, as the client reads it. */
function whenOf(a: DraftPlanActivity, t: (k: string) => string) {
  if (a.timing === 'AT_TIMES') return a.times.join(', ');
  if (a.timing === 'SLOT' && a.slot) return t(`carePlan.slot.${a.slot}`);
  return t('carePlan.anyTime');
}

/** The draft, read-only, with what came from AI marked as a suggestion. */
export function DraftCarePlanView({ draft }: { draft: CarePlanDraft }) {
  const { t, locale } = useTranslation();
  return (
    <div>
      <p className="text-sm text-muted">{draft.staffEditedAt ? t('draftPlan.staffWorking') : t('draftPlan.isDraft')}</p>
      {draft.activities.length === 0 ? (
        <p className="mt-2 text-sm text-muted">{t('draftPlan.empty')}</p>
      ) : (
        <ul className="mt-2 divide-y divide-border rounded border border-border">
          {draft.activities.map((a, i) => (
            <li key={i} className="flex items-start gap-3 px-3 py-2">
              <span className="w-24 shrink-0 text-xs tabular-nums text-muted">{whenOf(a, t)}</span>
              <span className="min-w-0 flex-1 text-sm text-ink">
                {pickText(a.title, locale)}
                {a.isCritical && <AlertTriangle className="ml-1 inline h-3.5 w-3.5 text-amber-600" aria-label={t('carePlan.important')} />}
                {a.origin === 'AI' && (
                  <span className="ml-2 inline-flex items-center gap-0.5 rounded bg-paper px-1.5 py-0.5 text-[11px] text-muted">
                    <Sparkles className="h-3 w-3" aria-hidden />
                    {t('draftPlan.suggested')}
                  </span>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      {draft.notes && <p className="mt-2 whitespace-pre-wrap text-sm text-muted">“{draft.notes}”</p>}
    </div>
  );
}

/** On My requests: the request's draft care plan, or the questions to make one while the request is open. */
export function RequestDraftSection({ request }: { request: ClientCareRequest }) {
  const { t } = useTranslation();
  const { data, isLoading } = useCarePlanDraft(request.id);
  // Only a draft the API actually returned (it answers null when there is none).
  const draft = data && Array.isArray(data.activities) ? data : null;
  const [open, setOpen] = useState(false);
  const closed = request.status === 'CLOSED' || request.status === 'CANCELLED';
  if (isLoading || (closed && !draft)) return null;

  return (
    <div className="mt-3 rounded border border-border bg-paper/40 p-3">
      {open ? (
        <DraftCarePlanStep
          requestId={request.id}
          context={draft?.context ?? draftContextFromSearch({ careType: request.careType })}
          onDone={() => setOpen(false)}
          onSkip={() => setOpen(false)}
        />
      ) : draft ? (
        <>
          <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-sm font-semibold text-ink">
              <ClipboardList className="h-4 w-4 text-brand" aria-hidden />
              {t('draftPlan.yourDraft')}
            </p>
            {!closed && !draft.staffEditedAt && !draft.usedForBookingId && (
              <button type="button" onClick={() => setOpen(true)} className="text-sm font-medium text-brand hover:underline">
                {t('draftPlan.changeAnswers')}
              </button>
            )}
          </div>
          <DraftCarePlanView draft={draft} />
        </>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted">{t('draftPlan.offer')}</p>
          <Button size="sm" onClick={() => setOpen(true)}>
            {t('draftPlan.start')}
          </Button>
        </div>
      )}
    </div>
  );
}
