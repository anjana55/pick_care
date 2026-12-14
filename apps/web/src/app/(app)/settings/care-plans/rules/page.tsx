'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertTriangle, ArrowLeft, Pencil, Plus, Trash2 } from 'lucide-react';
import {
  careTypeValues,
  draftQuestionKindValues,
  pickText,
  type CarePlanRule,
  type CarePlanRuleFields,
  type CareType,
  type DraftQuestionKind,
  type Locale,
} from '@care-platform/shared';
import { useTranslation } from '@/lib/i18n/provider';
import { useAuth } from '@/lib/api/auth-context';
import { ApiError } from '@/lib/api/client';
import { useSkills } from '@/lib/hooks/use-caregivers';
import { useCarePlanRules, useDeleteCarePlanRule, useSaveCarePlanRule } from '@/lib/hooks/use-care-plan-drafts';
import { ActivityEditor, blankDraft, draftProblems, fromDraft, toDraft, whenText, type DraftActivity } from '@/components/care-plans/activity-editor';
import { Button } from '@/components/ui/button';
import { Input, Label, Select } from '@/components/ui/input';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { cn } from '@/lib/utils';

/**
 * Settings > Care plans > Drafting rules: how the help a client asks for (and
 * words in their conditions or description) becomes draft care plan
 * activities, and what the client is asked about each - the times, or the
 * part of the day. Starts with a built-in set; admins change it, staff read it.
 */
