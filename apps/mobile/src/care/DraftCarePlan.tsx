import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import {
  careSlotValues,
  cleanTimes,
  pickText,
  type CarePlanDraft,
  type CarePlanDraftContext,
  type CareSlot,
  type DraftAnswer,
  type DraftPlanActivity,
  type DraftQuestion,
} from '@care-platform/shared';
import { ApiError } from '@/api';
import { useTranslation } from '@/i18n';
import { useColors } from '@/theme';
import { Button } from '@/ui/controls';
import { Chips } from '@/ui/choices';
import { fontFamilyFor } from '@/ui/fonts';
import { Text, SIZE } from '@/ui/Text';
import { useDraftQuestions, useGenerateDraft } from './api';

/**
 * "Help us plan the care" - the website's step, for the app: a few questions
 * about the day, from what the client searched for, each with a suggested
 * answer. Their answers become a draft care plan our team goes through with them.
 */
export function DraftCarePlanStep({
  requestId,
  context,
  onDone,
  onSkip,
}: {
  requestId: string;
  context: CarePlanDraftContext;
  onDone: (draft: CarePlanDraft) => void;
  onSkip: () => void;
}) {
  const { t, locale } = useTranslation();
  const colors = useColors();
  const ask = useDraftQuestions(requestId);
  const generate = useGenerateDraft(requestId);
  const [answers, setAnswers] = useState<Record<string, DraftAnswer & { timesText: string }>>({});
  const [notes, setNotes] = useState('');

  useEffect(() => {
    ask.mutate(
      { context },
      {
        onSuccess: (qs) =>
          setAnswers(Object.fromEntries(qs.map((q) => [q.ruleId, { include: true, times: q.times, timesText: q.times.join(', '), slot: q.slot }]))),
      },
    );
    // Asked once, for the context the step opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestId]);

  const questions = ask.data ?? [];
  const set = (ruleId: string, patch: Partial<DraftAnswer & { timesText: string }>) => setAnswers((a) => ({ ...a, [ruleId]: { ...a[ruleId]!, ...patch } }));
  const failure = generate.error ?? ask.error;
  const error = failure ? (failure instanceof ApiError && failure.message ? failure.message : t('draftPlan.error')) : null;
  const submit = () => {
    const rules = Object.fromEntries(
      Object.entries(answers).map(([id, a]) => [id, { include: a.include, times: cleanTimes(a.timesText.split(/[\s,;]+/)), slot: a.slot ?? null }]),
    );
    generate.mutate({ context, answers: { rules, notes: notes.trim() || null } }, { onSuccess: onDone });
  };
  const input = [styles.input, { borderColor: colors.border, color: colors.ink, backgroundColor: colors.surface, fontFamily: fontFamilyFor(locale, false) }];

  if (ask.isPending) return <Text style={{ color: colors.muted }}>{t('common.loading')}</Text>;

  return (
    <View style={{ gap: 14 }}>
      <Text accessibilityRole="header" style={{ fontSize: SIZE.title, fontWeight: '700', color: colors.ink }}>
        {t('draftPlan.title')}
      </Text>
      <Text style={{ fontSize: SIZE.body, color: colors.muted }}>{questions.length ? t('draftPlan.intro') : t('draftPlan.introNoQuestions')}</Text>

      {questions.map((q: DraftQuestion) => {
        const a = answers[q.ruleId];
        const included = a?.include !== false;
        return (
          <View key={q.ruleId} style={[styles.card, { borderColor: colors.border, backgroundColor: included ? colors.surface : colors.background }]}>
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: included }}
              onPress={() => set(q.ruleId, { include: !included })}
              style={styles.check}
            >
              <Text style={{ fontSize: SIZE.label, color: included ? colors.brand : colors.muted }}>{included ? '☑' : '☐'}</Text>
              <Text style={{ flex: 1, fontSize: SIZE.label, fontWeight: '600', color: included ? colors.ink : colors.muted }}>
                {pickText(q.title, locale)}
                {q.isCritical ? <Text style={{ color: colors.danger }}>{'  ⚠'}</Text> : null}
              </Text>
            </Pressable>
            <Text style={{ fontSize: SIZE.caption, color: colors.muted }}>
              {included
                ? q.ask === 'TIMES'
                  ? t('draftPlan.askTimes')
                  : q.ask === 'SLOT'
                    ? t('draftPlan.askSlot')
                    : t('draftPlan.askNone')
                : t('draftPlan.notNeeded')}
            </Text>
            {included && q.ask === 'TIMES' ? (
              <TextInput
                accessibilityLabel={`${pickText(q.title, locale)}: ${t('draftPlan.askTimes')}`}
                value={a?.timesText ?? ''}
                onChangeText={(text) => set(q.ruleId, { timesText: text })}
                placeholder="08:00, 20:00"
                placeholderTextColor={colors.muted}
                keyboardType="numbers-and-punctuation"
                style={input}
              />
            ) : null}
            {included && q.ask === 'SLOT' ? (
              <Chips
                choices={careSlotValues.map((s) => ({ value: s, label: t(`carePlan.slot.${s}`) }))}
                selected={a?.slot ? [a.slot] : []}
                onToggle={(s: CareSlot) => set(q.ruleId, { slot: s })}
              />
            ) : null}
          </View>
        );
      })}

      <View style={{ gap: 6 }}>
        <Text style={{ fontSize: SIZE.label, fontWeight: '600', color: colors.ink }}>{t('draftPlan.notesLabel')}</Text>
        <TextInput
          accessibilityLabel={t('draftPlan.notesLabel')}
          value={notes}
          onChangeText={setNotes}
          multiline
          maxLength={2000}
          placeholder={t('draftPlan.notesPlaceholder')}
          placeholderTextColor={colors.muted}
          style={[...input, { minHeight: 90, textAlignVertical: 'top', paddingTop: 10 }]}
        />
      </View>

      {error ? (
        <Text accessibilityRole="alert" style={{ color: colors.danger }}>
          {error}
        </Text>
      ) : null}
      <Button
        label={generate.isPending ? t('draftPlan.making') : t('draftPlan.make')}
        busy={generate.isPending}
        disabled={!questions.length && !notes.trim()}
        onPress={submit}
      />
      <Button variant="secondary" label={t('draftPlan.skip')} onPress={onSkip} />
    </View>
  );
}

