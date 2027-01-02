'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, RefreshCw, X } from 'lucide-react';
import type { MailDnsCheck, ServerInfo } from '@care-platform/shared';
import { useAuth } from '@/lib/api/auth-context';
import { api, ApiError } from '@/lib/api/client';
import { useTranslation } from '@/lib/i18n/provider';
import { fmtDateTime } from '@/lib/colombo-time';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

const KEY = ['server-info'] as const;

function bytes(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '—';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let v = n;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v >= 10 || i === 0 ? Math.round(v) : v.toFixed(1)} ${units[i]}`;
}

/** "3 d 4 h", "5 h 12 min", "8 min". */
function duration(seconds: number, t: (k: string, v?: Record<string, string | number>) => string): string {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d) return t('serverInfo.daysHours', { d, h });
  if (h) return t('serverInfo.hoursMinutes', { h, m });
  return t('serverInfo.minutes', { m });
}

function CopyButton({ value }: { value: string }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        } catch {
          /* clipboard blocked - the address is selectable */
        }
      }}
      aria-label={t('serverInfo.copy', { value })}
    >
      {copied ? <Check size={15} className="text-brand-dark" /> : <Copy size={15} />}
      <span className="text-xs">{copied ? t('serverInfo.copied') : t('serverInfo.copyShort')}</span>
    </Button>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 py-2 sm:grid-cols-[12rem_minmax(0,1fr)] sm:gap-4">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="min-w-0 break-words text-sm text-ink">{children}</dd>
    </div>
  );
}

function DnsRow({ check }: { check: MailDnsCheck }) {
  const { t } = useTranslation();
  return (
    <li className="flex gap-3 py-2.5">
      {check.found ? (
        <Check size={18} className="mt-0.5 shrink-0 text-brand-dark" aria-label={t('serverInfo.dns.found')} />
      ) : (
        <X size={18} className="mt-0.5 shrink-0 text-danger" aria-label={t('serverInfo.dns.missing')} />
      )}
      <div className="min-w-0">
        <p className="text-sm font-medium text-ink">{t(`serverInfo.dns.${check.key}`)}</p>
        <p className="font-mono text-xs text-muted">{check.name}</p>
        <p className="mt-0.5 break-all text-xs text-ink">{check.value ?? t(`serverInfo.dns.${check.key}Missing`)}</p>
      </div>
    </li>
  );
}

/**
 * Settings > Server (admin): the address this server's requests come from -
 * what Brevo's Authorized IPs, a payment gateway or a firewall asks for - and
 * what it runs on. Read-only; nothing here changes the server.
 */
export default function ServerInfoPage() {
  const { t, locale } = useTranslation();
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const admin = user?.role === 'ADMIN';

  useEffect(() => {
    if (!authLoading && user && !admin) router.replace('/dashboard');
  }, [authLoading, user, admin, router]);

  const { data, isLoading, error } = useQuery({
    queryKey: KEY,
    queryFn: () => api.get<ServerInfo>('/settings/server'),
    enabled: admin,
  });

  if (authLoading || !user || !admin || isLoading) {
    return <div className="flex min-h-[40vh] items-center justify-center text-sm text-muted">{t('common.loading')}</div>;
  }
  if (error || !data) {
    return <p className="text-sm text-danger">{error instanceof ApiError ? error.message : t('serverInfo.loadError')}</p>;
  }

  const refresh = async () => {
    setRefreshing(true);
    try {
      queryClient.setQueryData(KEY, await api.get<ServerInfo>('/settings/server', { refresh: 1 }));
    } finally {
      setRefreshing(false);
    }
  };
  const a = data.publicAddress;
  const brevo = /brevo|sendinblue/i.test(data.mail.smtpHost ?? '');
  const usedMem = data.memory.totalBytes - data.memory.freeBytes;

  return (
    <div className="max-w-3xl">
      <h2 className="mb-1 text-lg font-semibold text-ink">{t('serverInfo.title')}</h2>
      <p className="mb-6 text-sm text-muted">{t('serverInfo.subtitle')}</p>

      <div className="space-y-5">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-3">
              <CardTitle>{t('serverInfo.publicTitle')}</CardTitle>
              <Button variant="secondary" size="sm" onClick={refresh} disabled={refreshing}>
                <RefreshCw size={15} className={refreshing ? 'animate-spin' : undefined} />
                {t('serverInfo.checkAgain')}
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-xs text-muted">{t('serverInfo.publicIntro')}</p>
            {a.error ? (
              <p className="rounded bg-danger-light px-3 py-2 text-sm text-danger">{a.error}</p>
            ) : (
              <dl className="divide-y divide-border">
                {(['ipv4', 'ipv6'] as const).map((k) => (
                  <div key={k} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <div className="min-w-0">
                      <dt className="text-xs text-muted">{t(`serverInfo.${k}`)}</dt>
                      <dd className="break-all font-mono text-base font-semibold text-ink">
                        {a[k] ?? <span className="font-sans text-sm font-normal text-muted">{t('serverInfo.none')}</span>}
                      </dd>
                    </div>
                    {a[k] && <CopyButton value={a[k]!} />}
                  </div>
                ))}
              </dl>
            )}
            <p className="text-xs text-muted">{t('serverInfo.checkedAt', { when: fmtDateTime(a.checkedAt, locale) })}</p>
            {a.ipv4 && a.ipv6 && <p className="text-xs text-muted">{t('serverInfo.bothHint')}</p>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t('serverInfo.mailTitle')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <dl>
              <Row label={t('serverInfo.smtpServer')}>
                {data.mail.smtpHost ? (
                  <span className="font-mono">
                    {data.mail.smtpHost}:{data.mail.smtpPort}
                  </span>
                ) : (
                  t('serverInfo.notSet')
                )}
              </Row>
              <Row label={t('serverInfo.senderDomain')}>{data.mail.senderDomain ?? t('serverInfo.notSet')}</Row>
            </dl>
            {data.mail.dnsError && <p className="rounded bg-danger-light px-3 py-2 text-sm text-danger">{data.mail.dnsError}</p>}
            {data.mail.dns.length > 0 && (
              <>
                <p className="text-xs text-muted">{t('serverInfo.dnsIntro')}</p>
                <ul className="divide-y divide-border">
                  {data.mail.dns
                    .filter((c) => brevo || c.key !== 'brevoCode')
                    .map((c) => (
                      <DnsRow key={c.key} check={c} />
                    ))}
                </ul>
              </>
            )}
            {brevo && <p className="text-xs text-muted">{t('serverInfo.brevoHint')}</p>}
            <Link href="/settings/email" className="inline-block text-sm font-medium text-brand-dark hover:underline">
              {t('serverInfo.openEmail')}
            </Link>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t('serverInfo.serverTitle')}</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="divide-y divide-border">
              <Row label={t('serverInfo.hostname')}>{data.hostname}</Row>
              <Row label={t('serverInfo.os')}>{data.os}</Row>
              <Row label={t('serverInfo.release')}>{data.release ? <span className="font-mono">{data.release}</span> : '—'}</Row>
              <Row label={t('serverInfo.environment')}>{data.environment}</Row>
              <Row label={t('serverInfo.site')}>{data.siteUrl ?? '—'}</Row>
              <Row label={t('serverInfo.serverTime')}>
                {fmtDateTime(data.serverTime, locale)} · {data.timezone}
              </Row>
              <Row label={t('serverInfo.uptime')}>
                {t('serverInfo.uptimeValue', { server: duration(data.serverUptimeSeconds, t), app: duration(data.appUptimeSeconds, t) })}
              </Row>
              <Row label={t('serverInfo.cpu')}>{t('serverInfo.cpuValue', { count: data.cpuCount, load: data.loadAverage.join(' / ') })}</Row>
              <Row label={t('serverInfo.memory')}>
                {t('serverInfo.memoryValue', { used: bytes(usedMem), total: bytes(data.memory.totalBytes), app: bytes(data.memory.appBytes) })}
              </Row>
              <Row label={t('serverInfo.disk')}>
                {data.disk ? t('serverInfo.diskValue', { free: bytes(data.disk.freeBytes), total: bytes(data.disk.totalBytes) }) : '—'}
              </Row>
              <Row label={t('serverInfo.database')}>
                {data.database.error ? (
                  <span className="text-danger">{data.database.error}</span>
                ) : (
                  t('serverInfo.databaseValue', { version: data.database.version ?? '—', size: bytes(data.database.sizeBytes) })
                )}
              </Row>
              <Row label={t('serverInfo.node')}>{data.nodeVersion}</Row>
              <Row label={t(data.inContainer ? 'serverInfo.containerAddresses' : 'serverInfo.localAddresses')}>
                {data.networkAddresses.length ? (
                  <ul className="space-y-0.5 font-mono text-xs">
                    {data.networkAddresses.map((n) => (
                      <li key={`${n.interface}-${n.address}`}>
                        {n.address} <span className="font-sans text-muted">({n.interface})</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  '—'
                )}
                {data.inContainer && <p className="mt-1 text-xs text-muted">{t('serverInfo.containerHint')}</p>}
              </Row>
            </dl>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
