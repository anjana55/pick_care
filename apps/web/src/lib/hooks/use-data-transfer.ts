'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client';

export type TransferKind = 'caregivers' | 'clients' | 'bookings' | 'billing' | 'payouts';

/** What a tab imports: the record itself, except Invoices & payments, which imports payments. */
export const importPath = (kind: TransferKind) => (kind === 'billing' ? 'payments' : kind);

export interface ImportIssue {
  code:
    | 'required'
    | 'invalid'
    | 'tooLong'
    | 'duplicate'
    | 'duplicateFile'
    | 'notFound'
    | 'needsEmail'
    | 'needsContact'
    | 'fixedPhone'
    | 'notNumber'
    | 'failed'
    | 'needsClient'
    | 'ambiguous'
    | 'clientMismatch'
    | 'nameDiffers'
    | 'rule'
    | 'notPayable'
    | 'alreadyPaid'
    | 'overBalance'
    | 'futureDate'
    | 'noAccount';
  column?: string;
  value?: string;
  params?: Record<string, string | number>;
}

export interface ImportRowResult {
  row: number;
  name: string;
  outcome: 'READY' | 'CREATED' | 'DUPLICATE' | 'ERROR';
  errors: ImportIssue[];
  warnings: ImportIssue[];
  id?: string;
  reference?: string;
  /** Bookings: the shifts the row makes. */
  shifts?: number;
  /** Payments: the row pays its invoice in full. */
  settles?: boolean;
}

export interface ImportReport {
  dryRun: boolean;
  total: number;
  ready: number;
  created: number;
  duplicates: number;
  errors: number;
  ignoredColumns: string[];
  missingColumns: string[];
  rows: ImportRowResult[];
}

/** Hands a downloaded Blob to the browser as a file. */
export function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const today = () => new Date().toISOString().slice(0, 10);

export type ExportFilter = {
  status?: string;
  districtId?: number;
  search?: string;
  /** Bookings: running on any day from..to (YYYY-MM-DD). */
  from?: string;
  to?: string;
};

/**
 * One export: `path` under /data-transfer (e.g. 'bookings/shifts', 'invoices'),
 * saved as `<name>-<today>.csv`.
 */
export function useExportCsv(path: string, name = path.replace('/', '-')) {
  return useMutation({
    mutationFn: async (filter: ExportFilter) => {
      const blob = await api.download(`/data-transfer/${path}/export`, filter);
      saveBlob(blob, `${name}-${today()}.csv`);
    },
  });
}

export function useDownloadTemplate(kind: TransferKind) {
  const path = importPath(kind);
  return useMutation({
    mutationFn: async () => saveBlob(await api.download(`/data-transfer/${path}/template`), `${path}-template.csv`),
  });
}

/** dryRun: check the file and report; otherwise create the rows that pass. */
export function useImportCsv(kind: TransferKind) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ file, dryRun, notify }: { file: File; dryRun: boolean; notify?: boolean }) => {
      const form = new FormData();
      form.append('dryRun', String(dryRun));
      if (notify !== undefined) form.append('notify', String(notify));
      form.append('file', file);
      return api.upload<ImportReport>(`/data-transfer/${importPath(kind)}/import`, form);
    },
    onSuccess: (report) => {
      if (!report.dryRun && report.created > 0) {
        queryClient.invalidateQueries({ queryKey: [kind] });
        if (kind === 'billing') queryClient.invalidateQueries({ queryKey: ['invoices'] });
        if (kind === 'payouts') queryClient.invalidateQueries({ queryKey: ['payout-summary'] });
        queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      }
    },
  });
}
