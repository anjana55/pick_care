'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { Pencil } from 'lucide-react';
import { useTranslation } from '@/lib/i18n/provider';
import { ApiError } from '@/lib/api/client';
import type { Client } from '@/lib/api/types';
import { useCities, useLocationTree } from '@/lib/hooks/use-caregivers';
import { useUpdateClientCareNeeds, type ClientCareNeedsValues } from '@/lib/hooks/use-clients';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Label, Select, Textarea } from '@/components/ui/input';

// Mirror the API's enums (patients.schema.ts) - the same lists registration offers.
const CARE_SCHEDULES = ['DAY', 'NIGHT', 'LIVE_IN_24H', 'NOT_SURE'] as const;
const CARE_STARTS = ['IMMEDIATELY', 'WITHIN_WEEK', 'WITHIN_MONTH', 'JUST_EXPLORING'] as const;
const CAREGIVER_GENDERS = ['NO_PREFERENCE', 'MALE', 'FEMALE'] as const;

function EditablePanel({
  title,
  canEdit,
  editing,
  onEdit,
  children,
}: {
  title: string;
  canEdit: boolean;
  editing: boolean;
  onEdit: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <Card>
      <CardHeader className="flex items-center justify-between gap-2">
        <CardTitle>{title}</CardTitle>
        {canEdit && !editing && (
          <Button type="button" variant="ghost" size="sm" onClick={onEdit} aria-label={`${t('common.edit')}: ${title}`}>
            <Pencil className="mr-1.5 h-3.5 w-3.5" aria-hidden />
            {t('common.edit')}
          </Button>
        )}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

function EditActions({ saving, error, onCancel }: { saving: boolean; error: string | null; onCancel: () => void }) {
  const { t } = useTranslation();
  return (
    <>
      {error && (
        <p role="alert" className="rounded border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2 pt-1">
        <Button type="button" variant="secondary" size="sm" onClick={onCancel} disabled={saving}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" size="sm" disabled={saving}>
          {saving ? t('common.loading') : t('common.save')}
        </Button>
      </div>
    </>
  );
}

function useSave(clientId: string, onDone: () => void) {
  const { t } = useTranslation();
  const mutation = useUpdateClientCareNeeds(clientId);
  const [error, setError] = useState<string | null>(null);
  const save = (values: ClientCareNeedsValues) => {
    setError(null);
    mutation.mutate(values, {
      onSuccess: onDone,
      onError: (err) => setError(err instanceof ApiError ? err.message : t('clients.careEdit.failed')),
    });
  };
  return { save, saving: mutation.isPending, error, clearError: () => setError(null) };
}

/** "Care needed": what kind of care, when, and any caregiver gender preference. Staff can correct it in place. */
export function CareNeededPanel({ client, canEdit, row }: { client: Client; canEdit: boolean; row: (label: string, value: ReactNode) => ReactNode }) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [careNeeds, setCareNeeds] = useState('');
  const [schedule, setSchedule] = useState('');
  const [start, setStart] = useState('');
  const [gender, setGender] = useState('');
  const { save, saving, error, clearError } = useSave(client.id, () => setEditing(false));
  const none = <span className="text-muted">{t('clients.notProvided')}</span>;
  const opt = (group: string, value: string | null | undefined) => (value ? t(`clients.options.${group}.${value}`) : none);

  function startEditing() {
    setCareNeeds(client.careNeeds ?? '');
    setSchedule(client.careSchedule ?? '');
    setStart(client.careStart ?? '');
    setGender(client.preferredCaregiverGender ?? '');
    clearError();
    setEditing(true);
  }

  return (
    <EditablePanel title={t('clients.detail.care')} canEdit={canEdit} editing={editing} onEdit={startEditing}>
      {editing ? (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            save({
              careNeeds,
              // A list value the client never chose stays unset rather than being sent as ''.
              ...(schedule ? { careSchedule: schedule } : {}),
              ...(start ? { careStart: start } : {}),
              ...(gender ? { preferredCaregiverGender: gender } : {}),
            } as ClientCareNeedsValues);
          }}
        >
          <div>
            <Label htmlFor="care-needs">{t('clients.field.careNeeds')}</Label>
            <Textarea id="care-needs" rows={4} maxLength={1000} value={careNeeds} onChange={(e) => setCareNeeds(e.target.value)} />
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <Label htmlFor="care-schedule">{t('clients.field.schedule')}</Label>
              <Select id="care-schedule" value={schedule} onChange={(e) => setSchedule(e.target.value)}>
                {!client.careSchedule && <option value="">{t('personalInfo.options.select')}</option>}
                {CARE_SCHEDULES.map((v) => (
                  <option key={v} value={v}>
                    {t(`clients.options.careSchedule.${v}`)}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="care-start">{t('clients.field.start')}</Label>
              <Select id="care-start" value={start} onChange={(e) => setStart(e.target.value)}>
                {!client.careStart && <option value="">{t('personalInfo.options.select')}</option>}
                {CARE_STARTS.map((v) => (
                  <option key={v} value={v}>
                    {t(`clients.options.careStart.${v}`)}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="care-gender">{t('clients.field.caregiverGender')}</Label>
              <Select id="care-gender" value={gender} onChange={(e) => setGender(e.target.value)}>
                {!client.preferredCaregiverGender && <option value="">{t('personalInfo.options.select')}</option>}
                {CAREGIVER_GENDERS.map((v) => (
                  <option key={v} value={v}>
                    {t(`clients.options.caregiverGender.${v}`)}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <EditActions saving={saving} error={error} onCancel={() => setEditing(false)} />
        </form>
      ) : (
        <>
          {row(t('clients.field.careNeeds'), <span className="whitespace-pre-wrap">{client.careNeeds ?? none}</span>)}
          {row(t('clients.field.schedule'), opt('careSchedule', client.careSchedule))}
          {row(t('clients.field.start'), opt('careStart', client.careStart))}
          {row(t('clients.field.caregiverGender'), opt('caregiverGender', client.preferredCaregiverGender))}
        </>
      )}
    </EditablePanel>
  );
}

/** "Where care is needed": district, city and the address. Staff can correct it in place. */
export function CareLocationPanel({ client, canEdit, row }: { client: Client; canEdit: boolean; row: (label: string, value: ReactNode) => ReactNode }) {
  const { t, locale } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [districtId, setDistrictId] = useState('');
  const [cityId, setCityId] = useState('');
  const [address, setAddress] = useState('');
  const { save, saving, error, clearError } = useSave(client.id, () => setEditing(false));
  const none = <span className="text-muted">{t('clients.notProvided')}</span>;

  const { data: tree = [], isError: locationsUnavailable } = useLocationTree(locale);
  const districts = useMemo(() => tree.flatMap((p) => p.districts).sort((a, b) => a.name.localeCompare(b.name, locale)), [tree, locale]);
  const { data: districtCities = [] } = useCities(editing && districtId ? Number(districtId) : null, locale);
  const cities = useMemo(() => [...districtCities].sort((a, b) => a.name.localeCompare(b.name, locale)), [districtCities, locale]);

  function startEditing() {
    setDistrictId(client.districtId ? String(client.districtId) : '');
    setCityId(client.cityId ? String(client.cityId) : '');
    setAddress(client.careAddress ?? '');
    clearError();
    setEditing(true);
  }

  return (
    <EditablePanel title={t('clients.detail.location')} canEdit={canEdit} editing={editing} onEdit={startEditing}>
      {editing ? (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            save({
              ...(districtId ? { districtId: Number(districtId) } : {}),
              ...(cityId ? { cityId: Number(cityId) } : {}),
              careAddress: address,
            });
          }}
        >
          {locationsUnavailable && (
            <p role="alert" className="rounded border border-danger/30 bg-danger/5 px-3 py-2 text-xs text-danger">
              {t('common.locationsUnavailable')}
            </p>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="care-district">{t('clients.field.district')}</Label>
              <Select
                id="care-district"
                value={districtId}
                onChange={(e) => {
                  // Cities belong to a district: one picked under the old district is no longer valid.
                  if (e.target.value !== districtId) setCityId('');
                  setDistrictId(e.target.value);
                }}
              >
                <option value="">{t('personalInfo.options.select')}</option>
                {districts.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="care-city">{t('clients.field.city')}</Label>
              <Select id="care-city" value={cityId} onChange={(e) => setCityId(e.target.value)} disabled={!districtId}>
                <option value="">{t('personalInfo.options.select')}</option>
                {cities.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.subName ? `${c.name} - ${c.subName}` : c.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <div>
            <Label htmlFor="care-address">{t('clients.field.address')}</Label>
            <Textarea id="care-address" rows={2} maxLength={500} value={address} onChange={(e) => setAddress(e.target.value)} />
          </div>
          <EditActions saving={saving} error={error} onCancel={() => setEditing(false)} />
        </form>
      ) : (
        <>
          {row(t('clients.field.district'), client.district ?? none)}
          {row(t('clients.field.city'), client.city ?? none)}
          {row(t('clients.field.address'), client.careAddress ?? none)}
        </>
      )}
    </EditablePanel>
  );
}
