import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View } from 'react-native';
import type { CareChecklistItem, CareChecklistShift } from '@care-platform/shared';
import { ApiError } from '@/api';
import { useTranslation } from '@/i18n';
import { useColors } from '@/theme';
import { Button } from '@/ui/controls';
import { fontFamilyFor } from '@/ui/fonts';
import { Text, SIZE } from '@/ui/Text';
import { useMarkShiftCareItem, useShiftCarePlan } from './api';
import { HelpHint } from '@/help/HelpLinks';

/**
 * What the caregiver is asked to do on one shift, from the booking's care
 * plan, in the order it happens. Once the shift has started they mark each
 * item Done or Not done as they go; the family sees it and confirms or
 * changes it. An item the family has already marked shows their answer.
 */
export function ShiftCarePlan({ shiftId }: { shiftId: string }) {
  const { t } = useTranslation();
  const colors = useColors();
  const { data, isLoading, error } = useShiftCarePlan(shiftId);
  if (isLoading) return <ActivityIndicator color={colors.brand} style={{ marginVertical: 8 }} />;
  if (error || !data) {
    return <Text style={{ color: colors.danger }}>{error instanceof ApiError && error.message ? error.message : t('care.actionError')}</Text>;
  }
  return (
    <View style={[styles.box, { borderColor: colors.border, backgroundColor: colors.background }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <Text style={[styles.label, { color: colors.muted, flex: 1 }]}>{t('carePlan.caregiverTitle')}</Text>
        <HelpHint topic="work-a-shift" />
      </View>
      <Text style={{ fontSize: SIZE.body, color: colors.muted }}>
        {data.canMark ? t('carePlan.caregiverMarkHint') : data.locked ? t('carePlan.closed') : t('carePlan.caregiverNotStarted')}
      </Text>
      {data.planNotes ? <Text style={[styles.notes, { color: colors.ink, backgroundColor: colors.surface }]}>{data.planNotes}</Text> : null}
      {data.items.length === 0 ? <Text style={{ color: colors.muted }}>{t('carePlan.nothingDue')}</Text> : null}
      {data.items.map((i) => (
        <CaregiverItem key={`${i.activityId}-${i.dueKey}`} shift={data} item={i} />
      ))}
    </View>
  );
}

function CaregiverItem({ shift, item: i }: { shift: CareChecklistShift; item: CareChecklistItem }) {
  const { t, locale } = useTranslation();
  const colors = useColors();
  const mark = useMarkShiftCareItem(shift.shiftId);
  const [reasonOpen, setReasonOpen] = useState(false);
  const [reason, setReason] = useState(i.reason ?? '');
  const when = i.timing === 'AT_TIMES' ? i.dueKey : i.timing === 'SLOT' && i.slot ? t(`carePlan.slot.${i.slot}`) : t('carePlan.anyTime');
  // The family (or our team) has the last word: once they have marked it, the caregiver only sees it.
  const familyMarked = i.status !== null && (i.source === 'CLIENT' || i.source === 'STAFF' || i.source === 'AUTO');
  const canMark = shift.canMark && !familyMarked;
  const marked = i.status === 'NOT_DONE' ? 'notDone' : i.status === 'DONE' ? (i.source === 'AUTO' ? 'auto' : 'done') : null;
  const send = (status: 'DONE' | 'NOT_DONE', why?: string, close = true) =>
    mark.mutate({ activityId: i.activityId, dueKey: i.dueKey, status, reason: why?.trim() || null }, { onSuccess: () => close && setReasonOpen(false) });

  const choice = (status: 'DONE' | 'NOT_DONE', label: string, onPress: () => void) => {
    const on = i.status === status;
    const tone = status === 'DONE' ? colors.brand : colors.danger;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${i.title}`}
        accessibilityState={{ selected: on, disabled: mark.isPending }}
        disabled={mark.isPending}
        onPress={onPress}
        style={[styles.choice, { borderColor: on ? tone : colors.border, backgroundColor: on ? tone : colors.surface }]}
      >
        <Text style={{ fontWeight: '600', color: on ? colors.brandText : colors.ink }}>
          {status === 'DONE' ? '✓ ' : '✕ '}
          {label}
        </Text>
      </Pressable>
    );
  };

  return (
    <View style={[styles.item, { borderColor: colors.border }, i.isCritical && { borderLeftWidth: 3, borderLeftColor: colors.danger, paddingLeft: 8 }]}>
      <Text style={{ fontSize: SIZE.caption, color: colors.muted }}>{when}</Text>
      <Text style={{ fontSize: SIZE.label, fontWeight: '600', color: colors.ink }}>
        {i.title}
        {i.isCritical ? <Text style={{ fontSize: SIZE.caption, color: colors.danger }}>{`  ⚠ ${t('carePlan.important')}`}</Text> : null}
      </Text>
      {i.instructions ? <Text style={{ fontSize: SIZE.body, lineHeight: 20, color: colors.muted }}>{i.instructions}</Text> : null}
      {i.status === 'NOT_DONE' && i.reason && !reasonOpen ? <Text style={{ fontSize: SIZE.body, color: colors.muted }}>“{i.reason}”</Text> : null}
      {familyMarked && i.source !== 'AUTO' ? <Text style={{ fontSize: SIZE.caption, color: colors.muted }}>{t('carePlan.markedByFamily')}</Text> : null}

      {canMark ? (
        <View style={styles.choices}>
          {choice('DONE', t('carePlan.done'), () => send('DONE'))}
          {choice('NOT_DONE', t('carePlan.notDone'), () => {
            setReasonOpen(true);
            if (i.status !== 'NOT_DONE') send('NOT_DONE', undefined, false);
          })}
        </View>
      ) : marked ? (
        <Text
          style={[
            styles.badge,
            { color: marked === 'notDone' ? colors.danger : colors.brand, borderColor: marked === 'notDone' ? colors.danger : colors.brand },
          ]}
        >
          {t(`carePlan.outcome.${marked}`)}
        </Text>
      ) : null}

      {canMark && reasonOpen && i.status === 'NOT_DONE' ? (
        <View style={{ gap: 8, marginTop: 4 }}>
          <TextInput
            accessibilityLabel={t('carePlan.reasonPlaceholder')}
            placeholder={t('carePlan.reasonPlaceholder')}
            placeholderTextColor={colors.muted}
            maxLength={300}
            value={reason}
            onChangeText={setReason}
            style={[styles.input, { borderColor: colors.border, color: colors.ink, backgroundColor: colors.surface, fontFamily: fontFamilyFor(locale, false) }]}
          />
          <Button label={t('carePlan.saveReason')} busy={mark.isPending} onPress={() => send('NOT_DONE', reason)} />
        </View>
      ) : null}

      {mark.isError ? (
        <Text accessibilityRole="alert" style={{ fontSize: SIZE.body, color: colors.danger }}>
          {mark.error instanceof ApiError && mark.error.message ? mark.error.message : t('care.actionError')}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: 10, padding: 12, gap: 8 },
  label: { fontSize: SIZE.caption, fontWeight: '700', letterSpacing: 0.5, textTransform: 'uppercase' },
  notes: { borderRadius: 8, padding: 10, fontSize: SIZE.body, lineHeight: 22 },
  item: { paddingVertical: 8, gap: 4, borderTopWidth: StyleSheet.hairlineWidth },
  choices: { flexDirection: 'row', gap: 10, marginTop: 4 },
  choice: { flex: 1, minHeight: 48, borderWidth: 1, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, fontSize: SIZE.label },
  badge: {
    alignSelf: 'flex-start',
    marginTop: 4,
    fontSize: SIZE.caption,
    fontWeight: '600',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 2,
    overflow: 'hidden',
  },
});