function whenOf(a: DraftPlanActivity, t: (k: string) => string) {
  if (a.timing === 'AT_TIMES') return a.times.join(', ');
  if (a.timing === 'SLOT' && a.slot) return t(`carePlan.slot.${a.slot}`);
  return t('carePlan.anyTime');
}

/** The draft, read-only, with AI suggestions marked. */
export function DraftCarePlanView({ draft }: { draft: CarePlanDraft }) {
  const { t, locale } = useTranslation();
  const colors = useColors();
  return (
    <View style={{ gap: 6, alignSelf: 'stretch' }}>
      <Text style={{ fontSize: SIZE.label, fontWeight: '700', color: colors.ink }}>{t('draftPlan.yourDraft')}</Text>
      <Text style={{ fontSize: SIZE.body, color: colors.muted }}>{draft.staffEditedAt ? t('draftPlan.staffWorking') : t('draftPlan.isDraft')}</Text>
      {draft.activities.length === 0 ? <Text style={{ color: colors.muted }}>{t('draftPlan.empty')}</Text> : null}
      {draft.activities.map((a, i) => (
        <View key={i} style={[styles.row, { borderColor: colors.border }]}>
          <Text style={{ width: 96, fontSize: SIZE.caption, color: colors.muted }}>{whenOf(a, t)}</Text>
          <Text style={{ flex: 1, fontSize: SIZE.body, color: colors.ink }}>
            {pickText(a.title, locale)}
            {a.isCritical ? <Text style={{ color: colors.danger }}>{'  ⚠'}</Text> : null}
            {a.origin === 'AI' ? <Text style={{ fontSize: SIZE.caption, color: colors.muted }}>{`  · ${t('draftPlan.suggested')}`}</Text> : null}
          </Text>
        </View>
      ))}
      {draft.notes ? <Text style={{ fontSize: SIZE.body, color: colors.muted }}>“{draft.notes}”</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 10, padding: 12, gap: 6 },
  check: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, minHeight: 44 },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, fontSize: SIZE.label },
  row: { flexDirection: 'row', gap: 8, paddingVertical: 6, borderTopWidth: StyleSheet.hairlineWidth },
});
