'use client';

import { useState } from 'react';
import { AlertTriangle, ClipboardList, Pencil, RotateCcw, Sparkles } from 'lucide-react';
import {
  careSlotValues,
  careTypeValues,
  cleanTimes,
  pickText,
  shiftRequirementValues,
  type CarePlanDraft,
  type CarePlanDraftContext,
  type CareSlot,
  type CareType,
  type DraftAnswer,
  type DraftQuestion,
  type Locale,
  type ShiftRequirement,
} from '@care-platform/shared';
import { useTranslation } from '@/lib/i18n/provider';
import { ApiError } from '@/lib/api/client';
import { useSkills } from '@/lib/hooks/use-caregivers';
import { useRequestDraft, useStaffDraftQuestions, useStaffGenerateDraft, useUpdateDraft } from '@/lib/hooks/use-care-plan-drafts';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Label, Select, Textarea } from '@/components/ui/input';
import { ActivityEditor, draftProblems, fromDraft, toDraft, whenText, type DraftActivity } from './activity-editor';

const errorText = (err: unknown, fallback: string) => (err instanceof ApiError && err.message ? err.message : fallback);

/**
 * The draft care plan on a care request: what the client answered after
 * sending it, or what staff draft with them on the phone. Staff can ask the
 * questions (again), edit the list like any plan, and later start the
 * booking's plan from it (the booking's Care plan card offers it first).
 */
export function RequestDraftPanel({ requestId, editable }: { requestId: string; editable: boolean }) {
  const { t } = useTranslation();
  const { data, isLoading, error } = useRequestDraft(requestId);
  const [mode, setMode] = useState<'view' | 'ask' | 'edit'>('view');

  if (isLoading) return null;
  const draft = data?.draft ?? null;

  return (
    <Card className="mt-4">
      <CardHeader className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2">
          <ClipboardList size={18} className="text-brand" aria-hidden />
          {t('draftPlan.title')}
        </CardTitle>
        {editable && mode === 'view' && (
          <div className="flex flex-wrap gap-2">
            {draft && (
              <Button size="sm" variant="secondary" onClick={() => setMode('edit')}>
                <Pencil size={14} aria-hidden />
                {t('draftPlan.edit')}
              </Button>
            )}
            <Button size="sm" variant={draft ? 'ghost' : 'primary'} onClick={() => setMode('ask')}>
              {draft ? <RotateCcw size={14} aria-hidden /> : null}
              {draft ? t('draftPlan.askAgain') : t('draftPlan.start')}
            </Button>
          </div>
        )}
      </CardHeader>
      <CardContent>
        {error ? (
          <p className="text-sm text-danger">{errorText(error, t('draftPlan.loadError'))}</p>
        ) : mode === 'ask' && data ? (
          <DraftQuestionnaire
            requestId={requestId}
            initialContext={draft?.context ?? data.suggestedContext}
            initialAnswers={draft?.answers.rules ?? {}}
            initialNotes={draft?.notes ?? ''}
            onDone={() => setMode('view')}
          />
        ) : mode === 'edit' && draft ? (
          <DraftEditor requestId={requestId} draft={draft} onDone={() => setMode('view')} />
        ) : draft ? (
          <DraftSummary draft={draft} />
        ) : (
          <p className="text-sm text-muted">{t('draftPlan.none')}</p>
        )}
      </CardContent>
    </Card>
  );
}

