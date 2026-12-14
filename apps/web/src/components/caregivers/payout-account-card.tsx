'use client';

import { useState } from 'react';
import { Landmark } from 'lucide-react';
import type { CaregiverPayoutAccountInput } from '@care-platform/shared';
import { useTranslation } from '@/lib/i18n/provider';
import { ApiError } from '@/lib/api/client';
import { fmtDateTime } from '@/lib/colombo-time';
import { useCaregiverPayoutAccount, useRemoveCaregiverPayoutAccount, useSaveCaregiverPayoutAccount } from '@/lib/hooks/use-billing';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';

const EMPTY: CaregiverPayoutAccountInput = { bankName: '', branch: '', accountName: '', accountNumber: '' };
const ACCOUNT_NUMBER = /^[0-9][0-9 -]{3,38}[0-9]$/;

/**
 * Where a caregiver's pay goes - the account the payouts transfer list
 * sends money to. Staff see it with the number masked; admins see it whole
 * and are the only ones who can change it (every change is audited).
 */
export function PayoutAccountCard({ caregiverId, canEdit }: { caregiverId: string; canEdit: boolean }) {
  const { t, locale } = useTranslation();
  const { data: account, isLoading } = useCaregiverPayoutAccount(caregiverId);
  const save = useSaveCaregiverPayoutAccount(caregiverId);
  const remove = useRemoveCaregiverPayoutAccount(caregiverId);
  const [form, setForm] = useState<CaregiverPayoutAccountInput | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (isLoading) return null;

  const edit = () => {
    setError(null);
    // Admins are served the whole number, so editing starts from what's there.
    setForm(
      account ? { bankName: account.bankName, branch: account.branch ?? '', accountName: account.accountName, accountNumber: account.accountNumber } : EMPTY,
    );
  };
  const set = (key: keyof CaregiverPayoutAccountInput) => (e: React.ChangeEvent<HTMLInputElement>) => form && setForm({ ...form, [key]: e.target.value });
  const numberOk = form ? ACCOUNT_NUMBER.test(form.accountNumber.trim()) : false;
  const ready = form && form.bankName.trim() && form.accountName.trim() && numberOk;
  const failed = (err: unknown) => setError(err instanceof ApiError && err.message ? err.message : t('common.actionFailed'));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form || !ready) return;
    save.mutate(
      { bankName: form.bankName.trim(), branch: form.branch?.trim() || null, accountName: form.accountName.trim(), accountNumber: form.accountNumber.trim() },
      { onSuccess: () => setForm(null), onError: failed },
    );
  };

  return (
    <Card>
      <CardHeader className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2">
          <Landmark size={18} aria-hidden className="text-brand" />
          {t('caregivers.payoutAccount.title')}
        </CardTitle>
        {canEdit && !form && (
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" onClick={edit}>
              {account ? t('common.edit') : t('caregivers.payoutAccount.add')}
            </Button>
            {account && (
              <Button size="sm" variant="ghost" onClick={() => (setError(null), setConfirmRemove(true))}>
                {t('caregivers.payoutAccount.remove')}
              </Button>
            )}
          </div>
        )}
      </CardHeader>
      <CardContent>
        {form ? (
          <form onSubmit={submit} className="space-y-4" noValidate>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="pa-bank" required>
                  {t('caregivers.payoutAccount.bank')}
                </Label>
                <Input
                  id="pa-bank"
                  value={form.bankName}
                  onChange={set('bankName')}
                  maxLength={120}
                  placeholder={t('caregivers.payoutAccount.bankPlaceholder')}
                />
              </div>
              <div>
                <Label htmlFor="pa-branch">{t('caregivers.payoutAccount.branch')}</Label>
                <Input id="pa-branch" value={form.branch ?? ''} onChange={set('branch')} maxLength={120} />
              </div>
              <div>
                <Label htmlFor="pa-name" required>
                  {t('caregivers.payoutAccount.accountName')}
                </Label>
                <Input id="pa-name" value={form.accountName} onChange={set('accountName')} maxLength={200} />
              </div>
              <div>
                <Label htmlFor="pa-number" required>
                  {t('caregivers.payoutAccount.accountNumber')}
                </Label>
                <Input
                  id="pa-number"
                  inputMode="numeric"
                  autoComplete="off"
                  value={form.accountNumber}
                  onChange={set('accountNumber')}
                  maxLength={40}
                  aria-invalid={Boolean(form.accountNumber.trim()) && !numberOk}
                  aria-describedby="pa-number-hint"
                />
                <p id="pa-number-hint" className={form.accountNumber.trim() && !numberOk ? 'mt-1 text-xs text-danger' : 'mt-1 text-xs text-muted'}>
                  {t('caregivers.payoutAccount.numberHint')}
                </p>
              </div>
            </div>
            {error && (
              <p role="alert" className="text-sm text-danger">
                {error}
              </p>
            )}
            <div className="flex gap-2">
              <Button type="submit" size="sm" disabled={!ready || save.isPending}>
                {save.isPending ? t('common.loading') : t('common.save')}
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setForm(null)}>
                {t('common.cancel')}
              </Button>
            </div>
          </form>
        ) : account ? (
          <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-muted">{t('caregivers.payoutAccount.bank')}</dt>
              <dd className="text-ink">
                {account.bankName}
                {account.branch ? ` · ${account.branch}` : ''}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted">{t('caregivers.payoutAccount.accountName')}</dt>
              <dd className="text-ink">{account.accountName}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">{t('caregivers.payoutAccount.accountNumber')}</dt>
              <dd className="font-mono tabular-nums text-ink">{account.accountNumber}</dd>
              {account.masked && <dd className="text-xs text-muted">{t('caregivers.payoutAccount.maskedHint')}</dd>}
            </div>
            <div>
              <dt className="text-xs text-muted">{t('caregivers.payoutAccount.updated')}</dt>
              <dd className="text-ink">
                {fmtDateTime(account.updatedAt, locale)}
                {account.updatedByName ? ` · ${account.updatedByName}` : ''}
              </dd>
            </div>
          </dl>
        ) : (
          <p className="text-sm text-muted">{t('caregivers.payoutAccount.none')}</p>
        )}
      </CardContent>
      {confirmRemove && (
        <ConfirmDialog
          title={t('caregivers.payoutAccount.removeTitle')}
          message={t('caregivers.payoutAccount.removeMessage')}
          confirmLabel={t('caregivers.payoutAccount.remove')}
          tone="danger"
          pending={remove.isPending}
          error={error}
          onConfirm={() => remove.mutate(undefined, { onSuccess: () => setConfirmRemove(false), onError: failed })}
          onCancel={() => setConfirmRemove(false)}
        />
      )}
    </Card>
  );
}
