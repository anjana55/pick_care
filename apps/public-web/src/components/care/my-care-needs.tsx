'use client';

import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { api, ApiError } from '@/lib/api/client';
import { useBellUser } from '@/lib/hooks/use-notifications';
import { useCities, useLocationTree } from '@/lib/hooks/use-public-search';
import { Label, Select, Textarea } from '@/components/ui/input';

// Mirror the API's enums (patients.schema.ts), the same lists registration offers.
const CARE_SCHEDULES = ['DAY', 'NIGHT', 'LIVE_IN_24H', 'NOT_SURE'] as const;
const CARE_STARTS = ['IMMEDIATELY', 'WITHIN_WEEK', 'WITHIN_MONTH', 'JUST_EXPLORING'] as const;
const CAREGIVER_GENDERS = ['NO_PREFERENCE', 'MALE', 'FEMALE'] as const;

/** GET /me/care-needs */
interface MyCareNeeds {
  careNeeds: string | null;
  careSchedule: (typeof CARE_SCHEDULES)[number] | null;
  careStart: (typeof CARE_STARTS)[number] | null;
  preferredCaregiverGender: (typeof CAREGIVER_GENDERS)[number] | null;
  districtId: number | null;
  cityId: number | null;
  district: string | null;
  city: string | null;
  careAddress: string | null;
}
type CareNeedsPatch = Partial<Omit<MyCareNeeds, 'district' | 'city'>>;

function useMyCareNeeds() {
  const user = useBellUser();
  const isClient = user?.role === 'PATIENT_GUARDIAN';
  const key = ['my-care-needs', user?.userId ?? null];
  const qc = useQueryClient();
  const query = useQuery({ queryKey: key, queryFn: () => api.get<MyCareNeeds>('/me/care-needs'), enabled: isClient });
  const update = useMutation({
    mutationFn: (patch: CareNeedsPatch) => api.patch<MyCareNeeds>('/me/care-needs', patch),
    onSuccess: (saved) => qc.setQueryData(key, saved),
  });
  return { isClient, query, update };
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-border py-2 last:border-0">
      <span className="text-sm text-muted">{label}</span>
      <span className="break-words text-right text-sm text-ink">{children}</span>
    </div>
  );
}

function Card({ id, title, editing, onEdit, children }: { id: string; title: string; editing: boolean; onEdit: () => void; children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <section aria-labelledby={id} className="rounded-lg border border-border bg-white p-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 id={id} className="text-lg font-semibold text-ink">
          {title}
        </h2>
        {!editing && (
          <button
            type="button"
            onClick={onEdit}
            className="inline-flex items-center gap-1.5 rounded-DEFAULT px-3 py-1.5 text-sm font-semibold text-brand hover:bg-brand-light"
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden />
            {t('myCareNeeds.edit')}
          </button>
        )}
      </div>
      {children}
    </section>
  );
}