function DraftSummary({ draft }: { draft: CarePlanDraft }) {
  const { t, locale } = useTranslation();
  return (
    <div>
      <p className="mb-2 text-xs text-muted">
        {draft.staffEditedAt ? t('draftPlan.editedByStaff') : t('draftPlan.fromClient')}
        {' · '}
        {t(`draftPlan.ai.${draft.ai}`)}
        {draft.usedForBookingId && ` · ${t('draftPlan.used')}`}
      </p>
      {draft.context.skillNames && draft.context.skillNames.length > 0 && (
        <p className="mb-1 text-xs text-muted">{t('draftPlan.help', { list: draft.context.skillNames.join(', ') })}</p>
      )}
      {draft.context.conditions.length > 0 && (
        <p className="mb-1 text-xs text-muted">{t('draftPlan.conditions', { list: draft.context.conditions.join(', ') })}</p>
      )}
      {draft.activities.length === 0 ? (
        <p className="text-sm text-muted">{t('draftPlan.empty')}</p>
      ) : (
        <ul className="divide-y divide-border rounded border border-border">
          {draft.activities.map((a, i) => (
            <li key={i} className="flex flex-wrap items-start gap-x-3 gap-y-1 px-3 py-2">
              <span className="w-44 shrink-0 text-xs text-muted">{whenText(a, t, locale as Locale)}</span>
              <span className="min-w-0 flex-1 text-sm text-ink">
                {pickText(a.title, locale as Locale)}
                {a.isCritical && <AlertTriangle size={12} className="ml-1 inline text-amber-600" aria-label={t('carePlans.critical')} />}
                {a.origin === 'AI' && (
                  <span className="ml-2 inline-flex items-center gap-0.5 rounded bg-paper px-1.5 py-0.5 text-[11px] text-muted">
                    <Sparkles size={11} aria-hidden />
                    {t('draftPlan.aiSuggestion')}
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

function DraftEditor({ requestId, draft, onDone }: { requestId: string; draft: CarePlanDraft; onDone: () => void }) {
  const { t, locale } = useTranslation();
  const save = useUpdateDraft(requestId);
  const [rows, setRows] = useState<(DraftActivity & { origin?: string; ruleId?: string | null })[]>(() =>
    draft.activities.map((a) => ({ ...toDraft(a), origin: a.origin, ruleId: a.ruleId })),
  );
  const [notes, setNotes] = useState(draft.notes ?? '');
  const [textLocale, setTextLocale] = useState<Locale>(locale as Locale);
  const [tried, setTried] = useState(false);
  const problems = draftProblems(rows);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (Object.keys(problems).length) return;
        save.mutate(
          {
            activities: rows.map((r) => ({ ...fromDraft(r), origin: (r.origin as 'RULE' | 'AI' | 'STAFF' | undefined) ?? 'STAFF', ruleId: r.ruleId ?? null })),
            notes: notes.trim() || null,
          },
          { onSuccess: onDone },
        );
      }}
      className="space-y-4"
    >
      <ActivityEditor value={rows} onChange={setRows} textLocale={textLocale} onTextLocaleChange={setTextLocale} problems={tried ? problems : {}} />
      <div>
        <Label htmlFor={`draft-notes-${requestId}`}>{t('draftPlan.notesForCaregiver')}</Label>
        <Textarea id={`draft-notes-${requestId}`} rows={3} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </div>
      {save.error && (
        <p role="alert" className="text-sm text-danger">
          {errorText(save.error, t('draftPlan.saveError'))}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onDone} disabled={save.isPending}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? t('common.loading') : t('common.save')}
        </Button>
      </div>
    </form>
  );
}

/**
 * The client's questions, for staff to go through with them on the phone:
 * what they need (care type, shift, help, conditions, their own words), then
 * one question per matching rule, then the draft (rules + AI).
 */
function DraftQuestionnaire({
  requestId,
  initialContext,
  initialAnswers,
  initialNotes,
  onDone,
}: {
  requestId: string;
  initialContext: CarePlanDraftContext;
  initialAnswers: Record<string, DraftAnswer>;
  initialNotes: string;
  onDone: () => void;
}) {
  const { t, locale } = useTranslation();
  const { data: skills = [] } = useSkills();
  const ask = useStaffDraftQuestions(requestId);
  const generate = useStaffGenerateDraft(requestId);
  const [context, setContext] = useState<CarePlanDraftContext>(initialContext);
  const [conditionsText, setConditionsText] = useState(initialContext.conditions.join(', '));
  const [questions, setQuestions] = useState<DraftQuestion[] | null>(null);
  const [answers, setAnswers] = useState<Record<string, DraftAnswer & { timesText: string }>>({});
  const [notes, setNotes] = useState(initialNotes);

  const fullContext = (): CarePlanDraftContext => ({
    ...context,
    conditions: conditionsText
      .split(',')
      .map((c) => c.trim())
      .filter(Boolean)
      .slice(0, 10),
    skillNames: context.skillIds.map((id) => skills.find((s) => s.id === id)?.name).filter((n): n is string => !!n),
  });
  const showQuestions = () =>
    ask.mutate(
      { context: fullContext() },
      {
        onSuccess: (qs) => {
          setQuestions(qs);
          setAnswers(
            Object.fromEntries(
              qs.map((q) => {
                const prev = initialAnswers[q.ruleId];
                const times = prev?.times?.length ? prev.times : q.times;
                return [q.ruleId, { include: prev?.include ?? true, times, timesText: times.join(', '), slot: prev?.slot ?? q.slot }];
              }),
            ),
          );
        },
      },
    );
  const set = (ruleId: string, patch: Partial<DraftAnswer & { timesText: string }>) => setAnswers((a) => ({ ...a, [ruleId]: { ...a[ruleId]!, ...patch } }));
  const toggleSkill = (id: string) =>
    setContext((c) => ({ ...c, skillIds: c.skillIds.includes(id) ? c.skillIds.filter((s) => s !== id) : [...c.skillIds, id] }));

  return (
    <div className="space-y-5">
      <p className="text-sm text-muted">{t('draftPlan.staffIntro')}</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="draft-care-type">{t('draftPlan.careType')}</Label>
          <Select
            id="draft-care-type"
            value={context.careType ?? ''}
            onChange={(e) => setContext((c) => ({ ...c, careType: (e.target.value || null) as CareType | null }))}
          >
            <option value="">{t('draftPlan.anyCareType')}</option>
            {careTypeValues.map((v) => (
              <option key={v} value={v}>
                {t(`careTypes.${v}`)}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor="draft-shift">{t('draftPlan.shiftLabel')}</Label>
          <Select
            id="draft-shift"
            value={context.shift ?? ''}
            onChange={(e) => setContext((c) => ({ ...c, shift: (e.target.value || null) as ShiftRequirement | null }))}
          >
            <option value="">{t('draftPlan.shiftUnknown')}</option>
            {shiftRequirementValues.map((v) => (
              <option key={v} value={v}>
                {t(`draftPlan.shift.${v}`)}
              </option>
            ))}
          </Select>
        </div>
      </div>
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium text-ink">{t('draftPlan.helpNeeded')}</legend>
        <div className="flex flex-wrap gap-1.5">
          {skills.map((s) => {
            const on = context.skillIds.includes(s.id);
            return (
              <button
                key={s.id}
                type="button"
                aria-pressed={on}
                onClick={() => toggleSkill(s.id)}
                className={
                  on
                    ? 'rounded-full border border-brand bg-brand-light px-3 py-1 text-xs font-medium text-brand-dark'
                    : 'rounded-full border border-border bg-white px-3 py-1 text-xs text-ink hover:bg-paper'
                }
              >
                {s.name}
              </button>
            );
          })}
        </div>
      </fieldset>
      <div>
        <Label htmlFor="draft-conditions">{t('draftPlan.conditionsLabel')}</Label>
        <Input
          id="draft-conditions"
          value={conditionsText}
          onChange={(e) => setConditionsText(e.target.value)}
          placeholder={t('draftPlan.conditionsPlaceholder')}
        />
      </div>
      <div>
        <Label htmlFor="draft-free-text">{t('draftPlan.clientWords')}</Label>
        <Textarea
          id="draft-free-text"
          rows={3}
          maxLength={2000}
          value={context.freeText ?? ''}
          onChange={(e) => setContext((c) => ({ ...c, freeText: e.target.value }))}
        />
      </div>
      <div className="flex justify-end">
        <Button type="button" variant="secondary" onClick={showQuestions} disabled={ask.isPending}>
          {ask.isPending ? t('common.loading') : questions ? t('draftPlan.refreshQuestions') : t('draftPlan.showQuestions')}
        </Button>
      </div>
      {ask.error && <p className="text-sm text-danger">{errorText(ask.error, t('draftPlan.loadError'))}</p>}

      {questions && (
        <div className="space-y-3 border-t border-border pt-4">
          {questions.length === 0 && <p className="text-sm text-muted">{t('draftPlan.noQuestions')}</p>}
          {questions.map((q) => {
            const a = answers[q.ruleId];
            const included = a?.include !== false;
            return (
              <div key={q.ruleId} className="flex flex-wrap items-center gap-3 rounded border border-border px-3 py-2">
                <label className="flex min-w-[14rem] flex-1 items-center gap-2 text-sm">
                  <input type="checkbox" className="h-4 w-4 accent-brand" checked={included} onChange={(e) => set(q.ruleId, { include: e.target.checked })} />
                  <span className={included ? 'font-medium text-ink' : 'text-muted line-through'}>
                    {pickText(q.title, locale as Locale)}
                    {q.isCritical && <AlertTriangle size={12} className="ml-1 inline text-amber-600" aria-label={t('carePlans.critical')} />}
                  </span>
                </label>
                {included && q.ask === 'TIMES' && (
                  <Input
                    aria-label={t('draftPlan.timesFor', { title: pickText(q.title, locale as Locale) })}
                    className="w-56"
                    value={a?.timesText ?? ''}
                    onChange={(e) => set(q.ruleId, { timesText: e.target.value })}
                    placeholder="08:00, 20:00"
                  />
                )}
                {included && q.ask === 'SLOT' && (
                  <Select
                    aria-label={t('draftPlan.slotFor', { title: pickText(q.title, locale as Locale) })}
                    className="w-56"
                    value={a?.slot ?? ''}
                    onChange={(e) => set(q.ruleId, { slot: (e.target.value || null) as CareSlot | null })}
                  >
                    {careSlotValues.map((s) => (
                      <option key={s} value={s}>
                        {t(`carePlans.slot.${s}`)}
                      </option>
                    ))}
                  </Select>
                )}
              </div>
            );
          })}
          <div>
            <Label htmlFor="draft-q-notes">{t('draftPlan.notesForCaregiver')}</Label>
            <Textarea id="draft-q-notes" rows={2} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
          {generate.error && (
            <p role="alert" className="text-sm text-danger">
              {errorText(generate.error, t('draftPlan.saveError'))}
            </p>
          )}
        </div>
      )}

      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onDone} disabled={generate.isPending}>
          {t('common.cancel')}
        </Button>
        {questions && (
          <Button
            type="button"
            disabled={generate.isPending}
            onClick={() =>
              generate.mutate(
                {
                  context: fullContext(),
                  answers: {
                    rules: Object.fromEntries(
                      Object.entries(answers).map(([id, a]) => [
                        id,
                        { include: a.include, times: cleanTimes(a.timesText.split(/[\s,;]+/)), slot: a.slot ?? null },
                      ]),
                    ),
                    notes: notes.trim() || null,
                  },
                },
                { onSuccess: onDone },
              )
            }
          >
            {generate.isPending ? t('draftPlan.making') : t('draftPlan.make')}
          </Button>
        )}
      </div>
    </div>
  );
}