export default function CarePlanRulesPage() {
  const { t, locale } = useTranslation();
  const { user, loading } = useAuth();
  const router = useRouter();
  const allowed = user?.role === 'ADMIN' || user?.role === 'STAFF';
  const isAdmin = user?.role === 'ADMIN';
  const { data: rules, isLoading } = useCarePlanRules(allowed);
  const { data: skills = [] } = useSkills();
  const [editing, setEditing] = useState<CarePlanRule | 'new' | null>(null);
  const [deleting, setDeleting] = useState<CarePlanRule | null>(null);
  const remove = useDeleteCarePlanRule();

  useEffect(() => {
    if (!loading && user && !allowed) router.replace('/dashboard');
  }, [loading, user, allowed, router]);
  if (loading || !allowed) return <div className="flex min-h-[40vh] items-center justify-center text-sm text-muted">{t('common.loading')}</div>;

  const skillName = (id: string) => skills.find((s) => s.id === id)?.name ?? t('draftRules.unknownSkill');

  return (
    <div>
      <Link href="/settings/care-plans" className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-ink">
        <ArrowLeft size={14} aria-hidden />
        {t('carePlans.templates.title')}
      </Link>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-ink">{t('draftRules.title')}</h2>
        {isAdmin && !editing && (
          <Button onClick={() => setEditing('new')}>
            <Plus size={16} aria-hidden />
            {t('draftRules.new')}
          </Button>
        )}
      </div>
      <p className="mb-6 max-w-3xl text-sm text-muted">{t('draftRules.subtitle')}</p>

      {editing && <RuleForm rule={editing === 'new' ? null : editing} onDone={() => setEditing(null)} />}

      {isLoading ? (
        <p className="text-sm text-muted">{t('common.loading')}</p>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border bg-white">
          {(rules ?? []).map((r) => (
            <li key={r.id} className={cn('flex flex-wrap items-start gap-3 px-4 py-3', !r.active && 'opacity-60')}>
              <div className="min-w-[16rem] flex-1">
                <p className="text-sm font-medium text-ink">
                  {pickText(r.activity.title, locale as Locale)}
                  {r.activity.isCritical && <AlertTriangle size={12} className="ml-1 inline text-amber-600" aria-label={t('carePlans.critical')} />}
                  {!r.active && <span className="ml-2 rounded bg-paper px-1.5 py-0.5 text-xs text-muted">{t('draftRules.off')}</span>}
                </p>
                <p className="mt-0.5 text-xs text-muted">
                  {t('draftRules.when', {
                    what: [...r.triggerSkillIds.map(skillName), ...r.triggerKeywords.map((k) => `“${k}”`)].join(', ') || t('draftRules.always'),
                  })}
                  {r.careTypes.length > 0 && ` · ${r.careTypes.map((c) => t(`careTypes.${c}`)).join(', ')}`}
                </p>
                <p className="mt-0.5 text-xs text-muted">
                  {t(`draftRules.ask.${r.ask}`)} · {t('draftRules.suggested', { when: whenText(r.activity, t, locale as Locale) })}
                </p>
              </div>
              {isAdmin && (
                <div className="flex gap-1">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setEditing(r)}
                    aria-label={`${t('draftRules.edit')}: ${pickText(r.activity.title, locale as Locale)}`}
                  >
                    <Pencil size={14} aria-hidden />
                    {t('draftRules.edit')}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-danger"
                    onClick={() => setDeleting(r)}
                    aria-label={`${t('draftRules.delete')}: ${pickText(r.activity.title, locale as Locale)}`}
                  >
                    <Trash2 size={14} aria-hidden />
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {deleting && (
        <ConfirmDialog
          title={t('draftRules.deleteTitle')}
          message={t('draftRules.deleteBody', { title: pickText(deleting.activity.title, locale as Locale) })}
          confirmLabel={t('draftRules.delete')}
          tone="danger"
          pending={remove.isPending}
          error={remove.error ? (remove.error instanceof ApiError ? remove.error.message : t('draftRules.saveError')) : null}
          onConfirm={() => remove.mutate(deleting.id, { onSuccess: () => setDeleting(null) })}
          onCancel={() => setDeleting(null)}
        />
      )}
    </div>
  );
}

function RuleForm({ rule, onDone }: { rule: CarePlanRule | null; onDone: () => void }) {
  const { t, locale } = useTranslation();
  const { data: skills = [] } = useSkills();
  const save = useSaveCarePlanRule();
  const [activity, setActivity] = useState<DraftActivity[]>(() => [rule ? toDraft(rule.activity) : blankDraft()]);
  const [skillIds, setSkillIds] = useState<string[]>(rule?.triggerSkillIds ?? []);
  const [keywords, setKeywords] = useState((rule?.triggerKeywords ?? []).join(', '));
  const [careTypes, setCareTypes] = useState<CareType[]>(rule?.careTypes ?? []);
  const [ask, setAsk] = useState<DraftQuestionKind>(rule?.ask ?? 'NONE');
  const [active, setActive] = useState(rule?.active ?? true);
  const [sortOrder, setSortOrder] = useState(rule ? String(rule.sortOrder) : '');
  const [textLocale, setTextLocale] = useState<Locale>(locale as Locale);
  const [tried, setTried] = useState(false);
  const problems = draftProblems(activity);

  const submit = () => {
    setTried(true);
    if (Object.keys(problems).length) return;
    const { id: _id, ...fields } = fromDraft(activity[0]!);
    const body: CarePlanRuleFields & { sortOrder?: number } = {
      triggerSkillIds: skillIds,
      triggerKeywords: keywords
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean),
      careTypes,
      ask,
      activity: fields,
      active,
      ...(sortOrder.trim() ? { sortOrder: Number(sortOrder) } : {}),
    };
    save.mutate({ id: rule?.id ?? null, body }, { onSuccess: onDone });
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="mb-6 space-y-5 rounded-lg border border-brand/40 bg-white p-4"
    >
      <h3 className="text-base font-semibold text-ink">{rule ? t('draftRules.edit') : t('draftRules.new')}</h3>

      <fieldset>
        <legend className="mb-1 text-sm font-medium text-ink">{t('draftRules.triggerSkills')}</legend>
        <p className="mb-2 text-xs text-muted">{t('draftRules.triggerHint')}</p>
        <div className="flex flex-wrap gap-1.5">
          {skills.map((s) => {
            const on = skillIds.includes(s.id);
            return (
              <button
                key={s.id}
                type="button"
                aria-pressed={on}
                onClick={() => setSkillIds((ids) => (on ? ids.filter((x) => x !== s.id) : [...ids, s.id]))}
                className={
                  on
                    ? 'rounded-full border border-brand bg-brand-light px-3 py-1 text-xs font-medium text-brand-dark'
                    : 'rounded-full border border-border px-3 py-1 text-xs text-ink hover:bg-paper'
                }
              >
                {s.name}
              </button>
            );
          })}
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="rule-keywords">{t('draftRules.keywords')}</Label>
          <Input id="rule-keywords" value={keywords} onChange={(e) => setKeywords(e.target.value)} placeholder="diabet, blood sugar" />
          <p className="mt-1 text-xs text-muted">{t('draftRules.keywordsHint')}</p>
        </div>
        <div>
          <Label htmlFor="rule-ask">{t('draftRules.askLabel')}</Label>
          <Select id="rule-ask" value={ask} onChange={(e) => setAsk(e.target.value as DraftQuestionKind)}>
            {draftQuestionKindValues.map((k) => (
              <option key={k} value={k}>
                {t(`draftRules.ask.${k}`)}
              </option>
            ))}
          </Select>
          <p className="mt-1 text-xs text-muted">{t('draftRules.askHint')}</p>
        </div>
      </div>
      <fieldset>
        <legend className="mb-1 text-sm font-medium text-ink">{t('draftRules.careTypes')}</legend>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {careTypeValues.map((c) => (
            <label key={c} className="flex items-center gap-1.5 text-sm">
              <input
                type="checkbox"
                className="h-4 w-4 accent-brand"
                checked={careTypes.includes(c)}
                onChange={(e) => setCareTypes((list) => (e.target.checked ? [...list, c] : list.filter((x) => x !== c)))}
              />
              {t(`careTypes.${c}`)}
            </label>
          ))}
        </div>
        <p className="mt-1 text-xs text-muted">{t('draftRules.careTypesHint')}</p>
      </fieldset>

      <div>
        <p className="mb-2 text-sm font-medium text-ink">{t('draftRules.activity')}</p>
        <ActivityEditor
          value={activity}
          onChange={(next) => setActivity(next.length ? [next[0]!] : [blankDraft()])}
          textLocale={textLocale}
          onTextLocaleChange={setTextLocale}
          problems={tried ? problems : {}}
        />
      </div>

      <div className="flex flex-wrap items-end gap-4">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="h-4 w-4 accent-brand" checked={active} onChange={(e) => setActive(e.target.checked)} />
          {t('draftRules.active')}
        </label>
        <div className="w-32">
          <Label htmlFor="rule-order">{t('draftRules.order')}</Label>
          <Input id="rule-order" type="number" min={0} value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} />
        </div>
      </div>

      {save.error && (
        <p role="alert" className="text-sm text-danger">
          {save.error instanceof ApiError && save.error.message ? save.error.message : t('draftRules.saveError')}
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