function Actions({ saving, error, onCancel }: { saving: boolean; error: string | null; onCancel: () => void }) {
  const { t } = useTranslation();
  return (
    <>
      {error && (
        <p role="alert" className="rounded-DEFAULT border border-danger/30 bg-danger-light px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className="rounded-DEFAULT border border-border px-4 py-2 text-sm font-medium text-muted hover:bg-paper"
        >
          {t('common.cancel')}
        </button>
        <button
          type="submit"
          disabled={saving}
          className="rounded-DEFAULT bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-70"
        >
          {saving ? t('myCareNeeds.saving') : t('common.save')}
        </button>
      </div>
    </>
  );
}

/**
 * "Care needed" and "Where care is needed" on the client's own Settings page -
 * what they told us at sign-up, which they can now correct themselves. Staff
 * see and can change the same details on the client's page.
 */
export function MyCareNeedsSection() {
  const { t, locale } = useTranslation();
  const { isClient, query, update } = useMyCareNeeds();
  const [editing, setEditing] = useState<'care' | 'location' | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const { data: tree = [], isError: locationsFailed } = useLocationTree(locale);
  const districts = useMemo(() => tree.flatMap((p) => p.districts).sort((a, b) => a.name.localeCompare(b.name, locale)), [tree, locale]);
  const { data: districtCities = [] } = useCities(editing === 'location' && form.districtId ? Number(form.districtId) : null, locale);
  const cities = useMemo(() => [...districtCities].sort((a, b) => a.name.localeCompare(b.name, locale)), [districtCities, locale]);

  if (!isClient) return null;
  const data = query.data;
  const none = <span className="text-muted">{t('myCareNeeds.notGiven')}</span>;
  const opt = (group: string, value: string | null) => (value ? t(`patientIntake.options.${group}.${value}`) : none);
  // Names in the reader's language when the reference data has loaded; the stored English names otherwise.
  const districtName = data?.districtId ? (districts.find((d) => d.id === data.districtId)?.name ?? data.district) : null;

  function start(section: 'care' | 'location') {
    if (!data) return;
    setForm({
      careNeeds: data.careNeeds ?? '',
      careSchedule: data.careSchedule ?? '',
      careStart: data.careStart ?? '',
      preferredCaregiverGender: data.preferredCaregiverGender ?? '',
      districtId: data.districtId ? String(data.districtId) : '',
      cityId: data.cityId ? String(data.cityId) : '',
      careAddress: data.careAddress ?? '',
    });
    setError(null);
    setSaved(false);
    setEditing(section);
  }

  function submit(e: FormEvent, patch: CareNeedsPatch) {
    e.preventDefault();
    setError(null);
    update.mutate(patch, {
      onSuccess: () => {
        setEditing(null);
        setSaved(true);
      },
      onError: (err) => setError(err instanceof ApiError ? err.message : t('myCareNeeds.saveError')),
    });
  }

  const set = (key: string) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const choose = (list: readonly string[], key: string, group: string, current: string | null) => (
    <Select id={`my-${key}`} value={form[key]} onChange={set(key)}>
      {!current && <option value="">{t('myCareNeeds.choose')}</option>}
      {list.map((v) => (
        <option key={v} value={v}>
          {t(`patientIntake.options.${group}.${v}`)}
        </option>
      ))}
    </Select>
  );

  if (query.isLoading) return <p className="text-sm text-muted">{t('common.loading')}</p>;
  if (query.isError || !data) return <p className="text-sm text-danger">{t('myCareNeeds.loadError')}</p>;

  return (
    <div className="space-y-4">
      <p aria-live="polite" className="text-sm text-green-700">
        {saved ? t('myCareNeeds.saved') : ''}
      </p>

      <Card id="my-care-heading" title={t('myCareNeeds.careTitle')} editing={editing === 'care'} onEdit={() => start('care')}>
        {editing === 'care' ? (
          <form
            className="space-y-4"
            onSubmit={(e) =>
              submit(e, {
                careNeeds: form.careNeeds,
                ...(form.careSchedule ? { careSchedule: form.careSchedule as MyCareNeeds['careSchedule'] } : {}),
                ...(form.careStart ? { careStart: form.careStart as MyCareNeeds['careStart'] } : {}),
                ...(form.preferredCaregiverGender
                  ? { preferredCaregiverGender: form.preferredCaregiverGender as MyCareNeeds['preferredCaregiverGender'] }
                  : {}),
              })
            }
          >
            <div>
              <Label htmlFor="my-careNeeds">{t('patientIntake.fields.careNeeds')}</Label>
              <Textarea
                id="my-careNeeds"
                rows={4}
                maxLength={1000}
                value={form.careNeeds}
                onChange={set('careNeeds')}
                placeholder={t('patientIntake.careNeedsPlaceholder')}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <Label htmlFor="my-careSchedule">{t('patientIntake.fields.careSchedule')}</Label>
                {choose(CARE_SCHEDULES, 'careSchedule', 'careSchedule', data.careSchedule)}
              </div>
              <div>
                <Label htmlFor="my-careStart">{t('patientIntake.fields.careStart')}</Label>
                {choose(CARE_STARTS, 'careStart', 'careStart', data.careStart)}
              </div>
              <div>
                <Label htmlFor="my-preferredCaregiverGender">{t('patientIntake.fields.caregiverGender')}</Label>
                {choose(CAREGIVER_GENDERS, 'preferredCaregiverGender', 'caregiverGender', data.preferredCaregiverGender)}
              </div>
            </div>
            <Actions saving={update.isPending} error={error} onCancel={() => setEditing(null)} />
          </form>
        ) : (
          <>
            <Row label={t('patientIntake.fields.careNeeds')}>
              <span className="whitespace-pre-wrap">{data.careNeeds ?? none}</span>
            </Row>
            <Row label={t('patientIntake.fields.careSchedule')}>{opt('careSchedule', data.careSchedule)}</Row>
            <Row label={t('patientIntake.fields.careStart')}>{opt('careStart', data.careStart)}</Row>
            <Row label={t('patientIntake.fields.caregiverGender')}>{opt('caregiverGender', data.preferredCaregiverGender)}</Row>
          </>
        )}
      </Card>

      <Card id="my-location-heading" title={t('myCareNeeds.locationTitle')} editing={editing === 'location'} onEdit={() => start('location')}>
        {editing === 'location' ? (
          <form
            className="space-y-4"
            onSubmit={(e) =>
              submit(e, {
                ...(form.districtId ? { districtId: Number(form.districtId) } : {}),
                ...(form.cityId ? { cityId: Number(form.cityId) } : {}),
                careAddress: form.careAddress,
              })
            }
          >
            {locationsFailed && <p className="text-xs text-danger">{t('common.locationsUnavailable')}</p>}
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="my-district">{t('patientIntake.fields.district')}</Label>
                <Select
                  id="my-district"
                  value={form.districtId}
                  // A city picked under the old district no longer belongs to it.
                  onChange={(e) => setForm((f) => ({ ...f, districtId: e.target.value, cityId: e.target.value === f.districtId ? f.cityId : '' }))}
                >
                  <option value="">{t('myCareNeeds.choose')}</option>
                  {districts.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label htmlFor="my-city">{t('patientIntake.fields.city')}</Label>
                <Select id="my-city" value={form.cityId} onChange={set('cityId')} disabled={!form.districtId}>
                  <option value="">{t('myCareNeeds.choose')}</option>
                  {cities.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
            <div>
              <Label htmlFor="my-careAddress">{t('patientIntake.fields.careAddress')}</Label>
              <Textarea id="my-careAddress" rows={2} maxLength={500} value={form.careAddress} onChange={set('careAddress')} />
            </div>
            <Actions saving={update.isPending} error={error} onCancel={() => setEditing(null)} />
          </form>
        ) : (
          <>
            <Row label={t('patientIntake.fields.district')}>{districtName ?? none}</Row>
            <Row label={t('patientIntake.fields.city')}>{data.city ?? none}</Row>
            <Row label={t('patientIntake.fields.careAddress')}>{data.careAddress ?? none}</Row>
          </>
        )}
      </Card>
    </div>
  );
}
