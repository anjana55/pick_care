'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { clientPriceFor, pricingRateTypeValues, type CareTypePricing, type PricingRateType } from '@care-platform/shared';
import { useAuth } from '@/lib/api/auth-context';
import { useTranslation } from '@/lib/i18n/provider';
import { ApiError } from '@/lib/api/client';
import { usePricing, useUpdatePricing } from '@/lib/hooks/use-pricing';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input, Label, Select } from '@/components/ui/input';

const money = (n: number) => n.toLocaleString('en-LK');
const isAmount = (v: string) => /^\d+(\.\d{1,2})?$/.test(v.trim());

type Draft = { enabled: boolean; rateType: PricingRateType; minRate: string; maxRate: string; feePercent: string };

const toDraft = (p: CareTypePricing): Draft => ({
  enabled: p.enabled,
  rateType: p.rateType,
  minRate: String(p.minRate),
  maxRate: String(p.maxRate),
  feePercent: String(p.feePercent),
});

const isValid = (d: Draft) =>
  isAmount(d.minRate) && isAmount(d.maxRate) && isAmount(d.feePercent) && Number(d.maxRate) >= Number(d.minRate) && Number(d.feePercent) <= 100;

const sameAs = (d: Draft, p: CareTypePricing) => JSON.stringify(d) === JSON.stringify(toDraft(p));

/**
 * Settings > Rates and fees (admin): per kind of care, whether caregivers set
 * their own rate, the unit, the band, and the fee added for the client. One Save
 * for the page, like the other settings pages - it used to have a Save under each
 * kind of care, which was easy to miss on the ones further down.
 */
export default function PricingSettingsPage() {
  const { t } = useTranslation();
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const isAdmin = user?.role === 'ADMIN';
  const { data, isLoading } = usePricing(isAdmin);
  const update = useUpdatePricing();
  const [drafts, setDrafts] = useState<Record<string, Draft> | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (authLoading) return;
    if (user && !isAdmin) router.replace('/dashboard');
  }, [authLoading, user, isAdmin, router]);

  useEffect(() => {
    if (data && !drafts) setDrafts(Object.fromEntries(data.map((p) => [p.careType, toDraft(p)])));
  }, [data, drafts]);

  if (authLoading || !user || !isAdmin || isLoading || !data || !drafts) {
    return <div className="flex min-h-[40vh] items-center justify-center text-sm text-muted">{t('common.loading')}</div>;
  }

  const changed = data.filter((p) => !sameAs(drafts[p.careType], p));
  const allValid = data.every((p) => isValid(drafts[p.careType]));

  const setDraft = (careType: string, next: Draft) => {
    setSaved(false);
    setError(null);
    setDrafts({ ...drafts, [careType]: next });
  };

  // The API takes one kind of care at a time, so the changed ones are sent in turn.
  const saveAll = async () => {
    setSaving(true);
    setError(null);
    try {
      let latest: CareTypePricing[] = data;
      for (const p of changed) {
        const d = drafts[p.careType];
        latest = await update.mutateAsync({
          careType: p.careType,
          values: { enabled: d.enabled, rateType: d.rateType, minRate: Number(d.minRate), maxRate: Number(d.maxRate), feePercent: Number(d.feePercent) },
        });
      }
      setDrafts(Object.fromEntries(latest.map((p) => [p.careType, toDraft(p)])));
      setSaved(true);
    } catch (err) {
      setError(err instanceof ApiError && err.message ? err.message : t('pricing.error'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl">
      <h2 className="mb-1 text-lg font-semibold text-ink">{t('pricing.title')}</h2>
      <p className="mb-4 text-sm text-muted">{t('pricing.subtitle')}</p>
      <div className="space-y-4">
        {data.map((p) => (
          <CareTypeCard key={p.careType} careType={p.careType} draft={drafts[p.careType]} onChange={(next) => setDraft(p.careType, next)} />
        ))}
      </div>
      <div className="sticky bottom-0 mt-5 flex flex-wrap items-center gap-3 border-t border-border bg-paper py-4">
        <Button onClick={saveAll} disabled={saving || changed.length === 0 || !allValid}>
          {saving ? t('common.loading') : t('pricing.save')}
        </Button>
        {saved && changed.length === 0 && (
          <span role="status" className="text-sm text-brand-dark">
            {t('pricing.saved')}
          </span>
        )}
        {changed.length > 0 && <span className="text-sm text-muted">{t('pricing.unsaved', { n: changed.length })}</span>}
        {!allValid && <span className="text-sm text-danger">{t('pricing.fixFirst')}</span>}
        {error && (
          <p role="alert" className="w-full text-sm text-danger">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}

function CareTypeCard({ careType, draft, onChange }: { careType: CareTypePricing['careType']; draft: Draft; onChange: (next: Draft) => void }) {
  const { t } = useTranslation();
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => onChange({ ...draft, [key]: value });
  const valid = isValid(draft);
  const id = (f: string) => `${careType}-${f}`;
  const unit = t(`pricing.units.${draft.rateType}`);
  const sample = valid ? Number(draft.minRate) : null;

  return (
    <Card>
      <CardContent className="space-y-3 pt-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-ink">{t(`careTypes.${careType}`)}</h3>
          <label className="flex items-center gap-2 text-sm text-ink">
            <input type="checkbox" className="h-4 w-4 accent-brand" checked={draft.enabled} onChange={(e) => set('enabled', e.target.checked)} />
            {t('pricing.enabled')}
          </label>
        </div>
        <div className="grid gap-4 sm:grid-cols-4">
          <div>
            <Label htmlFor={id('unit')}>{t('pricing.unit')}</Label>
            <Select id={id('unit')} value={draft.rateType} onChange={(e) => set('rateType', e.target.value as PricingRateType)}>
              {pricingRateTypeValues.map((r) => (
                <option key={r} value={r}>
                  {t(`pricing.units.${r}`)}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor={id('min')}>{t('pricing.min')}</Label>
            <Input
              id={id('min')}
              inputMode="decimal"
              value={draft.minRate}
              aria-invalid={!isAmount(draft.minRate)}
              onChange={(e) => set('minRate', e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor={id('max')}>{t('pricing.max')}</Label>
            <Input
              id={id('max')}
              inputMode="decimal"
              value={draft.maxRate}
              aria-invalid={!isAmount(draft.maxRate) || Number(draft.maxRate) < Number(draft.minRate)}
              onChange={(e) => set('maxRate', e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor={id('fee')}>{t('pricing.fee')}</Label>
            <Input
              id={id('fee')}
              inputMode="decimal"
              value={draft.feePercent}
              aria-invalid={!isAmount(draft.feePercent) || Number(draft.feePercent) > 100}
              onChange={(e) => set('feePercent', e.target.value)}
            />
          </div>
        </div>
        {sample !== null && sample > 0 && (
          <p className="text-xs text-muted">
            {t('pricing.example', { rate: money(sample), unit, price: money(clientPriceFor(sample, Number(draft.feePercent))) })}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
